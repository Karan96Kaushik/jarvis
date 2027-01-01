import { Calibration } from './calibration';
import { attachPointer, gaze, interact, runFrame } from './interaction';
import { drawFace, drawFront, fit } from './overlay';
import { get, say, set, type Game, type Input } from './store';
import { cameraSource } from './tracking/camera';
import { demoSource } from './tracking/demo';
import { Processor } from './tracking/process';
import type { Frame, Source } from './tracking/types';

type Stage = { video: HTMLVideoElement; back: HTMLCanvasElement; front: HTMLCanvasElement };
const EMPTY: Frame = { hands: [], face: null, centring: false };
const DRAW_GAP = 24;   // ms: draws every other display frame, leaving graphics time for tracking
const DARK = 60;   // average brightness, 0..255, below which the eyes get hard to read

/** Owns the loop. React only hears about it a few times a second, through the store. */
export class Engine {
  private source: Source | null = null;
  private processor = new Processor();
  private calibration: Calibration | null = null;
  private frame = EMPTY;
  private raf = 0;
  private faceDirty = true;
  private counts = { hands: 0, face: 0, cam: 0, at: 0 };
  private rates = { hands: 0, face: 0, cam: 0 };
  private lastTel = 0;
  private delay = 0;   // ms from picture to hand position, averaged
  private lastDraw = 0;
  private shut = false;
  private blinks = 0;
  private pinches = 0;
  private wasPinched = [false, false];
  private warnedDark = false;
  private failed = false;
  private attempt = 0;   // goes up when a start is cancelled, so a late camera is switched off again
  private detach: () => void;

  constructor(private stage: Stage) {
    this.detach = attachPointer();
    addEventListener('resize', this.redrawFace);
    this.raf = requestAnimationFrame(this.tick);
  }

  async start(game: Game, kind: Input) {
    if (get().phase === 'loading') return;
    set({ phase: 'loading', game, error: '', message: '', notice: '' });
    const attempt = ++this.attempt;
    try {
      const next = kind === 'mouse' ? null : kind === 'demo' ? demoSource()
        : await cameraSource(this.stage.video, game === 'jarvis' ? ['hands', 'face'] : game === 'heavyhand' ? ['hands', 'people'] : game === 'wrecklight' ? ['driving'] : ['hands'], (message) => { if (attempt === this.attempt) set({ message }); });
      if (attempt !== this.attempt) { next?.stop(); return; }
      this.source?.stop();
      this.source = next;
      this.processor = new Processor();
      this.reset();
      set({ phase: 'running', source: kind, line: game !== 'jarvis' ? '' : kind === 'demo'
        ? 'Demo feed running. No camera in use.'
        : 'Good to see you. Look at the middle of the screen, then calibrate your gaze for best results.' });
    } catch (e) {
      if (attempt !== this.attempt) return;
      console.error(e);
      set({ phase: 'boot', game: null, error: explain(e as Error) });
    }
  }

  /** Gives up on a camera that is still starting. */
  cancel() { if (get().phase !== 'loading') return; this.attempt++; set({ phase: 'boot', game: null, message: '' }); }

  stop() {
    this.source?.stop(); this.source = null;
    this.reset();
    interact(EMPTY);
    gaze(null, performance.now());
    set({ phase: 'boot', game: null, source: null, error: '', notice: '' });
  }

  recentre() { this.processor.recentre(); say('Recentring. Look at the middle of the screen.'); }

  calibrate() {
    if (!this.source || this.calibration) return;
    interact(EMPTY);   // let go of anything held
    this.processor.skipCentring();
    this.calibration = new Calibration(performance.now(), (dot) => set({ dot }));
    say('');
  }
  cancelCalibration() {
    if (!this.calibration) return;
    this.calibration = null;
    set({ dot: null, line: 'Calibration stopped. Nothing changed.' });
  }

  destroy() {
    cancelAnimationFrame(this.raf); this.source?.stop(); this.detach();
    removeEventListener('resize', this.redrawFace);
  }

  private redrawFace = () => { this.faceDirty = true; };

  private reset() {
    this.frame = EMPTY; this.faceDirty = true; this.calibration = null;
    this.blinks = this.pinches = 0; this.failed = this.warnedDark = false;
    this.counts = { hands: 0, face: 0, cam: 0, at: performance.now() };
    this.rates = { hands: 0, face: 0, cam: 0 };
    set({ dot: null });
  }

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    if (this.source) {
      let newFace = false;
      try {
        const raw = this.source.poll(now);
        if (raw) {
          this.processor.update(raw, now, this.source.size());
          if (raw.hands) { this.counts.hands++; this.delay += (now - raw.hands.t - this.delay) * .1; }
          if (raw.face) { this.counts.face++; newFace = true; }
        }
      } catch (e) {
        if (!this.failed) { this.failed = true; console.error(e); set({ notice: (e as Error).name === 'CameraLost' ? 'The camera has stopped. Check that it is plugged in and free, then start again.' : 'Hand tracking has stopped. Start again from the menu.' }); }
      }
      this.frame = this.processor.view(now);
      if (newFace) this.faceDirty = true;
      this.count(newFace);
      if (this.calibration) this.runCalibration(newFace, now);
      else {
        interact(this.frame);
        if (newFace) gaze(this.frame.face?.gaze ?? null, now);
      }
    }
    runFrame(now);
    // The mesh has thousands of lines, so it is redrawn only when the face has actually changed.
    if (this.faceDirty) {
      const g = fit(this.stage.back);
      if (this.frame.face && !this.calibration) drawFace(g, this.frame.face, now);
      this.faceDirty = false;
    }
    if (now - this.lastDraw >= DRAW_GAP) {
      this.lastDraw = now;
      const front = fit(this.stage.front);
      if (!this.calibration) drawFront(front, this.frame, now, get().game === 'palmstead' || get().game === 'wrecklight', get().game === 'heavyhand');
    }
    if (now - this.lastTel >= 150) this.publish(now);
  };

  private runCalibration(newFace: boolean, now: number) {
    const done = this.calibration!.step(newFace ? this.frame.face : null, now);
    if (!done) return;
    this.calibration = null;
    if ('model' in done) {
      this.processor.model = done.model;
      set({ dot: null, line: `Gaze calibrated. Typical error is about ${Math.round(done.error / 10) * 10} pixels.` });
    } else set({ dot: null, line: done.failed });
  }

  private count(newFace: boolean) {
    const { face, hands } = this.frame;
    if (face && newFace) {
      const open = Math.max(...face.eyes.map((e) => e.open));
      if (!this.shut && open < .45) { this.shut = true; this.blinks++; } else if (open > .6) this.shut = false;
    }
    for (const id of [0, 1]) {
      const p = !!hands.find((h) => h.id === id)?.pinched;
      if (p && !this.wasPinched[id]) this.pinches++;
      this.wasPinched[id] = p;
    }
  }

  private publish(now: number) {
    this.lastTel = now;
    if (get().phase !== 'running' || !this.source) return;
    const { frames, light } = this.source.stats(), span = (now - this.counts.at) / 1000;
    if (span >= 1) {
      this.rates = {
        hands: Math.round(this.counts.hands / span), face: Math.round(this.counts.face / span), cam: Math.round((frames - this.counts.cam) / span),
      };
      this.counts = { hands: 0, face: 0, cam: frames, at: now };
    }
    if (light !== null && light < DARK && !this.warnedDark && !this.calibration) {
      this.warnedDark = true;
      say('It is dark in here. A light in front of you will steady the eye tracking.');
    }
    const f = this.frame.face;
    set({ tel: {
      ...get().tel, handRate: this.rates.hands, handDelay: Math.round(this.delay), eyeRate: this.rates.face, camRate: this.rates.cam, light,
      hands: this.frame.hands.length, pinches: this.pinches, face: !!f, centring: this.frame.centring, blinks: this.blinks,
      ...(f && {
        yaw: f.yaw, pitch: f.pitch, roll: f.roll, eyeRight: f.eyes[0].open, eyeLeft: f.eyes[1].open,
        gazeX: f.gaze.x / innerWidth, gazeY: f.gaze.y / innerHeight, smile: f.smile, jaw: f.jaw,
      }),
    } });
  }
}

function explain(e: Error) {
  if (e.name === 'NotAllowedError')
    return 'Camera access was refused. Allow it in the address bar, and on a Mac check System Settings > Privacy & Security > Camera. Then try again.';
  if (e.name === 'NotFoundError') return 'No camera found. You can still play without one.';
  if (e.name === 'NotReadableError') return 'Another app is using the camera. Close it and try again.';
  return `Could not start tracking: ${e.message || e}. The models need an internet connection to load.`;
}
