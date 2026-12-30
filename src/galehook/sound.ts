import type { Flight, Happening } from './flight';

/** Galehook's sounds and music, all made in code: wind that follows your speed, singing lines, brass, bells, and a sea shanty that picks up when a beast is near. */

/** Values worth tuning. */
const CFG = { loud: .75, trim: .85 /* room at the top, so a pile of loud things never crackles */, music: .34, beat: .2, most: 44 };
const KEY = 'galehook.sound.v1', TUNE = 'galehook.music.v1';
const flag = (key: string) => { try { return localStorage.getItem(key) !== 'off'; } catch { return true; } }, keep = (key: string, on: boolean) => { try { localStorage.setItem(key, on ? 'on' : 'off'); } catch { /* private window */ } };
export const loadSound = () => flag(KEY), saveSound = (on: boolean) => keep(KEY, on), loadMusic = () => flag(TUNE), saveMusic = (on: boolean) => keep(TUNE, on);

/** G dorian, in steps from G2. The tune is written fresh for each pass of four bars. */
const SCALE = [0, 2, 3, 5, 7, 9, 10], CHORDS = [0, 6, 3, 0, 2, 6, 4, 0], note = (d: number) => 98 * 2 ** ((SCALE[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7)) / 12);
const vary = (n: number, by = .08) => n * (1 + (Math.random() - .5) * 2 * by);
type Tone = { from: number; to?: number; long: number; loud: number; wave?: OscillatorType; wait?: number; attack?: number };

export class Sound {
  private ctx: AudioContext; private out: GainNode; private tune: GainNode; private hall: GainNode; private noise: AudioBuffer; private wind: { gain: GainNode; tone: BiquadFilterNode }; private hum: { gain: GainNode; osc: OscillatorNode }; private hot: { gain: GainNode };
  private on: boolean; private playing = 0; private next = 0; private count = 0; private heat = 0; private melody: (number | null)[] = []; private last = new Map<string, number>();
  constructor(ctx: AudioContext, on: boolean, music: boolean) {
    this.ctx = ctx; this.on = on; this.out = ctx.createGain(); this.out.gain.value = on ? CFG.loud : 0; const press = ctx.createDynamicsCompressor(); press.threshold.value = -15; press.ratio.value = 7; const trim = ctx.createGain(); trim.gain.value = CFG.trim; this.out.connect(press).connect(trim).connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.hall = ctx.createGain(); this.hall.gain.value = .4; const a = ctx.createDelay(1), back = ctx.createGain(), dull = ctx.createBiquadFilter(); a.delayTime.value = CFG.beat * 1.5; back.gain.value = .38; dull.frequency.value = 2100; this.hall.connect(dull).connect(a).connect(this.out); a.connect(back).connect(dull);
    this.tune = ctx.createGain(); this.tune.gain.value = music ? CFG.music : 0; this.tune.connect(this.out);
    const bed = (type: BiquadFilterType, pitch: number, q: number) => { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = pitch; f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(this.out); s.start(); return { gain: g, tone: f }; };
    this.wind = bed('bandpass', 400, .6); this.hot = bed('bandpass', 1500, 1.4); const osc = ctx.createOscillator(), gain = ctx.createGain(), soft = ctx.createBiquadFilter(); osc.type = 'sawtooth'; soft.frequency.value = 900; gain.gain.value = 0; osc.connect(soft).connect(gain).connect(this.out); osc.start(); this.hum = { gain, osc };
  }
  mute(on: boolean) { this.on = on; this.out.gain.setTargetAtTime(on ? CFG.loud : 0, this.ctx.currentTime, .04); }
  music(on: boolean) { this.tune.gain.setTargetAtTime(on ? CFG.music : 0, this.ctx.currentTime, .3); }
  wake() { if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {}); }
  rest() { if (this.ctx.state === 'running') void this.ctx.suspend().catch(() => {}); }
  close() { if (this.ctx.state !== 'closed') void this.ctx.close().catch(() => {}); }

  private shape(t: number, long: number, loud: number, attack: number, to: AudioNode, wet = false) { const g = this.ctx.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(.0002, loud), t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + attack + long); g.connect(to); if (wet) g.connect(this.hall); return g; }
  private tone(to: AudioNode, { from, to: end = from, long, loud, wave = 'sine', wait = 0, attack = .004 }: Tone, wet = false) { if (this.playing > CFG.most) return; const t = this.ctx.currentTime + wait, o = this.ctx.createOscillator(); o.type = wave; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + attack + long); o.connect(this.shape(t, long, loud, attack, to, wet)); this.playing++; o.onended = () => { this.playing--; }; o.start(t); o.stop(t + attack + long + .02); }
  private hiss(to: AudioNode, from: number, end: number, long: number, loud: number, wait = 0, q = .9, attack = .004) { if (this.playing > CFG.most) return; const t = this.ctx.currentTime + wait, s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(); s.buffer = this.noise; s.loop = true; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, end), t + attack + long); s.connect(f).connect(this.shape(t, long, loud * 2, attack, to)); this.playing++; s.onended = () => { this.playing--; }; s.start(t, Math.random() * 2); s.stop(t + attack + long + .02); }
  private horn(to: AudioNode, f: number, long: number, loud: number, wait = 0) { const t = this.ctx.currentTime + wait, low = this.ctx.createBiquadFilter(); low.frequency.setValueAtTime(240, t); low.frequency.linearRampToValueAtTime(1100, t + long * .4); low.connect(this.shape(t, long, loud, .08, to, true)); for (const d of [-6, 6]) { const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d; o.connect(low); o.start(t); o.stop(t + long + .15); } }
  private bell(to: AudioNode, f: number, loud: number, wait = 0) { for (const [k, l, long] of [[.5, .6, 3.4], [1, 1, 2.6], [1.2, .5, 2], [1.5, .35, 1.6], [2, .5, 1.2], [2.67, .25, .7]]) this.tone(to, { from: f * k, long, loud: loud * l * .3, wait }, true); }

  /** Things that go on for a while: the wind, the line under strain, the beam, the music. */
  follow(f: Flight) {
    if (!this.on || this.ctx.state !== 'running') return; const t = this.ctx.currentTime, fast = Math.min(1, f.speed / 55), l = [...f.lines.values()].find((o) => o.to.kind === 'bolt'); this.wind.gain.gain.setTargetAtTime(.02 + fast * fast * .3, t, .12); this.wind.tone.frequency.setTargetAtTime(320 + fast * 1100, t, .12);
    this.hum.gain.gain.setTargetAtTime(l && l.load > 0 ? .02 + l.load * .055 : 0, t, .03); if (l) this.hum.osc.frequency.setTargetAtTime(l.load >= 1 ? 392 : 98 * 2 ** (l.load * 1.75), t, .03);
    const hot = f.beasts.find((b) => b.state === 'burn'); this.hot.gain.gain.setTargetAtTime(hot ? .28 : 0, t, .04);
    const q = f.quarry, near = q ? Math.hypot(q.p.x - f.p.x, q.p.z - f.p.z) : 200; this.score(!f.begun || f.over || f.won ? 0 : 1 + (near < 60 ? .5 : 0) + (q?.breed === 'toller' ? .3 : 0) + (l || q?.state === 'bare' ? .4 : 0));
  }
  private score(tense: number) {
    const now = this.ctx.currentTime; if (this.next < now) this.next = now + .05; this.heat += (tense - this.heat) * .02;
    for (; this.next < now + .25; this.next += CFG.beat, this.count++) {
      const i = this.count % 6, bar = Math.floor(this.count / 6), root = CHORDS[bar % 8], t = this.next - now, up = this.heat; if (this.count % 48 === 0) { let at = 9; this.melody = Array.from({ length: 24 }, (_, n) => { if (n % 3 && Math.random() < .45) return null; at += Math.floor(Math.random() * 5) - 2; at = Math.max(6, Math.min(15, at)); return n % 6 ? at : CHORDS[Math.floor(n / 6)] + 7 + 2 * Math.floor(Math.random() * 3); }); }
      if (i === 0) for (const d of [root, root + 4]) this.tone(this.tune, { from: note(d + 7), long: CFG.beat * 6, loud: .09, wave: 'triangle', wait: t, attack: .1 }, true);
      const m = this.melody[this.count % 24]; if (m !== null && m !== undefined && (up > .5 || bar % 2 === 0)) this.reed(note(m + 7), CFG.beat * (i % 3 ? .8 : 1.5), .07 + up * .015, t);
      if (up > .7 && i % 3 === 0) { this.tone(this.tune, { from: note(root + (i ? 4 : 0) - 7) * 2, long: .28, loud: .3, wave: 'triangle', wait: t }); this.tone(this.tune, { from: i ? 130 : 92, to: 40, long: .16, loud: i ? .28 : .5, wait: t }); }
      if (up > 1.1 && i !== 0) this.hiss(this.tune, 5200, 3600, .035, i === 3 ? .13 : .06, t); if (up > 1.45 && i === 0 && bar % 2 === 0) this.horn(this.tune, note(root + 7), CFG.beat * 8, .09, t);
    }
  }
  /** A squeezebox: two reeds, very slightly apart. */
  private reed(f: number, long: number, loud: number, wait: number) { const t = this.ctx.currentTime + wait, g = this.shape(t, long, loud, .025, this.tune, true), low = this.ctx.createBiquadFilter(); low.frequency.value = f * 4.5; low.connect(g); for (const d of [-7, 7]) { const o = this.ctx.createOscillator(); o.type = 'square'; o.frequency.value = f; o.detune.value = d; o.connect(low); o.start(t); o.stop(t + long + .06); } }

  play(e: Happening, f: Flight) {
    if (!this.on || this.ctx.state !== 'running') return; const now = this.ctx.currentTime; if (now - (this.last.get(e.type) ?? -1) < .05) return; this.last.set(e.type, now);
    const dx = e.x - f.p.x, dz = e.z - f.p.z, away = Math.hypot(dx, e.y - f.p.y, dz), g = this.ctx.createGain(), pan = this.ctx.createStereoPanner(); g.gain.value = 1 / (1 + (away / 70) ** 2); pan.pan.value = Math.max(-.8, Math.min(.8, (-dx * Math.cos(f.yaw) + dz * Math.sin(f.yaw)) / Math.max(20, away))); g.connect(pan).connect(this.out); setTimeout(() => pan.disconnect(), 6000);
    switch (e.type) {
      case 'hook': this.hiss(this.out, 1800, 5200, .1, .22); this.tone(this.out, { from: vary(420), to: 1250, long: .09, loud: .14, wave: 'triangle' }); this.tone(g, { from: vary(1900), to: 1300, long: .13, loud: .4, wave: 'triangle', wait: .08 }); this.tone(this.out, { from: vary(196), to: 147, long: .3, loud: .16, wave: 'triangle', wait: .09 }, true); break;
      case 'miss': this.hiss(this.out, 2600, 900, .18, .34); this.tone(this.out, { from: 240, to: 170, long: .1, loud: .14, wave: 'triangle' }); break;
      case 'fling': this.hiss(this.out, 500, 2100, .4, .3 + e.size * .2, 0, .8, .09); break; case 'let': this.hiss(this.out, 1500, 600, .14, .3); break;
      case 'gold': this.bell(this.out, 1175, .8); break; case 'loose': this.tone(this.out, { from: 320, to: 130, long: .26, loud: .6, wave: 'triangle' }); this.hiss(this.out, 900, 400, .1, .25); break;
      case 'pull': this.tone(this.out, { from: 150, to: 34, long: .6, loud: .9 }); this.hiss(this.out, 5200, 300, .4, .6); this.bell(this.out, 587, .7, .03); this.tone(this.out, { from: 2300, to: 700, long: .22, loud: .3, wave: 'square' }); this.horn(this.out, 196, .8, .16, .1); break;
      case 'stage': case 'bare': this.horn(this.out, 147, 1.3, .22); this.horn(this.out, 220, 1.1, .18, .18); if (e.type === 'bare') this.horn(this.out, 294, 1.2, .18, .36); break;
      case 'free': [392, 494, 587, 784, 988].forEach((n, i) => this.bell(this.out, n, .6, i * .11)); this.tone(this.out, { from: 90, to: 28, long: 1.2, loud: .9 }); break;
      case 'buck': this.tone(this.out, { from: 420, to: 60, long: .4, loud: .7, wave: 'sawtooth' }); break; case 'hurt': this.tone(this.out, { from: 200, to: 48, long: .5, loud: 1.1, wave: 'triangle' }); this.hiss(this.out, 2800, 260, .35, .8); break;
      case 'cloud': this.hiss(this.out, 260, 1300, .5, .35 * e.size, 0, .6, .05); this.tone(this.out, { from: 90, to: 190, long: .3, loud: .4 }); break;
      case 'kite': this.tone(this.out, { from: 520, to: 1040, long: .2, loud: .36, wave: 'triangle' }, true); break; case 'mend': [523, 659, 784].forEach((n, i) => this.tone(this.out, { from: n, long: .5, loud: .22, wave: 'triangle', wait: i * .09 }, true)); break;
      case 'aim': this.tone(this.out, { from: 330, to: 990, long: 1.2, loud: .26, wave: 'sawtooth', attack: .1 }); for (const n of [0, .45, .8, 1.05]) this.tone(this.out, { from: 880, long: .09, loud: .3, wave: 'triangle', wait: n }); break; case 'burn': this.tone(this.out, { from: 110, to: 60, long: .6, loud: .5, wave: 'sawtooth' }); this.hiss(this.out, 4200, 900, .5, .5); break;
      case 'draw': this.horn(g, 73, 1.5, .5); break; case 'toll': this.bell(this.out, 147, 2.2); this.tone(this.out, { from: 74, to: 36, long: 1.8, loud: .8 }); break; case 'held': this.tone(this.out, { from: 660, to: 880, long: .25, loud: .2, wave: 'triangle', wait: .15 }, true); break;
      case 'step': this.tone(g, { from: vary(64), to: 26, long: .4, loud: .9 * e.size }); this.hiss(g, 300, 90, .4, .3); this.tone(g, { from: vary(210), to: 150, long: .3, loud: .1, wave: 'sawtooth', wait: .1, attack: .08 }); break;
      case 'flare': this.hiss(g, 700, 2600, .45, .9); this.tone(g, { from: 520, to: 1040, long: .35, loud: .35, wave: 'triangle' }); break; case 'pop': this.tone(g, { from: 170, to: 40, long: .35, loud: .7 }); this.hiss(g, 3600, 300, .3, .6); break;
      case 'shut': case 'open': for (let i = 0; i < 4; i++) this.tone(g, { from: e.type === 'open' ? 500 + i * 90 : 780 - i * 90, long: .06, loud: .3, wave: 'square', wait: i * .05 }); break; case 'near': this.hiss(this.out, 700, 2600, .3, .4, 0, 1, .08); break;
      case 'wave': this.horn(this.out, 98, 1.4, .24); this.horn(this.out, 147, 1.2, .2, .3); break; case 'won': [196, 247, 294, 392].forEach((n, i) => this.horn(this.out, n, 1.7, .16, i * .2)); break; case 'down': this.tone(this.out, { from: 180, to: 34, long: 1.6, loud: .7, wave: 'triangle' }); break;
    }
  }
}
