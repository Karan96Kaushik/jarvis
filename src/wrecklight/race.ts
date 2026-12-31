/**
 * Wrecklight's driving, traffic, people and crashes: no screen, so `npm run check` can run it on its own. The city comes from `blocks.ts`.
 * Everything has a real place on the map: x to the east, z to the south, and a heading of 0 looks along -z. Traffic keeps left.
 * Blocks are added and dropped all round the player. How far the city reaches grows with speed and shrinks at a standstill.
 */
import { MAP, Plan, WAYS, thing, type Block, type Building, type Kind, type Path, type Thing } from './blocks.ts';
export * from './blocks.ts';

/** Values worth tuning. Distances in metres, times in seconds. */
export const CFG = {
  near: 135, far: 235, breathe: .55,   // how far the city reaches at a standstill and at full speed, and how quickly it changes
  cruise: 15, boost: 24, back: 6.5,    // top speeds
  push: 1.25, brake: 20, coast: 5,     // how quickly it gets there, brakes, and rolls to a stop with nobody driving
  circle: 5.6, grip: 15,               // the tightest turn, and the most sideways force the tyres take
  settle: 10, slide: 8, float: 3,      // how quickly the wheels answer, and how quickly a slide ends in the car and in the ship
  gravity: 20,
  combo: 2.5,                          // seconds between hits that still count as one run
  run: 3.7,                            // how fast people jump clear
  traffic: 12,
  awake: 120,                          // people further off stand still
  memory: 300,                         // blocks whose damage is remembered
};
export type Craft = 'car' | 'ship';
/** `drive` is 1 to go, 0 to stop and -1 to reverse. `hands` is false while nobody is driving. */
export type Input = { steer: number; drive: number; lift: number; boost: boolean; hands: boolean };
export type Happening =
  | { type: 'smash' | 'knock' | 'ram' | 'bowl'; thing: Thing; vx: number; vy: number; vz: number; power: number }
  | { type: 'crash' | 'scrape'; x: number; z: number; power: number } | { type: 'boost' } | { type: 'through'; word: number };

const SIZE: Record<Craft, [number, number, number]> = { car: [1, .55, 2.1], ship: [1.35, .45, 2] };
const BREAKS = new Set<Kind>(['glass', 'shelf', 'stall']);
const vehicle = (k: Kind) => k === 'car' || k === 'bus';
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** How far a turned box reaches along a direction. */
const extent = (face: number, hx: number, hz: number, dx: number, dz: number) => { const c = Math.cos(face), s = Math.sin(face); return Math.abs(dx * c - dz * s) * hx + Math.abs(dx * s + dz * c) * hz; };
type Box = { x: number; z: number; face: number; hx: number; hz: number };
/** Whether two turned boxes touch, seen from above. */
function touch(a: Box, b: Box) {
  const dx = b.x - a.x, dz = b.z - a.z, apart = (x: number, z: number) => Math.abs(dx * x + dz * z) > extent(a.face, a.hx, a.hz, x, z) + extent(b.face, b.hx, b.hz, x, z);
  for (const f of [a.face, b.face]) { const c = Math.cos(f), s = Math.sin(f); if (apart(c, -s) || apart(s, c)) return false; }
  return true;
}
const within = (b: Building, x: number, z: number, more = 0) => Math.abs(b.x - x) < b.hx + more && Math.abs(b.z - z) < b.hz + more;

export class Race {
  craft: Craft = 'car';
  readonly plan: Plan;
  blocks = new Map<string, Block>(); things: Thing[] = []; buildings: Building[] = [];
  x = 0; z = 0; y = 0; heading = 0; vx = 0; vy = 0; vz = 0; time = 0; far = 0;
  /** Speed along the heading, below zero in reverse; sideways speed to the right; and how quickly it is turning, to the right. */
  speed = 0; slip = 0; yaw = 0;
  /** How far the city reaches now. `cap` holds it back on slow devices. */
  reach = CFG.near; cap = 1;
  smashed = 0; people = 0; through = 0; combo = 0; best = 0;
  boosting = false;
  /** What the player last asked for: 1 to go, 0 to stop, -1 to reverse. */
  gear = 0;
  /** Seconds spent pushing against a wall. */
  stuck = 0;
  /** The drive-through building the player is in, if any. */
  inside: Building | null = null;
  // Who and what matters just now, picked out ten times a second: what the car could hit, who moves by themselves, and every vehicle and wreck.
  private near: Thing[] = []; private awake: Thing[] = []; private busy: Thing[] = []; private broken = false;
  private solids: Building[] = []; private open: Building[] = []; private ticks = 0; private gone = new Map<string, Set<number>>();
  private sinceHit = 99; private scraping = 0; private crashing = 0; private nextCar = 0; private happened: Happening[] = [];
  private random: () => number;
  constructor(random: () => number = Math.random, cap = 1) {
    this.random = random; this.cap = cap; this.reach = CFG.near * cap; this.plan = new Plan(Math.floor(random() * 2 ** 31));
    this.x = this.plan.x(0) - MAP.lane; this.z = this.plan.z(0) - 20;
    while (this.grow()); this.around();
    this.things = this.things.filter((t) => Math.hypot(t.x - this.x, t.z - this.z) > 13);
    for (let i = 0; i < 60; i++) this.spawn(30); this.pick();
  }

  /** What happened since the last call. */
  take() { const h = this.happened; this.happened = []; return h; }
  step(dt: number, input: Input) { for (let left = Math.min(dt, .1); left > 1e-6; left -= 1 / 60) this.tick(Math.min(left, 1 / 60), input); }

  private tick(dt: number, input: Input) {
    this.time += dt; this.sinceHit += dt; this.scraping -= dt; this.crashing -= dt; this.ticks++;
    if (this.sinceHit > CFG.combo) this.combo = 0;
    this.drive(dt, input);
    const wide = (CFG.near + (CFG.far - CFG.near) * Math.min(1, Math.abs(this.speed) / CFG.boost)) * this.cap; this.reach += (wide - this.reach) * (1 - Math.exp(-dt * CFG.breathe));
    // One new block at a time, so that no picture has to wait for several.
    if (this.ticks % 6 === 0) { this.grow(); this.shrink(); this.around(); this.pick(); }
    this.traffic(dt);
    for (const t of this.awake) if (t.loose) { t.x += t.vx * dt; t.z += t.vz * dt; this.tumble(t, dt); } else this.stroll(t, dt);
    this.hits();
    const here = this.open.find((b) => within(b, this.x, this.z, -.3)) ?? null;
    if (here && !here.been) { here.been = true; this.through++; this.happened.push({ type: 'through', word: here.word }); }
    this.inside = here;
    if (this.broken) { this.broken = false; this.things = this.things.filter((t) => { if (t.used) this.remember(t); return !t.used; }); this.pick(); }
  }

  // Driving
  private drive(dt: number, input: Input) {
    const drive = input.hands ? clamp(input.drive, -1, 1) : 0, boost = input.boost && drive > 0, ship = this.craft === 'ship', steer = clamp(input.steer, -1, 1);
    if (boost && !this.boosting) this.happened.push({ type: 'boost' });
    this.boosting = boost; this.gear = drive;
    let fx = -Math.sin(this.heading), fz = -Math.cos(this.heading), f = this.vx * fx + this.vz * fz, s = -this.vx * fz + this.vz * fx;
    const want = drive > 0 ? drive * (boost ? CFG.boost : CFG.cruise) : drive * CFG.back;
    // It always brakes to a stop before it changes direction.
    if (!drive || f * want < -.01) { const by = (input.hands ? CFG.brake : CFG.coast) * dt; f = Math.abs(f) <= by ? 0 : f - Math.sign(f) * by; }
    else f += (want - f) * (1 - Math.exp(-dt * CFG.push));
    s *= Math.exp(-dt * (ship ? CFG.float : CFG.slide));
    this.vx = fx * f - fz * s; this.vz = fz * f + fx * s;
    const fast = Math.abs(f), turn = ship ? steer * 1.3 : steer * Math.min(fast / CFG.circle, CFG.grip / Math.max(fast, 1)) * Math.sign(f);
    this.yaw += (turn - this.yaw) * (1 - Math.exp(-dt * CFG.settle)); this.heading -= this.yaw * dt;
    this.x += this.vx * dt; this.z += this.vz * dt; const hit = this.walls();
    fx = -Math.sin(this.heading); fz = -Math.cos(this.heading); this.speed = this.vx * fx + this.vz * fz; this.slip = -this.vx * fz + this.vz * fx; this.far += Math.hypot(this.vx, this.vz) * dt;
    this.stuck = hit && drive && Math.abs(this.speed) < 2 ? this.stuck + dt : 0;
    if (ship) { const to = input.hands ? 1.7 + clamp(input.lift, -1, 1) * 1.4 : 1.1; this.vy = (to - this.y) * 4; this.y += this.vy * dt; } else { this.y = 0; this.vy = 0; }
  }
  /** Keeps the craft out of solid buildings: three circles along it, each pushed out of any wall. A glancing hit turns it along the wall. */
  private walls() {
    const [w, , l] = SIZE[this.craft], arm = l - w; let touched = false;
    for (let round = 0; round < 2; round++) for (const k of [1, -1, 0]) for (const b of this.solids) {
      const fx = -Math.sin(this.heading), fz = -Math.cos(this.heading), cx = this.x + fx * k * arm, cz = this.z + fz * k * arm; if (!within(b, cx, cz, w)) continue;
      let nx = cx - clamp(cx, b.x - b.hx, b.x + b.hx), nz = cz - clamp(cz, b.z - b.hz, b.z + b.hz), away = Math.hypot(nx, nz);
      if (away >= w) continue;
      if (away > 1e-6) { nx /= away; nz /= away; } else { const ox = b.hx - Math.abs(cx - b.x), oz = b.hz - Math.abs(cz - b.z); nx = ox < oz ? Math.sign(cx - b.x) || 1 : 0; nz = ox < oz ? 0 : Math.sign(cz - b.z) || 1; away = -Math.min(ox, oz); }
      const deep = w - away, into = -(this.vx * nx + this.vz * nz); touched = true;
      this.x += nx * deep; this.z += nz * deep; this.heading += k * clamp((nx * fz - nz * fx) * deep / arm * .7, -.06, .06);
      if (into <= 0) continue;
      this.vx += nx * into; this.vz += nz * into; const at = { x: cx - nx * w, z: cz - nz * w, power: into / CFG.cruise };
      if (into > 5 && this.crashing <= 0) { this.crashing = .5; this.vx *= .5; this.vz *= .5; this.happened.push({ type: 'crash', ...at }); }
      else if (into > .7 && this.scraping <= 0) { this.scraping = .12; this.happened.push({ type: 'scrape', ...at }); }
    }
    return touched;
  }

  /** How far one can go from the player along a direction, up to `most`, before meeting a solid wall. For the camera. */
  clear(dx: number, dz: number, most: number, thick = .45) {
    for (const b of this.solids) {
      const [a0, a1] = [(b.x - b.hx - thick - this.x) / (dx || 1e-9), (b.x + b.hx + thick - this.x) / (dx || 1e-9)], [c0, c1] = [(b.z - b.hz - thick - this.z) / (dz || 1e-9), (b.z + b.hz + thick - this.z) / (dz || 1e-9)];
      const from = Math.max(Math.min(a0, a1), Math.min(c0, c1)), to = Math.min(Math.max(a0, a1), Math.max(c0, c1)); if (to > from && from > 0 && from < most) most = from;
    }
    return most;
  }
  /** Whether a place is under the floors above a shop, or under the market roof. */
  under(x: number, z: number) { return this.open.some((b) => within(b, x, z, .5)); }

  // The map
  private distance(b: Block) { return Math.hypot(Math.max(b.x0 - this.x, 0, this.x - b.x1), Math.max(b.z0 - this.z, 0, this.z - b.z1)); }
  /** Adds the nearest missing block within reach. False when there is none. */
  private grow() {
    const { plan, reach } = this, i0 = plan.left(this.x - reach - MAP.front), i1 = plan.left(this.x + reach + MAP.front), j0 = plan.above(this.z - reach - MAP.front), j1 = plan.above(this.z + reach + MAP.front); let best: [number, number] | null = null, near = reach + 12;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      if (this.blocks.has(`${i},${j}`)) continue;
      const d = Math.hypot(Math.max(plan.x(i) - this.x, 0, this.x - plan.x(i + 1)), Math.max(plan.z(j) - this.z, 0, this.z - plan.z(j + 1))); if (d < near) { near = d; best = [i, j]; }
    }
    if (!best) return false;
    const b = plan.block(best[0], best[1], this.gone.get(`${best[0]},${best[1]}`)); this.blocks.set(b.key, b); this.things.push(...b.things); this.buildings.push(...b.buildings); return true;
  }
  /** Drops the blocks out of reach, with a margin so that none comes and goes at the edge. */
  private shrink() {
    const old = [...this.blocks.values()].filter((b) => this.distance(b) > this.reach + 45), out = new Set(old), far = (t: Thing) => Math.hypot(t.x - this.x, t.z - this.z) > this.reach + 40;
    if (!out.size && !this.things.some((t) => !t.home && far(t))) return;
    for (const b of old) this.blocks.delete(b.key);
    this.things = this.things.filter((t) => { if (t.home ? !out.has(t.home) : !far(t)) return true; if (t.loose) this.remember(t); return false; });
    if (out.size) this.buildings = [...this.blocks.values()].flatMap((b) => b.buildings);
  }
  private remember(t: Thing) {
    if (!t.home) return; const { key } = t.home, had = this.gone.get(key) ?? new Set<number>(); had.add(t.n); this.gone.delete(key); this.gone.set(key, had);
    if (this.gone.size > CFG.memory) this.gone.delete(this.gone.keys().next().value!);
  }
  private pick() {
    const { x, z } = this; this.near = []; this.awake = []; this.busy = [];
    for (const t of this.things) { const d = Math.max(Math.abs(t.x - x), Math.abs(t.z - z)); if (d < 40) this.near.push(t); if (t.loose || vehicle(t.kind)) this.busy.push(t); if (t.loose || (t.kind === 'person' && d < CFG.awake)) this.awake.push(t); }
  }
  /** The buildings close enough to matter for the next few steps. */
  private around() { const near = this.buildings.filter((b) => within(b, this.x, this.z, 60)); this.solids = near.filter((b) => !b.open); this.open = near.filter((b) => b.open); }

  // Everyone else
  /** A car somewhere on an open street, at least `least` metres away. */
  private spawn(least: number) {
    const { random: r, plan } = this; if (this.things.filter((t) => t.path).length >= CFG.traffic) return;
    const a = r() * 6.283, far = least + r() * Math.max(0, this.reach - least), px = this.x + Math.cos(a) * far, pz = this.z + Math.sin(a) * far, i = plan.left(px), j = plan.above(pz), d = Math.floor(r() * 4), [dx, dz] = WAYS[d];
    // The stretch that leaves junction (i, j) in direction d.
    if (!plan.open(i, j, d)) return; const path = this.stretch(i, j, d); path.at = r() * path.long * .8;
    const k = path.at / path.long, x = path.x0 + (path.x2 - path.x0) * k, z = path.z0 + (path.z2 - path.z0) * k;
    if (Math.hypot(x - this.x, z - this.z) < least || this.things.some((t) => vehicle(t.kind) && Math.hypot(t.x - x, t.z - z) < 14 && Math.abs((t.x - x) * dz - (t.z - z) * dx) < 2.4)) return;
    const pace = 6 + r() * 3; this.things.push(thing(r() < .14 ? 'bus' : 'car', x, z, Math.floor(r() * 24), { path, pace, face: Math.atan2(-dx, -dz), vx: dx * pace, vz: dz * pace }));
  }
  private lane(i: number, j: number, d: number, off: number): [number, number] { const [dx, dz] = WAYS[d]; return [this.plan.x(i) + dx * off + dz * MAP.lane, this.plan.z(j) + dz * off - dx * MAP.lane]; }
  /** Along the street from junction (i, j) to the next one in direction d. */
  private stretch(i: number, j: number, d: number): Path {
    const a = i + WAYS[d][0], b = j + WAYS[d][1], [x0, z0] = this.lane(i, j, d, 8.5), [x2, z2] = this.lane(a, b, d, -8.5); return { x0, z0, x1: (x0 + x2) / 2, z1: (z0 + z2) / 2, x2, z2, long: Math.hypot(x2 - x0, z2 - z0), at: 0, turn: false, i: a, j: b, d };
  }
  /** Across the junction it has reached: mostly straight on, otherwise left or right. Closed streets are left out. */
  private corner({ i, j, d }: Path): Path {
    const ways = [d, d, (d + 1) % 4, (d + 3) % 4].filter((k) => this.plan.open(i, j, k)), to = ways[Math.floor(this.random() * ways.length)] ?? (d + 2) % 4, [x0, z0] = this.lane(i, j, d, -8.5), [x2, z2] = this.lane(i, j, to, 8.5), same = to === d;
    const x1 = same ? (x0 + x2) / 2 : WAYS[d][0] ? x2 : x0, z1 = same ? (z0 + z2) / 2 : WAYS[d][0] ? z0 : z2, chord = Math.hypot(x2 - x0, z2 - z0);
    return { x0, z0, x1, z1, x2, z2, long: same ? chord : (chord + Math.hypot(x1 - x0, z1 - z0) + Math.hypot(x2 - x1, z2 - z1)) / 2, at: 0, turn: true, i, j, d: to };
  }
  private traffic(dt: number) {
    const cars = this.busy.filter((t) => t.path && !t.loose); if (!cars.length) { if (this.time > this.nextCar) { this.nextCar = this.time + .4; this.spawn(this.reach * .7); } return; }
    const others = this.busy, [w, , l] = SIZE[this.craft];
    for (const c of cars) {
      let p = c.path!; const fx = -Math.sin(c.face), fz = -Math.cos(c.face); let want = p.turn ? Math.min(c.pace, 5.5) : c.pace;
      // Slows for whatever is in front of it, the player included. After a long wait it squeezes past the others, so that junctions never lock up.
      const look = (x: number, z: number, along: number, across: number) => { const dx = x - c.x, dz = z - c.z, ahead = dx * fx + dz * fz, gap = ahead - along - c.hz; if (ahead > 0 && gap < 9 && Math.abs(dz * fx - dx * fz) < across + c.hx + .3) want = Math.min(want, Math.max(0, (gap - 2) * 1.4)); };
      if (this.y < 1.4) look(this.x, this.z, extent(this.heading, w, l, fx, fz), extent(this.heading, w, l, -fz, fx));
      if (c.wait < 5) for (const t of others) if (t !== c && Math.abs(t.x - c.x) < 20 && Math.abs(t.z - c.z) < 20) look(t.x, t.z, extent(t.face, t.hx, t.hz, fx, fz), extent(t.face, t.hx, t.hz, -fz, fx));
      const pace = Math.hypot(c.vx, c.vz), now = pace + (want - pace) * (1 - Math.exp(-dt * 3)); c.wait = now < .4 ? c.wait + dt : c.wait > 5 && c.wait < 8 ? c.wait + dt : 0;
      p.at += now * dt; if (p.at >= p.long) { const over = p.at - p.long; p = c.path = p.turn ? this.stretch(p.i, p.j, p.d) : this.corner(p); p.at = over; }
      const k = p.at / p.long, q = 1 - k; c.x = q * q * p.x0 + 2 * q * k * p.x1 + k * k * p.x2; c.z = q * q * p.z0 + 2 * q * k * p.z1 + k * k * p.z2;
      const tx = q * (p.x1 - p.x0) + k * (p.x2 - p.x1), tz = q * (p.z1 - p.z0) + k * (p.z2 - p.z1), n = Math.hypot(tx, tz) || 1; c.vx = tx / n * now; c.vz = tz / n * now; c.face = Math.atan2(-tx, -tz);
    }
    if (this.time > this.nextCar) { this.nextCar = this.time + .4; this.spawn(this.reach * .7); }
  }

  private stroll(t: Thing, dt: number) {
    const fast = Math.hypot(this.vx, this.vz), dx = t.x - this.x, dz = t.z - this.z;
    if (t.flee > 0) { t.flee -= dt; if (t.flee <= 0) { t.vx = 0; t.vz = 0; } }
    else if (fast > 2 && t.nerve && this.y < 1.6) {
      const mx = this.vx / fast, mz = this.vz / fast, ahead = dx * mx + dz * mz, off = dz * mx - dx * mz;
      if (ahead > 0 && ahead < t.nerve && Math.abs(off) < 2.6) { const way = Math.sign(off) || 1; t.flee = .9 + this.random() * .6; t.vx = -mz * way * CFG.run + mx * .8; t.vz = mx * way * CFG.run + mz * .8; }
    }
    const pace = Math.hypot(t.vx, t.vz); if (pace < .05) return;
    // Turns round at the end of its walk, and nobody runs into a wall.
    if (t.flee <= 0) { const at = t.vx ? t.x : t.z, v = t.vx || t.vz; if ((at > t.high && v > 0) || (at < t.low && v < 0)) { t.vx *= -1; t.vz *= -1; } }
    const x = t.x + t.vx * dt, z = t.z + t.vz * dt; if (this.solids.some((b) => within(b, x, z, .25))) { t.vx *= -1; t.vz *= -1; return; }
    t.x = x; t.z = z; t.stride += pace * dt; t.face = Math.atan2(-t.vx, -t.vz);
  }
  /** Things that have been hit fly, land, slide and lie down. */
  private tumble(t: Thing, dt: number) {
    t.loose += dt; const car = vehicle(t.kind), rest = car ? t.hy : Math.abs(Math.cos(t.turn)) * t.hy + Math.abs(Math.sin(t.turn)) * Math.max(.18, t.hx);
    if (t.loose > 4 && t.y <= rest + .01 && Math.abs(t.vx) + Math.abs(t.vz) < .05) return;   // lies still
    t.vy -= CFG.gravity * dt; t.y += t.vy * dt; if (car) t.face += t.spin * dt; else t.turn += t.spin * dt;
    for (const b of this.solids) if (within(b, t.x, t.z, t.hx)) { const ox = b.hx + t.hx - Math.abs(t.x - b.x), oz = b.hz + t.hx - Math.abs(t.z - b.z); if (ox < oz) { const s = Math.sign(t.x - b.x) || 1; t.x += s * ox; if (t.vx * s < 0) t.vx *= -.3; } else { const s = Math.sign(t.z - b.z) || 1; t.z += s * oz; if (t.vz * s < 0) t.vz *= -.3; } }
    if (t.y > rest) return;
    t.y = rest; if (t.vy < 0) t.vy *= t.vy < -3 ? -.25 : 0;
    const drag = Math.exp(-dt * (car ? 1.9 : 3.2)); t.vx *= drag; t.vz *= drag; t.spin *= drag;
    if (!car) { const flat = Math.round((t.turn - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2; t.turn += (flat - t.turn) * (1 - Math.exp(-dt * 7)); }
  }

  // Hitting things
  private hits() {
    const [w, h, l] = SIZE[this.craft], py = this.y + h, me: Box = { x: this.x, z: this.z, face: this.heading, hx: w, hz: l }, fast = Math.hypot(this.vx, this.vz), fx = -Math.sin(this.heading), fz = -Math.cos(this.heading);
    // The way it is moving, which in reverse is backwards. Things fly off along it and to the side they were hit on.
    const mx = fast > .3 ? this.vx / fast : fx, mz = fast > .3 ? this.vz / fast : fz;
    for (const t of this.near) {
      const dx = t.x - this.x, dz = t.z - this.z; if (Math.abs(dx) > 8 || Math.abs(dz) > 8 || t.used || (t.loose && (!vehicle(t.kind) || t.loose < .7)) || Math.abs(t.y - py) > t.hy + h || !touch(me, t)) continue;
      const side = dz * mx - dx * mz, power = Math.max(0, fast - (t.loose ? 0 : t.vx * mx + t.vz * mz)) / CFG.cruise, go = (out: number, on: number): [number, number] => [mx * on - mz * out, mz * on + mx * out];
      if (vehicle(t.kind)) {
        if (power < .12 || (t.loose && power < .3)) { if (t.loose || t.path === null) { t.x += mx * fast / 60; t.z += mz * fast / 60; } this.slow(.94); continue; }   // only a nudge
        const bus = t.kind === 'bus', out = Math.sign(side || 1); if (!t.loose) this.count();
        this.fling(t, 'ram', go(bus ? out * 3 : side * 2.4, fast * (bus ? .35 : .8)), bus ? 0 : 1.6 + power * 1.4, power, (bus ? .5 : 2.6) * -out * (.6 + this.random() * .8)); this.slow(bus ? .35 : .62); continue;
      }
      // Anyone walking into a car that stands still turns round, and nothing breaks from a touch.
      if (fast < .8) { if (t.kind === 'person' && t.flee <= 0) { t.vx = Math.abs(t.vx) * (Math.sign(dx) || 1); t.vz = Math.abs(t.vz) * (Math.sign(dz) || 1); } continue; }
      this.count();
      if (t.kind === 'person') { this.people++; this.fling(t, 'bowl', go(side * 2.2, fast * (.75 + this.random() * .3)), 2.6 + power * 2.6, power, -5 - this.random() * 5); this.slow(.97); continue; }
      if (!BREAKS.has(t.kind)) { const tall = t.hy > 1.5; this.fling(t, 'knock', go(side * 2, fast * (tall ? .5 : .85)), tall ? .8 : 2 + power * 2, power, tall ? -2.2 : -4 - this.random() * 5); this.slow(tall ? .93 : .985); continue; }
      this.slow(t.kind === 'glass' ? .97 : .95); this.smash(t, go(0, fast * .7), power);
      // The panes on either side go too, which leaves room for the camera to follow.
      if (t.kind === 'glass') for (const n of this.near) if (n !== t && !n.used && n.kind === 'glass' && Math.hypot(n.x - t.x, n.z - t.z) < 3.4) this.smash(n, go(((n.z - this.z) * mx - (n.x - this.x) * mz) * .8, fast * .5), power * .7);
    }
    // Cars that have been hit take out whatever they slide into.
    for (const t of this.busy) if (t.loose && vehicle(t.kind) && Math.hypot(t.vx, t.vz) > 3) for (const n of this.near) {
      if (n === t || n.used || n.loose || Math.abs(n.x - t.x) > 7 || Math.abs(n.z - t.z) > 7 || Math.abs(n.y - t.y) > n.hy + t.hy || !touch(t, n)) continue;
      this.count(); const push: [number, number] = [t.vx * .8 + (n.x - t.x), t.vz * .8 + (n.z - t.z) * .3];
      if (BREAKS.has(n.kind)) this.smash(n, push, .6);
      else { if (n.kind === 'person') this.people++; this.fling(n, vehicle(n.kind) ? 'ram' : n.kind === 'person' ? 'bowl' : 'knock', push, 2.5, .6, vehicle(n.kind) ? 1.5 : -4); t.vx *= .8; t.vz *= .8; }
    }
  }
  private slow(by: number) { this.vx *= by; this.vz *= by; this.speed *= by; }
  private count() { this.sinceHit = 0; this.combo++; this.best = Math.max(this.best, this.combo); }
  private smash(t: Thing, [vx, vz]: [number, number], power: number) { if (t.used) return; t.used = this.broken = true; this.smashed++; this.happened.push({ type: 'smash', thing: t, vx, vy: 1, vz, power }); }
  private fling(t: Thing, type: 'knock' | 'ram' | 'bowl', [vx, vz]: [number, number], vy: number, power: number, spin: number) {
    if (!t.loose && type !== 'bowl') this.smashed++;
    Object.assign(t, { vx, vy, vz, spin, loose: .001, way: Math.atan2(-vx, -vz), path: null }); for (const list of [this.awake, this.busy]) if (!list.includes(t)) list.push(t); this.happened.push({ type, thing: t, vx, vy, vz, power });
  }
}
