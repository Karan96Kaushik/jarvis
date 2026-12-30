import type { Happening, Kind } from './fight';
import { Music } from './music';

/** Attack on Titan sound effects: wind over the 50m Wall, Titan roars, transformation lightning, scalding steam and shattering armour. Synthesised locally with no downloads. */

/** Values worth tuning. */
const CFG = { loud: .8, trim: .5, rumble: .045, wind: .035, hits: 2.2, throats: .34, most: 40, far: 74 };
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
    const press = ctx.createDynamicsCompressor(); press.threshold.value = -16; press.ratio.value = 8; press.attack.value = .003; press.release.value = .2; const trim = ctx.createGain(); trim.gain.value = CFG.trim; this.out.connect(press).connect(trim).connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // Ambient wind sweeping across the 50m parapet and low distant rumble beyond the Wall.
    this.weather(240, .09, CFG.rumble); this.weather(1050, .07, CFG.wind); this.music = new Music(ctx, this.out, this.noise, music);
  }
  mute(on: boolean) { this.on = on; this.out.gain.setTargetAtTime(on ? CFG.loud : 0, this.ctx.currentTime, .04); }
  wake() { if (this.ctx instanceof AudioContext && this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {}); }
  score(tense: number) { if (this.on && this.ctx.state === 'running') this.music.tick(tense); }
  rest() { if (this.ctx instanceof AudioContext && this.ctx.state === 'running') void this.ctx.suspend().catch(() => {}); }
  close() { if (this.ctx instanceof AudioContext && this.ctx.state !== 'closed') void this.ctx.close().catch(() => {}); }

  private weather(pitch: number, pace: number, loud: number) {
    const { ctx } = this, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), slow = ctx.createOscillator(), depth = ctx.createGain();
    s.buffer = this.noise; s.loop = true; s.playbackRate.value = pitch > 600 ? 1.13 : .75; f.type = pitch > 600 ? 'bandpass' : 'lowpass'; f.frequency.value = pitch; g.gain.value = loud; slow.frequency.value = pace; depth.gain.value = loud * .55;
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
  /** Spatialised left/right panning and distance attenuation. */
  private at(x: number, z: number) {
    const { ctx } = this, away = Math.hypot(x, z), g = ctx.createGain(), f = ctx.createBiquadFilter(), p = ctx.createStereoPanner(); g.gain.value = 1 / (1 + (away / CFG.far) ** 2); f.type = 'lowpass'; f.frequency.value = Math.max(700, 15000 * Math.exp(-away / 48)); p.pan.value = Math.max(-.85, Math.min(.85, x / Math.max(14, Math.abs(z))));
    g.connect(f).connect(p).connect(this.out); setTimeout(() => p.disconnect(), 5000); return g;
  }
  private thud(to: AudioNode, size: number, loud: number) { this.tone(to, { from: vary(105 / size), to: 34, long: .22 + size * .1, loud }); this.hiss(to, { from: 700, to: 90, long: .16 + size * .07, loud: loud * .55 }); }
  private crumble(to: AudioNode, n: number, pitch: number, loud: number) { for (let i = 0; i < n; i++) this.hiss(to, { from: vary(pitch, .45), long: .03 + Math.random() * .05, loud: loud * (1 - i / n * .7), type: 'bandpass', q: 3, wait: .04 + i * .045 + Math.random() * .04 }); }
  private ring(to: AudioNode, loud: number) { for (const [k, l, long] of [[.5, .5, 2.6], [1, 1, 2.1], [1.19, .55, 1.6], [1.56, .4, 1.2], [2.03, .45, .9], [2.74, .25, .5]]) this.tone(to, { from: 310 * k, long, loud: loud * l * .4 }); }
  /** Scalding white Titan steam hiss. */
  private steam(to: AudioNode, long: number, loud: number, wait = 0) {
    this.hiss(to, { from: 3800, to: 1400, long, loud, type: 'bandpass', q: 1.2, attack: .04, wait });
  }
  /** A Titan's guttural roar. */
  private voice(to: AudioNode, pitch: number, end: number, long: number, loud: number, wait = 0) {
    loud *= CFG.throats;
    const { ctx } = this, f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = pitch * 5; f.Q.value = 1.1; f.connect(to);
    for (const k of [1, 1.02, 1.49]) this.tone(f, { from: vary(pitch * k, .04), to: end * k, long, loud: loud * .8, wave: 'sawtooth', attack: .09, wait }); this.hiss(f, { from: pitch * 8, to: end * 5, long, loud: loud * .5, attack: .1, wait });
  }
  private broken(to: AudioNode, kind: Kind, size: number) {
    if (kind === 'bell') { this.ring(to, .7); return; }
    if (kind === 'spear') { this.tone(to, { from: 130, to: 32, long: .55, loud: .85 }); this.hiss(to, { from: 5200, to: 180, long: .45, loud: .9 }); this.crumble(to, 6, 1800, .6); return; }
    if (kind === 'bale') { this.hiss(to, { from: 2600, to: 500, long: .28, loud: .4, type: 'bandpass' }); this.thud(to, 1, .25); return; }
    if (kind === 'tree') { this.hiss(to, { from: 4200, to: 1200, long: .4, loud: .3, type: 'bandpass' }); this.crumble(to, 5, 1500, .5); return; }
    if (kind === 'abnormal') { this.voice(to, 300, 130, .28, .4); this.steam(to, .55, .4); return; }
    if (kind === 'boulder' || kind === 'rock') { this.thud(to, 1.3, .55); this.crumble(to, 7, 900, .6); return; }
    this.thud(to, size, .5); this.hiss(to, { from: 1900, to: 700, long: .07, loud: .8, type: 'bandpass', q: 1.5 });
    for (let i = 0; i < (kind === 'house' ? 9 : 5); i++) this.tone(to, { from: vary(330, .4), to: 170, long: .05, loud: .3, wave: 'triangle', wait: .07 + i * .06 + Math.random() * .04 }); if (kind === 'house') this.crumble(to, 8, 2400, .4);
  }

  play(e: Happening) {
    if (!this.on || this.ctx.state === 'suspended') return;
    const now = this.ctx.currentTime, key = e.type + (e.kind ?? ''); if (now - (this.last.get(key) ?? -1) < .05) return; this.last.set(key, now);
    const to = this.at(e.x, e.z), { size } = e;
    switch (e.type) {
      case 'grab': this.hiss(to, { from: 500, to: 1300, long: .13, loud: .8, type: 'bandpass' }); this.tone(to, { from: 90, to: 130, long: .12, loud: .8 }); if (e.kind === 'abnormal') this.voice(to, 330, 430, .22, .35); if (e.kind === 'bell') this.ring(to, .2); break;
      case 'catch': this.thud(to, .8, .85); this.hiss(to, { from: 1500, to: 500, long: .07, loud: .8, type: 'bandpass' }); break;
      case 'throw':
        if (e.kind === 'spear') { this.hiss(to, { from: 900, to: 3600, long: .42, loud: .75, type: 'bandpass', q: 1.6, attack: .02 }); this.tone(to, { from: 420, to: 160, long: .18, loud: .35, wave: 'sawtooth' }); }
        else { this.hiss(to, { from: 300 + size * 300, to: 1100 + size * 900, long: .24, loud: .35 + size * .4, type: 'bandpass', q: 1.4, attack: .07 }); if (e.kind === 'abnormal') this.voice(to, 420, 240, .6, .4); }
        break;
      case 'break': this.broken(to, e.kind!, size); break;
      case 'land': if (e.kind === 'bell') this.ring(to, .45); this.thud(to, size, .5); break;
      case 'hit': this.thud(to, .9 + size * .15, .65); this.steam(to, e.zone === 'nape' ? .55 : .24, e.zone === 'nape' ? .5 : .25); if (e.zone === 'nape') this.tone(to, { from: 620, to: 210, long: .18, loud: .45, wave: 'triangle' }); break;
      case 'arm': this.hiss(to, { from: 1600, to: 320, long: .14, loud: .8, type: 'bandpass', q: 2 }); this.steam(to, .7, .45); break;
      case 'fell': this.voice(to, 105 / size, 42 / size, 1.1, .8); this.steam(to, 1.6, .55, .15); this.tone(to, { from: 60, to: 26, long: 1, loud: .9, wait: .9 }); break;
      case 'blast': this.tone(to, { from: 95, to: 24, long: 1.1, loud: 1 }); this.hiss(to, { from: 3800, to: 80, long: 1.2, loud: 1 }); this.crumble(to, 6, 700, .4); break;
      case 'crack': this.thud(to, .7, .65); this.crumble(to, size > 1 ? 9 : 4, 2100, .65); this.steam(to, .45, .3); break;
      case 'punch': this.thud(to, 1.1, .95); this.tone(to, { from: 980, to: 320, long: .08, loud: .35, wave: 'triangle' }); break;
      case 'counter': this.tone(to, { from: 1500, to: 420, long: .3, loud: .5, wave: 'triangle' }); this.tone(to, { from: 80, to: 26, long: .7, loud: 1 }); this.crumble(to, 6, 1500, .6); break;
      case 'fury': this.voice(to, 88, 150, 1.3, 1); this.tone(to, { from: 60, to: 30, long: .3, loud: 1 }); this.tone(to, { from: 60, to: 30, long: .5, loud: 1, wait: .32 }); this.steam(to, 1.2, .5, .1); break;
      case 'sprint': this.voice(to, 150, 260, .7, 1.5); break;
      case 'struck': this.thud(to, 1.7, 1.5); this.tone(to, { from: 170, to: 55, long: .5, loud: .8, wave: 'triangle' }); break;
      case 'block': this.thud(to, 1, .85); this.crumble(to, 4, 1100, .5); break;
      case 'step': this.tone(to, { from: 62 / size, to: 27, long: .3, loud: .75 * size }); this.hiss(to, { from: 260, to: 60, long: .22, loud: .4 }); break;
      case 'splash': this.hiss(to, { from: 1300, to: 350, long: .5, loud: .34 * Math.min(1.6, size), type: 'bandpass', attack: .03 }); break;
      case 'sling': this.voice(to, 125, 175, .4, 1.1); this.hiss(to, { from: 420, to: 1100, long: .5, loud: .45, type: 'bandpass', attack: .1 }); break;
      case 'growl': this.voice(to, 78 / size, 115 / size, .95, 1.7); break;
      // The ring has turned white: a bright double chime, so you can counter by ear.
      case 'ready': this.tone(to, { from: 1320, long: .14, loud: .5, wave: 'triangle' }); this.tone(to, { from: 1760, long: .2, loud: .5, wave: 'triangle', wait: .07 }); break;
      // Golden Titan Shifter transformation lightning crack + rolling thunderclap!
      case 'bolt': this.hiss(to, { from: 6500, to: 420, long: .24, loud: 1, type: 'bandpass', q: .9 }); this.tone(to, { from: 120, to: 26, long: 1.4, loud: 1, wait: .04 }); this.hiss(to, { from: 500, to: 55, long: 1.5, loud: .85, wait: .08 }); this.steam(to, 1.1, .5, .16); break;
      // Eren's Attack Titan transformation: golden lightning strike + primal Attack Titan roar + steam!
      case 'transform': this.hiss(to, { from: 7200, to: 520, long: .22, loud: .95, type: 'bandpass', q: .9 }); this.tone(to, { from: 110, to: 28, long: 1.2, loud: .9, wait: .03 }); this.voice(to, 96, 138, 1.1, .85, .12); this.steam(to, 1.3, .55, .15); break;
      // Canonical Titan regeneration: sizzling scalding white steam!
      case 'regen': this.steam(to, 1.0, .55); break;
      // Garrison breach alarm horn
      case 'wave': { const low = Math.min(155, 110 + size * 4); this.voice(to, low, low, 1.1, 1); this.voice(to, low * 1.5, low * 1.5, 1, .8, .55); break; }
      // Colossal Titan superheated steam blast + roaring thunder
      case 'roar': this.voice(to, 50, 32, 2.2, 1); this.voice(to, 76, 46, 1.9, .85, .1); this.steam(to, 2.2, .95); this.tone(to, { from: 95, to: 24, long: 1.6, loud: .9 }); break;
      case 'won': [147, 220, 294, 370].forEach((f, i) => this.voice(to, f, f, 1.6, .6, i * .22)); break;
      case 'down': this.tone(to, { from: 74, to: 24, long: 1.6, loud: 1 }); this.steam(to, 1.7, .65); this.crumble(to, 9, 600, .5); break;
    }
  }
}
