/**
 * Wrecklight's driving and crashing: no screen and no imports, so `npm run check` can run it on its own.
 * The player stays at z = 0 facing -z and the road comes to them. The road is straight here; bends are drawn, and pushed on the player.
 */

/** Values worth tuning. Distances in metres, times in seconds. */
export const CFG = {
  half: 9,                      // from the middle of the road to its edge
  ahead: 230,                   // how far off things appear
  cruise: 42, boost: 82, idle: 24,
  steer: 23, grip: 9,           // top sideways speed, and how quickly it is reached
  settle: 17,                   // how quickly it straightens up or changes direction, which is faster, so it goes where it is pointed
  push: 1.6,                    // how hard a bend pushes outwards. Just enough to feel
  gravity: 27,
  combo: 2.2,                   // seconds between smashes that still count as one run
};
export type Craft = 'car' | 'ship';
export type Input = { steer: number; lift: number; boost: boolean; hands: boolean };
export type Kind = 'block' | 'crate' | 'pylon' | 'rock' | 'car' | 'tanker' | 'ramp' | 'pad' | 'ring';
/** x, y, z is the middle; hx, hy, hz are half sizes. Loose things tumble with their own velocity. */
export type Thing = {
  kind: Kind; x: number; y: number; z: number; hx: number; hy: number; hz: number; colour: number;
  vx: number; vy: number; vz: number; loose: number; spin: number; turn: number; used?: boolean;
};
export type Happening =
  | { type: 'smash'; thing: Thing; vx: number; vy: number; vz: number; power: number }
  | { type: 'ram'; thing: Thing; power: number }
  | { type: 'explode'; x: number; y: number; z: number; r: number }
  | { type: 'scrape'; side: number } | { type: 'boost' } | { type: 'ring'; thing: Thing } | { type: 'land'; hard: number } | { type: 'jump' };

const SIZE: Record<Craft, [number, number, number]> = { car: [1, .55, 2.1], ship: [1.35, .45, 2] };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const solid = (k: Kind) => k !== 'ramp' && k !== 'pad' && k !== 'ring';

export class Race {
  craft: Craft = 'car';
  things: Thing[] = [];
  x = 0; y = 0; vx = 0; vy = 0; speed = 0; far = 0; time = 0;
  bend = 0; hill = 0;           // how sharply the road ahead curves sideways and up
  surge = 0;                    // seconds of free boost left, from pads and rings
  smashed = 0; combo = 0; best = 0;
  boosting = false;
  private sinceHit = 99; private nextAt = 60; private air = false; private last = -1;
  private happened: Happening[] = [];
  private random: () => number;
  constructor(random: () => number = Math.random) { this.random = random; }

  /** What happened since the last call. */
  take() { const h = this.happened; this.happened = []; return h; }

  step(dt: number, input: Input) { for (let left = Math.min(dt, .1); left > 1e-6; left -= 1 / 60) this.tick(Math.min(left, 1 / 60), input); }

  private tick(dt: number, input: Input) {
    this.time += dt; this.sinceHit += dt; this.surge = Math.max(0, this.surge - dt);
    if (this.sinceHit > CFG.combo) this.combo = 0;
    const boost = input.boost || this.surge > 0, want = boost ? CFG.boost : input.hands ? CFG.cruise : CFG.idle;
    if (boost && !this.boosting) this.happened.push({ type: 'boost' });
    this.boosting = boost;
    this.speed += (want - this.speed) * (1 - Math.exp(-dt * (boost ? 2.4 : .9)));
    this.far += this.speed * dt;

    // Long lazy bends made of two waves that never quite line up.
    this.bend = (Math.sin(this.far * .0021) * .6 + Math.sin(this.far * .0053 + 2) * .4) * Math.min(1, this.far / 300);
    this.hill = Math.sin(this.far * .0031 + 1) * .6 * Math.min(1, this.far / 300);
    // Drifts back to the middle while nobody is driving.
    const go = !input.hands ? clamp(-this.x * .8, -4, 4) : clamp(input.steer, -1, 1) * CFG.steer * (.7 + .3 * Math.min(1, this.speed / CFG.cruise)) - this.bend * CFG.push * (this.speed / CFG.boost);
    const easing = Math.abs(go) < Math.abs(this.vx) || go * this.vx < 0;
    this.vx += (go - this.vx) * (1 - Math.exp(-dt * (easing ? CFG.settle : CFG.grip) * (this.air ? .5 : 1)));
    this.x += this.vx * dt;
    const [w, h, l] = SIZE[this.craft], edge = CFG.half - w;
    if (Math.abs(this.x) > edge) { const side = Math.sign(this.x); this.x = side * edge; if (Math.abs(this.vx) > 3) this.happened.push({ type: 'scrape', side }); this.vx = 0; }   // slides along the barrier instead of bouncing back across the road
    this.climb(dt, input, l);

    const move = this.speed * dt;
    for (const t of this.things) {
      t.z += move + t.vz * dt; t.x += t.vx * dt; t.y += t.vy * dt; t.turn += t.spin * dt;
      if (!t.loose) continue;
      t.loose -= dt; t.vy -= CFG.gravity * .7 * dt;
      if (t.y < t.hy && t.vy < 0 && Math.abs(t.x) < CFG.half + 1) { t.y = t.hy; t.vy *= -.45; }
      if (t.loose <= 0) { t.loose = 0; t.used = true; this.explode(t, t.kind === 'tanker' ? 9 : 4.5); }
    }
    this.hits(w, h, l);
    this.things = this.things.filter((t) => !t.used && t.z < 14 && t.z > -CFG.ahead - 60 && t.y > -30);
    while (this.far + CFG.ahead > this.nextAt) this.nextAt += this.lay(-(this.nextAt - this.far));
  }

  private climb(dt: number, input: Input, l: number) {
    if (this.craft === 'ship') { const to = input.hands ? 2.7 + clamp(input.lift, -1, 1) * 2.4 : 1.6; this.vy = (to - this.y) * 5; this.y += this.vy * dt; this.air = false; return; }
    const ramp = this.things.find((t) => t.kind === 'ramp' && Math.abs(t.x - this.x) < t.hx && Math.abs(t.z) < t.hz + l * .5);
    const floor = ramp ? clamp((ramp.z + ramp.hz) / (ramp.hz * 2), 0, 1) * ramp.hy * 2 : 0;
    if (ramp && this.y <= floor + .1) { this.vy = this.speed * ramp.hy / ramp.hz * .8; this.y = floor; if (!this.air) this.happened.push({ type: 'jump' }); this.air = true; return; }
    this.vy -= CFG.gravity * dt; this.y += this.vy * dt;
    if (this.y > floor) return;
    if (this.air && this.vy < -6) this.happened.push({ type: 'land', hard: -this.vy });
    this.y = floor; this.vy = 0; this.air = false;
  }

  private hits(w: number, h: number, l: number) {
    const py = this.y + h;
    for (const t of this.things) {
      if (t.used || Math.abs(t.z) > t.hz + l || Math.abs(t.x - this.x) > t.hx + w || (t.kind !== 'pad' && Math.abs(t.y - py) > t.hy + h)) continue;
      if (t.kind === 'pad') { if (this.y < .6 || this.craft === 'ship') { t.used = true; this.surge = Math.max(this.surge, 1.6); } continue; }
      if (t.kind === 'ring') { t.used = true; this.surge = Math.max(this.surge, 2.2); this.happened.push({ type: 'ring', thing: t }); continue; }
      if (!solid(t.kind) || (t.loose && t.loose > .9)) continue;
      const power = this.speed / CFG.cruise;
      this.count();
      if (t.kind === 'car' || t.kind === 'tanker') { this.ram(t, (t.x - this.x) * 5 + this.vx * .5, 7 + this.random() * 7, power); this.speed *= t.kind === 'tanker' ? .8 : .92; this.vx -= Math.sign(t.x - this.x) * 1.5; continue; }
      this.speed *= .988;
      this.smash(t, this.vx * .4, 0, -this.speed * .75, power);
      // Whatever it was leaning on goes too.
      if (t.kind !== 'rock') for (const n of this.things) if (n !== t && !n.used && n.kind === t.kind && Math.abs(n.z - t.z) < 1.6 && Math.hypot(n.x - this.x, n.y - py) < 2.2 + power) this.smash(n, (n.x - this.x) * 3, (n.y - py) * 3, -this.speed * .5, power);
    }
    // Cars that have been hit take out whatever they land on.
    for (const t of this.things) if (t.loose && !t.used) for (const n of this.things) {
      if (n === t || n.used || n.loose || !solid(n.kind) || Math.abs(n.z - t.z) > n.hz + t.hz || Math.abs(n.x - t.x) > n.hx + t.hx || Math.abs(n.y - t.y) > n.hy + t.hy) continue;
      this.count();
      if (n.kind === 'car' || n.kind === 'tanker') this.ram(n, t.vx * .6, 6, 1); else this.smash(n, t.vx, 2, t.vz, 1);
    }
  }
  private count() { this.sinceHit = 0; this.combo++; this.best = Math.max(this.best, this.combo); }
  private smash(t: Thing, vx: number, vy: number, vz: number, power: number) { if (t.used) return; t.used = true; this.smashed++; this.happened.push({ type: 'smash', thing: t, vx, vy, vz, power }); }
  private ram(t: Thing, vx: number, vy: number, power: number) {
    if (t.loose) return;
    this.smashed++; t.vx = vx; t.vy = vy; t.vz = -this.speed * 1.12 - 6; t.spin = (this.random() - .5) * 16; t.loose = 1.1 + this.random() * .5;
    this.happened.push({ type: 'ram', thing: t, power });
  }
  private explode({ x, y, z }: Thing, r: number) {
    this.happened.push({ type: 'explode', x, y, z, r });
    for (const n of this.things) {
      const d = Math.hypot(n.x - x, n.y - y, n.z - z);
      if (n.used || n.loose || !solid(n.kind) || d > r) continue;
      this.count();
      if (n.kind === 'car' || n.kind === 'tanker') this.ram(n, (n.x - x) * 3, 9, 1); else this.smash(n, (n.x - x) * 5, 6, (n.z - z) * 5 - this.speed * .4, 1);
    }
  }

  // Laying things out ahead
  private add(kind: Kind, x: number, y: number, z: number, hx: number, hy: number, hz: number, colour = 0, more: Partial<Thing> = {}) { this.things.push({ kind, x, y, z, hx, hy, hz, colour, vx: 0, vy: 0, vz: 0, loose: 0, spin: 0, turn: 0, ...more }); }
  private car(x: number, z: number) { const big = this.random() < .16; this.add(big ? 'tanker' : 'car', x, big ? 1.3 : .75, z, big ? 1.25 : 1, big ? 1.3 : .75, big ? 4.6 : 2.1, Math.floor(this.random() * 6), { vz: -(13 + this.random() * 9) }); }
  /** Lays one set piece at z and returns the gap before the next. Never the same one twice in a row. */
  private lay(z: number): number {
    const r = this.random, lane = () => (Math.floor(r() * 5) - 2) * 3.3, c = Math.floor(r() * 3);
    let pick = Math.floor(r() * 9); if (pick === this.last) pick = (pick + 1) % 9; this.last = pick;
    if (pick === 0 || pick === 1) {   // a wall right across, sometimes with a second behind it
      const rows = 2 + Math.floor(r() * 3);
      for (let n = 0; n <= +(r() > .6); n++) for (let k = 0; k < 7; k++) for (let y = 0; y < rows; y++) this.add('block', (k - 3) * 2.5, .75 + y * 1.5, z - n * 14, 1.2, .7, .5, (k + y + c) % 3);
      return 62;
    }
    if (pick === 2 || pick === 3) { const n = 3 + Math.floor(r() * 4); for (let i = 0; i < n; i++) this.car(lane(), z - i * 9); return 40 + n * 9; }
    if (pick === 4) {   // a ramp, with a ring to fly through and something to land on
      const x = lane() * .8; this.add('ramp', x, 1.1, z, 2.2, 1.1, 4.5); this.add('ring', x, 4.6, z - 26, 2.6, 2.6, .5);
      for (let k = -1; k < 2; k++) for (let y = 0; y < 2; y++) this.add('crate', x + k * 1.9, .9 + y * 1.8, z - 56, .85, .85, .85, c);
      return 88;
    }
    if (pick === 5) { for (let i = 0; i < 5; i++) for (const s of [-1, 1]) this.add('pylon', s * (3.4 + r() * 4), 2.4, z - i * 11, .38, 2.4, .38, (i + c) % 3); return 72; }
    if (pick === 6) { const x = lane(); for (let y = 0; y < 4; y++) for (let k = 0; k < 4 - y; k++) for (let d = 0; d < 2; d++) this.add('crate', x + (k - (3 - y) / 2) * 1.85, .9 + y * 1.8, z - d * 1.85, .85, .85, .85, (y + c) % 3); return 44; }
    if (pick === 7) { for (let i = 0; i < 12; i++) { const s = .7 + r() * 1.1; this.add('rock', (r() - .5) * 17, s + r() * 5, z - i * 5, s, s, s, i % 3, { spin: (r() - .5) * 3, turn: r() * 6 }); } return 82; }
    const x = lane(); for (let i = 0; i < 3; i++) this.add('pad', x, .05, z - i * 9, 1.5, .1, 2.4); this.add('ring', x, 2.9, z - 34, 2.6, 2.6, .5); this.car(x, z - 62); this.car(lane(), z - 70);
    return 92;
  }
}
