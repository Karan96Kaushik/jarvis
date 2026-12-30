/** Galehook's walking lighthouses: how they walk, where their bolts are, and what they do about you. No screen code. */

export type V = { x: number; y: number; z: number };
export const v = (x = 0, y = 0, z = 0): V => ({ x, y, z });
export const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
export const away = (a: V, b: V) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

export type Breed = 'stilt' | 'scuttle' | 'string' | 'toller';
/**
 * `high` is the platform the tower stands on, `wide` its radius and `tower` the height above it. `pace` is in metres a second.
 * `bolts` come out in stages: every bolt of one stage has to go before the next is uncovered.
 */
export type Spec = { name: string; high: number; wide: number; tower: number; legs: number; spread: number; pace: number; stages: number[]; aim: number; burn: number; idle: number; stride: number };
export const BREEDS: Record<Breed, Spec> = {
  stilt: { name: 'Long Meg', high: 31, wide: 5.2, tower: 22, legs: 3, spread: 14, pace: 5, stages: [3], aim: 1.8, burn: .6, idle: 5.2, stride: 9 },
  scuttle: { name: 'Harbour light', high: 21, wide: 7.5, tower: 13, legs: 6, spread: 15, pace: 7, stages: [3], aim: 2, burn: .45, idle: 7, stride: 8 },
  string: { name: 'The String', high: 42, wide: 3.2, tower: 0, legs: 0, spread: 0, pace: 12, stages: [4], aim: 0, burn: 0, idle: 3.2, stride: 0 },
  toller: { name: 'Old Toller', high: 40, wide: 9, tower: 40, legs: 4, spread: 20, pace: 3.6, stages: [4, 3], aim: 1.4, burn: 1.1, idle: 3, stride: 12 },
};
/** Values worth tuning. */
export const WALK = {
  lane: 70,        // they walk a ring this far from the middle
  sway: 6,         // and wander this far to either side of it
  buoys: 8, gap: 8.5,   // the String: how many buoys, and metres between them
  settle: 5,       // seconds a lighthouse takes to lie down
  shutter: 6,      // seconds a harbour light leaves its shutters open after it shines. Has to be less than the time between its beams
  guard: 5,        // seconds a beast covers its other bolts after losing one
  toll: 1.7,       // seconds of warning before the bell is heard
  turn: .26,       // radians a second the lit beam can follow you
};

export type Leg = { turn: number; hip: V; knee: V; foot: V; from: V; to: V; t: number };
export type Bolt = { stage: number; out: boolean; /** Work already done on it, 0 to 1. */ loose: number; open: boolean; /** Somebody is hanging from it, so its shutter cannot close. */ jam: boolean; at: V; /** Which way it faces. */ face: V };
/** walk: getting about. aim: a thin light looks for you. burn: the beam is hot. toll: drawing back the bell. bare: only the lamp is left. rest: asleep. */
export type State = 'walk' | 'aim' | 'burn' | 'toll' | 'bare' | 'rest';
export type Told = (type: 'aim' | 'burn' | 'draw' | 'toll' | 'step' | 'flare' | 'shut' | 'open', at: V, size: number) => void;

export class Beast {
  readonly spec: Spec; readonly bolts: Bolt[] = []; readonly legs: Leg[] = [];
  /** The String's buoys, first to last. Empty for everything with legs. */
  readonly buoys: V[] = [];
  p = v(); yaw = 0; lean = 0; lamp = v(); state: State = 'walk'; t = 0; age = 0; stage = 0;
  /** Where the beam points. */
  aim = v(); shutters = 0; guard = 0; sunk = 0; flinch = 0; private track: number; private tolls = 0; private slow = 1; private fell = 0; private way: 1 | -1;
  readonly id: number; readonly breed: Breed; private gentle: number;
  /** `gentle` above 1 gives longer warnings, for players using a camera. */
  constructor(id: number, breed: Breed, where: number, way: 1 | -1, gentle = 1) {
    this.id = id; this.breed = breed; this.gentle = gentle; const s = this.spec = BREEDS[breed]; this.track = where; this.way = way;
    s.stages.forEach((n, stage) => { for (let i = 0; i < n; i++) this.bolts.push({ stage, out: false, loose: 0, open: stage === 0 && breed !== 'scuttle', jam: false, at: v(), face: v(0, 0, 1) }); });
    for (let i = 0; i < s.legs; i++) this.legs.push({ turn: (i + .5) / s.legs * Math.PI * 2, hip: v(), knee: v(), foot: v(), from: v(), to: v(), t: 1 });
    if (breed === 'string') for (let i = 0; i < WALK.buoys; i++) this.buoys.push(v());
    this.place(); for (const l of this.legs) { const h = this.home(l, 0); Object.assign(l.foot, h); Object.assign(l.from, h); Object.assign(l.to, h); } this.pose();
    this.t = -1.5;
  }
  get left() { return this.bolts.filter((b) => !b.out).length; }
  /** True while there is still something to be done here. */
  get up() { return this.state !== 'rest'; }
  /** The middle of the thing, for cameras to look at. */
  get heart(): V { const { spec: s, p } = this; return this.breed === 'string' ? this.buoys[2] : v(p.x, p.y + s.tower * .35, p.z); }

  private ring(track: number): V {
    if (this.breed === 'string') { const a = track / WALK.lane, r = WALK.lane + 9 * Math.sin(track * .051); return v(Math.cos(a) * r, this.spec.high + 13 * Math.sin(track * .037 + 1), Math.sin(a) * r); }
    const a = track / WALK.lane, r = WALK.lane + WALK.sway * Math.sin(a * 3 + this.id); return v(Math.cos(a) * r, this.spec.high, Math.sin(a) * r);
  }
  private place() {
    const at = this.ring(this.track), on = this.ring(this.track + this.way); this.yaw = Math.atan2(on.x - at.x, on.z - at.z);
    if (this.state === 'rest' && this.breed !== 'string') at.y = this.fell;   // sinks from where it knelt
    const breathe = Math.sin(this.age * 1.7 + this.id) * .5, drop = smooth(this.sunk);
    const low = this.breed === 'string' ? (this.state === 'rest' ? -14 : 26) : this.state === 'rest' ? 4 : this.spec.high * .64;
    at.y = at.y + (low - at.y) * drop + breathe * (1 - drop); Object.assign(this.p, at);
  }
  private home(l: Leg, lead: number): V { const a = l.turn + this.yaw, r = this.spec.spread; return v(this.p.x + Math.sin(a) * r + Math.sin(this.yaw) * lead, 0, this.p.z + Math.cos(a) * r + Math.cos(this.yaw) * lead); }

  /** One small step of time. `me` is the player, `going` their speed and direction. */
  step(dt: number, me: V, going: V, tell: Told, /** Another beast is shining, so this one waits its turn. */ wait = false) {
    const { spec: s } = this; this.age += dt; this.t += dt; this.flinch = Math.max(0, this.flinch - dt);
    const walking = this.state === 'walk' || this.state === 'aim' || this.breed === 'string', pace = this.state === 'bare' || this.state === 'rest' ? 0 : walking ? 1 : .25;
    this.slow += ((this.flinch > 0 ? .3 : pace) - this.slow) * (1 - Math.exp(-dt * 2.5)); this.track += this.way * s.pace * this.slow * dt;
    this.sunk = this.state === 'rest' ? Math.min(1, this.sunk + dt / WALK.settle) : this.state === 'bare' ? Math.min(1, this.sunk + dt / 2.2) : this.sunk;
    this.lean += ((this.flinch > 0 ? Math.sin(this.age * 21) * .07 * this.flinch : 0) - this.lean) * (1 - Math.exp(-dt * 14));
    this.place(); this.stepping(dt, tell); this.pose(); this.mood(dt, me, going, tell, wait);
  }
  private stepping(dt: number, tell: Told) {
    const { legs, spec: s } = this, busy = legs.filter((l) => l.t < 1).length, lead = this.slow * s.stride * .55;
    let worst: Leg | null = null, far = s.stride * .5;
    for (const l of legs) {
      if (l.t < 1) { l.t = Math.min(1, l.t + dt / (.5 + s.stride * .025)); const k = smooth(l.t); l.foot.x = l.from.x + (l.to.x - l.from.x) * k; l.foot.z = l.from.z + (l.to.z - l.from.z) * k; l.foot.y = Math.sin(l.t * Math.PI) * s.stride * .42; if (l.t === 1) { l.foot.y = 0; tell('step', l.foot, s.wide / 6); } continue; }
      const h = this.home(l, 0), d = Math.hypot(h.x - l.foot.x, h.z - l.foot.z); if (d > far) { far = d; worst = l; }
    }
    if (worst && busy < Math.max(1, Math.floor(legs.length / 3))) { Object.assign(worst.from, worst.foot); worst.to = this.home(worst, lead); worst.t = 0; }
  }
  /** Works out every joint, bolt and lamp from where the body and feet are. */
  private pose() {
    const { p, spec: s, yaw } = this, spot = (turn: number, r: number, up: number): V => v(p.x + Math.sin(yaw + turn) * r, p.y + up, p.z + Math.cos(yaw + turn) * r);
    if (this.breed === 'string') {
      this.buoys.forEach((b, i) => { const at = this.ring(this.track - this.way * i * WALK.gap); at.y += ((this.state === 'rest' ? -14 : 26) - at.y) * smooth(this.sunk * 1.5 - i * .06); Object.assign(b, at); });
      this.bolts.forEach((b, i) => { const at = this.buoys[[1, 2, 4, 5][i]];   // clear of the last one, where the flares come from
        b.at = v(at.x, at.y + s.wide * .95, at.z); b.face = v(0, 1, 0); }); Object.assign(this.lamp, this.buoys[0]); return;
    }
    for (const l of this.legs) {
      const hip = spot(l.turn, s.wide * .8, -1), dx = l.foot.x - hip.x, dy = l.foot.y - hip.y, dz = l.foot.z - hip.z, d = Math.hypot(dx, dy, dz), out = Math.hypot(dx, dz) || 1;
      // The knee is lifted out and up from the middle of the leg, more when the leg is folded.
      const bone = s.high * .62, bend = Math.sqrt(Math.max(4, bone * bone - d * d / 4)); l.hip = hip; l.knee = v(hip.x + dx * .5 + dx / out * bend * .8, hip.y + dy * .5 + bend * .62, hip.z + dz * .5 + dz / out * bend * .8);
    }
    const turning = this.breed === 'toller' ? this.age * .35 : 0;
    this.bolts.forEach((b, i) => {
      if (this.breed === 'stilt' && i < 2 || this.breed === 'toller' && b.stage === 0) { const l = this.legs[i], n = Math.hypot(l.knee.x - p.x, l.knee.z - p.z) || 1; b.face = v((l.knee.x - p.x) / n, .15, (l.knee.z - p.z) / n); b.at = v(l.knee.x + b.face.x * 1.7, l.knee.y + .4, l.knee.z + b.face.z * 1.7); return; }
      const low = this.breed === 'toller', turn = low ? (i - 4) / 3 * Math.PI * 2 + turning - yaw : this.breed === 'stilt' ? Math.PI : i / 3 * Math.PI * 2, r = low ? s.wide * .78 : this.breed === 'stilt' ? s.wide * .8 : s.wide * 1.1, up = low ? s.tower * .52 : this.breed === 'stilt' ? s.tower * .45 : 1;
      b.at = spot(turn, r, up); b.face = v(Math.sin(yaw + turn), 0, Math.cos(yaw + turn));
    });
    this.lamp = v(p.x, p.y + s.tower, p.z);
  }
  private mood(dt: number, me: V, going: V, tell: Told, wait: boolean) {
    const { spec: s, lamp } = this, go = (state: State) => { this.state = state; this.t = 0; };
    if (this.breed === 'scuttle' && this.shutters > 0 && this.up) { this.shutters -= dt; if (this.shutters <= 0) tell('shut', this.p, 1); }
    if (this.up && (this.breed === 'scuttle' ? this.shutters <= 0 : this.guard > 0)) for (const b of this.bolts) if (!b.jam) b.open = false;
    if (this.guard > 0 && this.up && (this.guard -= dt) <= 0) { for (const b of this.bolts) if (!b.out && b.stage === this.stage) b.open = true; tell('open', this.p, 1); }
    if (this.state === 'bare' || this.state === 'rest') return;
    if (this.breed === 'string') { if (this.t > s.idle) { this.t = 0; tell('flare', this.buoys[WALK.buoys - 1], 1); } return; }
    if (this.state === 'walk') {
      if (this.t < s.idle || wait) return;
      const near = away(me, this.p) < 55; if (this.breed === 'toller' && near && this.tolls % 2 === 0) { this.tolls++; go('toll'); tell('draw', lamp, 1); return; } this.tolls++;
      go('aim'); Object.assign(this.aim, me); tell('aim', lamp, 1);
    } else if (this.state === 'aim') {
      // Looks where you are going to be, then stops looking just before it shines: that is the moment to swerve.
      const long = s.aim * this.gentle, ahead = .45; if (this.t < long - .38) { const k = 1 - Math.exp(-dt * 7); this.aim.x += (me.x + going.x * ahead - this.aim.x) * k; this.aim.y += (me.y + going.y * ahead - this.aim.y) * k; this.aim.z += (me.z + going.z * ahead - this.aim.z) * k; }
      if (this.t > long) { go('burn'); tell('burn', lamp, 1); if (this.breed === 'scuttle') { this.shutters = WALK.shutter * this.gentle; for (const b of this.bolts) b.open = !b.out; tell('open', this.p, 1); } }
    } else if (this.state === 'burn') {
      const d = away(this.aim, lamp) || 1, most = WALK.turn * d * dt, gap = away(me, this.aim), k = gap > most ? most / gap : 1; this.aim.x += (me.x - this.aim.x) * k; this.aim.y += (me.y - this.aim.y) * k; this.aim.z += (me.z - this.aim.z) * k;
      if (this.t > s.burn) go('walk');
    } else if (this.state === 'toll' && this.t > WALK.toll * this.gentle) { tell('toll', lamp, 1); go('walk'); }
  }
  /** How far a point is from the hot part of the beam, which carries on well past where it is aimed. */
  offBeam(q: V): number {
    if (this.state !== 'burn') return Infinity; const { lamp: a, aim: b } = this, d = away(a, b) || 1, ux = (b.x - a.x) / d, uy = (b.y - a.y) / d, uz = (b.z - a.z) / d, along = clamp((q.x - a.x) * ux + (q.y - a.y) * uy + (q.z - a.z) * uz, 0, 170);
    return Math.hypot(q.x - a.x - ux * along, q.y - a.y - uy * along, q.z - a.z - uz * along);
  }
  /** Takes a bolt out. Returns true when that was the last one of all. */
  unbolt(b: Bolt): boolean {
    b.out = true; b.open = false; this.flinch = 1.5; if (this.state === 'aim' || this.state === 'toll') { this.state = 'walk'; this.t = 0; }
    // Everything else is covered for a while: get clear, turn round and come back for the next.
    if (this.left) { if (!this.bolts.some((o) => !o.out && o.stage === this.stage)) this.stage++; if (this.breed === 'scuttle') this.shutters = Math.min(this.shutters, .01); else if (this.breed !== 'string') { this.guard = WALK.guard; for (const o of this.bolts) if (!o.jam) o.open = false; } return false; }
    this.state = 'bare'; this.t = 0; return true;
  }
  sleep() { this.fell = this.p.y; this.state = 'rest'; this.t = 0; this.sunk = 0; }
}
