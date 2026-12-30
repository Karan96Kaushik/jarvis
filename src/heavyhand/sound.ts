import type { Happening, Kind } from './fight';
import { Music } from './music';

/** Heavyhand's sounds. All of them are made here from noise and simple tones, so there are no recordings to download. */

/** Values worth tuning. */
const CFG = { loud: .8, trim: .62, sea: .07, wind: .025, hits: 2.2, throats: .3, most: 40, far: 70 };
const KEY = 'heavyhand.sound.v1';
export function loadSound(): boolean { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } }
export function saveSound(on: boolean) { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private window */ } }

type Tone = { from: number; to?: number; long: number; loud: number; wave?: OscillatorType; wait?: number; attack?: number };
type Hiss = { from: number; to?: number; long: number; loud: number; type?: BiquadFilterType; q?: number; wait?: number; attack?: number };
const vary = (v: number, by = .12) => v * (1 + (Math.random() - .5) * 2 * by);

export class Sound {
  private out: GainNode; private noise: AudioBuffer; private playing = 0; private last = new Map<string, number>(); private on: boolean;
  private ctx: BaseAudioContext; readonly music: Music;
  constructor(ctx: BaseAudioContext, on = true, music = true) {
    this.ctx = ctx; this.on = on;
    this.out = ctx.createGain(); this.out.gain.value = on ? CFG.loud : 0;
    // Several things often break at once. This keeps the sum from crackling.
    const press = ctx.createDynamicsCompressor(); press.threshold.value = -16; press.ratio.value = 8; press.attack.value = .003; press.release.value = .2; const trim = ctx.createGain(); trim.gain.value = CFG.trim; this.out.connect(press).connect(trim).connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.weather(420, .11, CFG.sea); this.weather(900, .067, CFG.wind); this.music = new Music(ctx, this.out, this.noise, music);
  }
  mute(on: boolean) { this.on = on; this.out.gain.setTargetAtTime(on ? CFG.loud : 0, this.ctx.currentTime, .04); }
  /** Browsers may hold sound back until the first press, so this is called on each one. */
  wake() { if (this.ctx instanceof AudioContext && this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {}); }
  /** Keeps the music going, unless it would not be heard anyway. */
  score(tense: number) { if (this.on && this.ctx.state === 'running') this.music.tick(tense); }
  rest() { if (this.ctx instanceof AudioContext && this.ctx.state === 'running') void this.ctx.suspend().catch(() => {}); }
  close() { if (this.ctx instanceof AudioContext && this.ctx.state !== 'closed') void this.ctx.close().catch(() => {}); }

  /** Filtered noise that swells and falls for ever: waves on the beach, and wind. */
  private weather(pitch: number, pace: number, loud: number) {
    const { ctx } = this, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), slow = ctx.createOscillator(), depth = ctx.createGain();
    s.buffer = this.noise; s.loop = true; s.playbackRate.value = pitch > 600 ? 1.13 : .83; f.type = pitch > 600 ? 'bandpass' : 'lowpass'; f.frequency.value = pitch; g.gain.value = loud; slow.frequency.value = pace; depth.gain.value = loud * .55;
    slow.connect(depth).connect(g.gain); s.connect(f).connect(g).connect(this.out); s.start(); slow.start();
  }
  private shape(g: GainNode, t: number, long: number, loud: number, attack: number) { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(.0002, loud), t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + attack + long); }
  private run(s: AudioScheduledSourceNode, t: number, end: number) { this.playing++; s.onended = () => { this.playing--; }; s.start(t); s.stop(end); }
  private tone(to: AudioNode, { from, to: end = from, long, loud, wave = 'sine', wait = 0, attack = .004 }: Tone) {
    if (this.playing > CFG.most) return; const { ctx } = this, t = ctx.currentTime + wait, o = ctx.createOscillator(), g = ctx.createGain(); o.type = wave;
    o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + attack + long); this.shape(g, t, long, loud * CFG.hits, attack); o.connect(g).connect(to); this.run(o, t, t + attack + long + .02);
  }
  private hiss(to: AudioNode, { from, to: end = from, long, loud, type = 'lowpass', q = .7, wait = 0, attack = .003 }: Hiss) {
    if (this.playing > CFG.most) return; const { ctx } = this, t = ctx.currentTime + wait, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, end), t + attack + long); this.shape(g, t, long, loud * CFG.hits * (type === 'bandpass' ? 2.2 : 1.3), attack); s.connect(f).connect(g).connect(to); this.playing++; s.onended = () => { this.playing--; }; s.start(t, Math.random() * 2.5); s.stop(t + attack + long + .02);
  }
  /** Somewhere to the left or right, quieter and duller with distance. */
  private at(x: number, z: number) {
    const { ctx } = this, away = Math.hypot(x, z), g = ctx.createGain(), f = ctx.createBiquadFilter(), p = ctx.createStereoPanner(); g.gain.value = 1 / (1 + (away / CFG.far) ** 2); f.type = 'lowpass'; f.frequency.value = Math.max(700, 15000 * Math.exp(-away / 45)); p.pan.value = Math.max(-.85, Math.min(.85, x / Math.max(14, Math.abs(z))));
    g.connect(f).connect(p).connect(this.out); setTimeout(() => p.disconnect(), 5000); return g;
  }
  private thud(to: AudioNode, size: number, loud: number) { this.tone(to, { from: vary(105 / size), to: 34, long: .22 + size * .1, loud }); this.hiss(to, { from: 700, to: 90, long: .16 + size * .07, loud: loud * .55 }); }
  private crumble(to: AudioNode, n: number, pitch: number, loud: number) { for (let i = 0; i < n; i++) this.hiss(to, { from: vary(pitch, .45), long: .03 + Math.random() * .05, loud: loud * (1 - i / n * .7), type: 'bandpass', q: 3, wait: .04 + i * .045 + Math.random() * .04 }); }
  private ring(to: AudioNode, loud: number) { for (const [k, l, long] of [[.5, .5, 2.6], [1, 1, 2.1], [1.19, .55, 1.6], [1.56, .4, 1.2], [2.03, .45, .9], [2.74, .25, .5]]) this.tone(to, { from: 310 * k, long, loud: loud * l * .4 }); }
  /** A giant's voice: two rough tones that waver, with breath over them. */
  private voice(to: AudioNode, pitch: number, end: number, long: number, loud: number, wait = 0) {
    loud *= CFG.throats;
    const { ctx } = this, f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = pitch * 5; f.Q.value = 1.1; f.connect(to);
    for (const k of [1, 1.02, 1.49]) this.tone(f, { from: vary(pitch * k, .04), to: end * k, long, loud: loud * .8, wave: 'sawtooth', attack: .09, wait }); this.hiss(f, { from: pitch * 8, to: end * 5, long, loud: loud * .5, attack: .1, wait });
  }
  private broken(to: AudioNode, kind: Kind, size: number) {
    if (kind === 'bell') { this.ring(to, .7); return; }
    if (kind === 'bale') { this.hiss(to, { from: 2600, to: 500, long: .28, loud: .4, type: 'bandpass' }); this.thud(to, 1, .25); return; }
    if (kind === 'tree') { this.hiss(to, { from: 4200, to: 1200, long: .4, loud: .3, type: 'bandpass' }); this.crumble(to, 5, 1500, .5); return; }
    if (kind === 'pup') { this.voice(to, 300, 130, .28, .4); this.crumble(to, 4, 1900, .4); return; }
    if (kind === 'boulder' || kind === 'rock') { this.thud(to, 1.3, .55); this.crumble(to, 7, 900, .6); return; }
    // Wood: a crack, then planks clattering down.
    this.thud(to, size, .5); this.hiss(to, { from: 1900, to: 700, long: .07, loud: .8, type: 'bandpass', q: 1.5 });
    for (let i = 0; i < (kind === 'house' ? 9 : 5); i++) this.tone(to, { from: vary(330, .4), to: 170, long: .05, loud: .3, wave: 'triangle', wait: .07 + i * .06 + Math.random() * .04 }); if (kind === 'house') this.crumble(to, 8, 2400, .4);
  }

  play(e: Happening) {
    if (!this.on || this.ctx.state === 'suspended') return;
    // Two of the same thing within a moment sound like one, only harsher.
    const now = this.ctx.currentTime, key = e.type + (e.kind ?? ''); if (now - (this.last.get(key) ?? -1) < .05) return; this.last.set(key, now);
    const to = this.at(e.x, e.z), { size } = e;
    switch (e.type) {
      case 'grab': this.hiss(to, { from: 500, to: 1300, long: .13, loud: .4, type: 'bandpass' }); this.tone(to, { from: 90, to: 130, long: .12, loud: .4 }); if (e.kind === 'pup') this.voice(to, 330, 430, .22, .35); if (e.kind === 'bell') this.ring(to, .2); break;
      case 'catch': this.thud(to, .8, .8); this.hiss(to, { from: 1500, to: 500, long: .07, loud: .8, type: 'bandpass' }); break;
      case 'throw': this.hiss(to, { from: 300 + size * 300, to: 1100 + size * 900, long: .24, loud: .35 + size * .4, type: 'bandpass', q: 1.4, attack: .07 }); if (e.kind === 'pup') this.voice(to, 420, 240, .6, .4); break;
      case 'break': this.broken(to, e.kind!, size); break;
      case 'land': if (e.kind === 'bell') this.ring(to, .45); this.thud(to, size, .5); break;
      case 'hit': this.thud(to, .9 + size * .15, .65); this.hiss(to, { from: 2200, to: 400, long: .09, loud: .5, type: 'bandpass' }); if (e.zone === 'head') this.tone(to, { from: 520, to: 190, long: .16, loud: .4, wave: 'triangle' }); break;
      case 'arm': this.hiss(to, { from: 1500, to: 300, long: .12, loud: .8, type: 'bandpass', q: 2 }); this.crumble(to, 6, 1300, .6); break;
      case 'fell': this.voice(to, 105 / size, 42 / size, 1.1, .8); this.tone(to, { from: 60, to: 26, long: 1, loud: .9, wait: .9 }); this.hiss(to, { from: 400, to: 70, long: .9, loud: .6, wait: .9 }); break;
      case 'blast': this.tone(to, { from: 95, to: 24, long: 1.1, loud: 1 }); this.hiss(to, { from: 3800, to: 80, long: 1.2, loud: 1 }); this.crumble(to, 6, 700, .4); break;
      case 'crack': this.thud(to, .7, .6); this.crumble(to, size > 1 ? 9 : 3, 1700, .6); break;
      case 'punch': this.thud(to, 1.2, .9); break;
      case 'struck': this.thud(to, 1.7, 1); this.tone(to, { from: 170, to: 55, long: .5, loud: .4, wave: 'triangle' }); break;
      case 'block': this.thud(to, 1, .8); this.crumble(to, 4, 1100, .5); break;
      case 'step': this.tone(to, { from: 62 / size, to: 27, long: .3, loud: .75 * size }); this.hiss(to, { from: 260, to: 60, long: .22, loud: .4 }); break;
      case 'splash': this.hiss(to, { from: 1300, to: 350, long: .5, loud: .34 * Math.min(1.6, size), type: 'bandpass', attack: .03 }); break;
      case 'sling': this.voice(to, 130, 180, .35, .6); this.hiss(to, { from: 350, to: 900, long: .5, loud: .4, type: 'bandpass', attack: .12 }); break;
      case 'growl': this.voice(to, 78 / size, 115 / size, .85, .75); break;
      // A shell horn over the water, a little higher as the waves go on.
      case 'wave': { const low = Math.min(150, 104 + size * 4); this.voice(to, low, low, 1.1, 1); this.voice(to, low * 1.5, low * 1.5, 1, .8, .6); break; }
      case 'roar': this.voice(to, 52, 34, 2.2, 1); this.voice(to, 79, 48, 1.9, .8, .1); this.hiss(to, { from: 900, to: 90, long: 1.8, loud: .7, attack: .2 }); break;
      case 'won': [147, 220, 294, 370].forEach((f, i) => this.voice(to, f, f, 1.6, .6, i * .22)); break;
      case 'down': this.tone(to, { from: 74, to: 24, long: 1.6, loud: 1 }); this.hiss(to, { from: 600, to: 60, long: 1.5, loud: .7 }); this.crumble(to, 9, 600, .5); break;
    }
  }
}
