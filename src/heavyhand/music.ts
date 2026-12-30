import type { Fight } from './fight';

/** Heavyhand's music. There is no recording and no fixed tune: it is made up as the game goes on, from the rules below. */

/** Values worth tuning. */
const CFG = { loud: .5, step: .172, bar: 12, ahead: .3 };   // `step` is seconds for the shortest note; twelve make a bar, felt as four groups of three
const KEY = 'heavyhand.music.v1';
export function loadMusic(): boolean { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } }
export function saveMusic(on: boolean) { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private window */ } }

/** Notes of the scale above a low D: a minor scale with a brighter sixth. */
const SCALE = [0, 2, 3, 5, 7, 9, 10], ROOTS = [[0, 5, 3, 4], [0, 2, 6, 3], [0, 6, 5, 6]];
const pitch = (degree: number) => 73.42 * 2 ** ((SCALE[((degree % 7) + 7) % 7] + 12 * Math.floor(degree / 7)) / 12);
/** Which of the twelve steps each part plays on. */
const DRUM = [[0, 9], [0, 3, 6, 9, 11], [0, 2, 3, 6, 8, 9, 11]], TICK = [[], [4, 7, 10], [1, 4, 5, 7, 10]];

/** How tense things are: 0 between waves, about 1 in a fight, 2 with an elder on its feet. */
export function tension(f: Fight): number {
  if (f.over || f.won || !f.begun) return 0;
  const up = f.giants.filter((g) => g.state !== 'fall'); if (up.some((g) => g.breed === 'elder' || g.breed === 'fathom')) return 2;
  const near = Math.max(-130, ...up.map((g) => g.z)), pups = f.things.some((t) => t.kind === 'pup' && t.state === 'walk') ? .5 : 0;
  return up.length ? Math.min(1.5, .55 + (near + 130) / 160 + up.length * .06 + (f.hearts < 2 ? .3 : 0)) : pups;
}

export class Music {
  private ctx: BaseAudioContext; private out: GainNode; private hall: GainNode; private noise: AudioBuffer; private random: () => number;
  private next = 0; private count = 0; private mood = 0; private roots = ROOTS[0]; private phrase: (number | null)[] = []; private at = 9;
  constructor(ctx: BaseAudioContext, to: AudioNode, noise: AudioBuffer, on = true, random: () => number = Math.random) {
    this.ctx = ctx; this.noise = noise; this.random = random; this.out = ctx.createGain(); this.out.gain.value = on ? CFG.loud : 0; this.out.connect(to);
    // A wide valley: two soft echoes that feed each other.
    this.hall = ctx.createGain(); this.hall.gain.value = .34; const a = ctx.createDelay(1), b = ctx.createDelay(1), back = ctx.createGain(), dull = ctx.createBiquadFilter(), left = ctx.createStereoPanner(), right = ctx.createStereoPanner();
    a.delayTime.value = CFG.step * 3; b.delayTime.value = CFG.step * 2; back.gain.value = .42; dull.frequency.value = 1500; left.pan.value = -.6; right.pan.value = .6;
    this.hall.connect(dull).connect(a); a.connect(left).connect(this.out); a.connect(b); b.connect(right).connect(this.out); b.connect(back).connect(a);
  }
  play(on: boolean) { this.out.gain.setTargetAtTime(on ? CFG.loud : 0, this.ctx.currentTime, .3); }
  /** Writes the next moment of music. Call it every picture. */
  tick(tense: number, until = this.ctx.currentTime + CFG.ahead) {
    if (this.next < this.ctx.currentTime) this.next = this.ctx.currentTime + .06;   // starting, or the page was held up
    while (this.next < until) { if (this.count % CFG.bar === 0) this.bar(tense); this.step(this.next, this.count % CFG.bar); this.next += CFG.step; this.count++; }
  }
  /** Changes of mood wait for the start of a bar. They build up quickly and calm down slowly. */
  private bar(tense: number) {
    const n = this.count / CFG.bar, r = this.random; this.mood = tense > this.mood ? tense : Math.max(tense, this.mood - .4);
    if (n % 4 === 0) this.roots = ROOTS[this.mood > 1.6 ? 2 : Math.floor(r() * 2)];
    // A phrase is a wandering line with gaps. It is played, varied at the end, and then a new one is made.
    if (n % 4 === 0) { this.at = 7 + Math.floor(r() * 5); this.phrase = Array.from({ length: CFG.bar }, (_, i) => { if (i && r() > (i % 3 ? .3 : .72)) return null; this.at += Math.floor(r() * 5) - 2; if (this.at > 14) this.at -= 3; if (this.at < 5) this.at += 3; return this.at; }); }
    else if (n % 2) this.phrase = this.phrase.map((v, i) => (v === null || i < 7 ? v : v + Math.floor(r() * 3) - 1));
  }
  private step(t: number, i: number) {
    const { mood, random: r } = this, bar = Math.floor(this.count / CFG.bar), root = this.roots[bar % 4], heat = mood > 1.6 ? 2 : mood > .5 ? 1 : 0;
    if (i === 0) { const long = CFG.step * CFG.bar; for (const [d, loud] of [[root, .13], [root + 4, .08], [root + 9, .05]]) this.pad(t, pitch(d), long, loud * (heat ? .8 : 1)); }
    // Plucked strings carry the line, resting every fourth bar so the valley can answer.
    const note = this.phrase[i]; if (note !== null && note !== undefined && (bar % 4 !== 3 || i < 4)) this.pluck(t, pitch(note + 7), heat ? .15 : .2, (r() - .5) * .5);
    if (!heat && i % 6 === 3) this.pluck(t, pitch(root + [7, 9, 11][Math.floor(r() * 3)]), .07, .4);
    if (DRUM[heat].includes(i) && (heat || bar % 2 === 0)) this.drum(t, (heat ? .55 : .24) * (i ? .7 : 1), heat > 1 ? 88 : 104); if (TICK[heat].includes(i)) this.click(t, .1 + heat * .03);
    if (heat && (i % 3 === 0 || (heat > 1 && i % 3 === 2))) this.bass(t, pitch(root + (i === 9 ? 4 : 0)), .16 + heat * .03);
    if (heat > 1 && i === 0 && bar % 2 === 0) for (const d of [root, root + 4, root + 7]) this.horn(t, pitch(d) , CFG.step * 10, .09);
  }

  // The instruments
  private voice(t: number, f: number, wave: OscillatorType, to: AudioNode, long: number, tune = 0) { const o = this.ctx.createOscillator(); o.type = wave; o.frequency.value = f; o.detune.value = tune; o.connect(to); o.start(t); o.stop(t + long); return o; }
  private gate(t: number, loud: number, attack: number, long: number, wet: boolean) { const g = this.ctx.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + long); g.connect(this.out); if (wet) g.connect(this.hall); return g; }
  private pluck(t: number, f: number, loud: number, side: number) { const g = this.gate(t, loud, .005, 1.1, true), p = this.ctx.createStereoPanner(); p.pan.value = side; p.connect(g); this.voice(t, f, 'triangle', p, 1.15); const b = this.gate(t, loud * .3, .003, .3, true); this.voice(t, f * 2.005, 'sine', b, .35); }
  private pad(t: number, f: number, long: number, loud: number) { const g = this.gate(t, loud, long * .4, long * 1.35, false), low = this.ctx.createBiquadFilter(); low.frequency.value = 520; low.connect(g); for (const d of [-7, 6]) this.voice(t, f * 2, 'sawtooth', low, long * 1.4, d); }
  private bass(t: number, f: number, loud: number) { const g = this.gate(t, loud, .01, .34, false), low = this.ctx.createBiquadFilter(); low.frequency.setValueAtTime(700, t); low.frequency.exponentialRampToValueAtTime(140, t + .3); low.connect(g); this.voice(t, f, 'sawtooth', low, .36); this.voice(t, f, 'sine', g, .36); }
  private horn(t: number, f: number, long: number, loud: number) { const g = this.gate(t, loud, .16, long, true), low = this.ctx.createBiquadFilter(); low.frequency.setValueAtTime(250, t); low.frequency.linearRampToValueAtTime(1100, t + .3); low.connect(g); for (const d of [-5, 5]) this.voice(t, f * 2, 'sawtooth', low, long, d); }
  private drum(t: number, loud: number, f: number) { const o = this.voice(t, f, 'sine', this.gate(t, loud, .004, .42, true), .45); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(44, t + .16); }
  private click(t: number, loud: number) { const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(); s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 1.8; s.connect(f).connect(this.gate(t, loud, .002, .07, false)); s.start(t, this.random() * 2); s.stop(t + .1); }
}
