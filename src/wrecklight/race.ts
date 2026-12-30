/**
 * Wrecklight's city, driving and crashing: no screen and no imports, so `npm run check` can run it on its own.
 * The player stays at z = 0 facing -z and the city comes to them. The street is straight here; bends are only drawn.
 * Traffic keeps left. Glass-fronted buildings can be driven through; the rest are solid.
 */

/** Values worth tuning. Distances in metres, times in seconds. */
export const CFG = {
  half: 7,                      // from the middle of the road to the kerb
  front: 12,                    // where the buildings start
  deep: 25,                     // as far from the middle of the road as a car can get
  ahead: 250,                   // how far off things appear
  cruise: 15, boost: 24, idle: 7,
  steer: 9.5, grip: 7,          // top sideways speed, and how quickly it is reached
  settle: 13,                   // how quickly it straightens up or changes direction, which is faster, so it goes where it is pointed
  home: -1.75,                  // the lane it drifts to while nobody is driving
  gravity: 20,
  combo: 2.5,                   // seconds between hits that still count as one run
  lamps: 24,                    // metres between street lamps
  junction: 16,                 // width of a side street
  run: 3.7,                     // how fast people jump clear
};
export type Craft = 'car' | 'ship';
export type Input = { steer: number; lift: number; boost: boolean; hands: boolean };
export type Kind = 'car' | 'bus' | 'person' | 'lamp' | 'tree' | 'post' | 'bin' | 'bench' | 'cone' | 'barrier' | 'table' | 'shelf' | 'stall' | 'glass';
/**
 * x, y, z is the middle; hx, hy, hz are half sizes. `face` is the way it points, and `turn` how far it has tipped over.
 * `loose` counts up from the moment it is hit. For people, `nerve` is how close the car gets before they notice it, and `flee` the time left running.
 */
export type Thing = {
  kind: Kind; x: number; y: number; z: number; hx: number; hy: number; hz: number; colour: number;
  vx: number; vy: number; vz: number; face: number; loose: number; spin: number; turn: number; stride: number; nerve: number; flee: number; pace: number; turning: number; used?: boolean;
};
/** The buildings along the street: how long and tall each is in metres before it is fitted to its plot, which must match the models. `upper` is the height without the ground floor, for the ones that can stand over a shop; `grand` ones keep to their own blocks. */
export const HOUSES = [
  { name: 'villa', long: 12.2, tall: 14.8, upper: 9.7 }, { name: 'narrow', long: 7.9, tall: 14.8 }, { name: 'gabled', long: 16, tall: 16.6, upper: 13.1 }, { name: 'cottage', long: 11.2, tall: 14, upper: 10.3 }, { name: 'merchant', long: 10.8, tall: 14.9 },
  { name: 'flats', long: 16.3, tall: 23, grand: true }, { name: 'offices', long: 11.2, tall: 29.5, grand: true }, { name: 'tower', long: 12.4, tall: 40.8, grand: true },
] as const satisfies readonly { name: string; long: number; tall: number; upper?: number; grand?: boolean }[];
const OVER = HOUSES.flatMap((h, i) => ('upper' in h ? [{ style: i, upper: h.upper }] : []));
export type Place = 'house' | 'shop' | 'hall';
/** `open` ones are drawn as a shell; their glass and what is inside are Things. `style` is the place in HOUSES, and `word` the sign. */
export type Building = { place: Place; x: number; z: number; hx: number; hz: number; h: number; style: number; colour: number; word: number; open: boolean; been?: boolean };
export type Patch = { z: number; x: number; hx: number; hz: number };
export type Happening =
  | { type: 'smash' | 'knock' | 'ram' | 'bowl'; thing: Thing; vx: number; vy: number; vz: number; power: number }
  | { type: 'crash'; power: number } | { type: 'scrape'; side: number; power: number } | { type: 'boost' } | { type: 'through'; word: number };

export const SIGNS = ['MARKET', 'BAKERY', 'BOOKS', 'RECORDS', 'FLOWERS', 'GROCER', 'CAFÉ', 'TOYS'] as const;
const SEATED = new Set([1, 6]);   // signs with tables inside rather than shelves
const SIZE: Record<Craft, [number, number, number]> = { car: [1, .55, 2.1], ship: [1.35, .45, 2] };
/** Half sizes of everything that stands in the street. */
const STUFF: Record<Exclude<Kind, 'glass'>, [number, number, number]> = {
  car: [1, .75, 2.1], bus: [1.25, 1.65, 5], person: [.3, .9, .3], lamp: [.16, 3.4, .16], tree: [.3, 2.6, .3], post: [.3, .8, .3], bin: [.32, .5, .32],
  bench: [.35, .45, .9], cone: [.22, .36, .22], barrier: [1.1, .5, .22], table: [.55, .5, .55], shelf: [.42, 1, 1.5], stall: [1.25, 1.25, .9],
};
const BREAKS = new Set<Kind>(['glass', 'shelf', 'stall']);
const vehicle = (k: Kind) => k === 'car' || k === 'bus';
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Race {
  craft: Craft = 'car';
  things: Thing[] = []; buildings: Building[] = []; junctions: Patch[] = []; parks: Patch[] = [];
  x = CFG.home; y = 0; vx = 0; vy = 0; speed = 0; far = 0; time = 0;
  bend = 0; hill = 0;           // how sharply the street ahead curves sideways and up
  smashed = 0; people = 0; through = 0; combo = 0; best = 0;
  boosting = false; stuck = false;
  /** The drive-through building the player is in, if any. */
  inside: Building | null = null;
  private halls: Building[] = []; private walls: Building[] = [];   // the buildings again, sorted once a step because everyone asks
  private sinceHit = 99; private nextAt = -40; private nextCar = 0; private scraping = 0; private built = 0; private easy = { '-1': false, 1: false };
  private happened: Happening[] = [];
  private random: () => number;
  constructor(random: () => number = Math.random) {
    this.random = random; this.fill();
    for (let z = -46; z > -CFG.ahead; z -= 30 + this.random() * 20) this.drive(z);
  }

  /** What happened since the last call. */
  take() { const h = this.happened; this.happened = []; return h; }

  step(dt: number, input: Input) { for (let left = Math.min(dt, .1); left > 1e-6; left -= 1 / 60) this.tick(Math.min(left, 1 / 60), input); }

  private tick(dt: number, input: Input) {
    this.time += dt; this.sinceHit += dt; this.scraping -= dt;
    if (this.sinceHit > CFG.combo) this.combo = 0;
    const boost = input.boost, want = boost ? CFG.boost : input.hands ? CFG.cruise : CFG.idle;
    if (boost && !this.boosting) this.happened.push({ type: 'boost' });
    this.boosting = boost;
    this.speed += (want - this.speed) * (1 - Math.exp(-dt * 1.1));
    this.bend = (Math.sin(this.far * .004) * .6 + Math.sin(this.far * .0095 + 2) * .4) * Math.min(1, this.far / 200);
    this.hill = Math.sin(this.far * .006 + 1) * .6 * Math.min(1, this.far / 200);

    const [w, h, l] = SIZE[this.craft], steer = clamp(input.steer, -1, 1);
    let go = input.hands ? steer * CFG.steer * (.45 + .55 * Math.min(1, this.speed / CFG.cruise)) : clamp((CFG.home - this.x) * .8, -4, 4);
    // With a solid corner ahead and nobody steering, it heads back to the street by itself.
    const wall = this.solidAhead(w, l, 5 + this.speed * 1.2); if (wall && Math.abs(steer) < .3) go = -Math.sign(wall.x) * CFG.steer * .8;

    let move = this.speed * dt; const hit = this.solidAhead(w, l, move), was = this.stuck; this.stuck = !!hit;
    if (hit) {   // slides along the wall towards the street until it can go on
      if (!was && this.speed > 5) { this.happened.push({ type: 'crash', power: this.speed / CFG.cruise }); this.speed *= .3; }
      move = Math.max(0, -l - hit.z - hit.hz); this.speed = Math.min(this.speed, 4); go = -Math.sign(hit.x) * 6.5;
    }
    const easing = Math.abs(go) < Math.abs(this.vx) || go * this.vx < 0;
    this.vx += (go - this.vx) * (1 - Math.exp(-dt * (easing ? CFG.settle : CFG.grip)));
    this.x += this.vx * dt; this.far += move; this.sides(w, l);
    if (this.craft === 'ship') { const to = input.hands ? 1.7 + clamp(input.lift, -1, 1) * 1.4 : 1.1; this.vy = (to - this.y) * 4; this.y += this.vy * dt; } else { this.y = 0; this.vy = 0; }

    for (const list of [this.buildings, this.junctions, this.parks]) for (const b of list) b.z += move;
    this.halls = this.buildings.filter((b) => b.place === 'hall'); this.walls = this.buildings.filter((b) => !b.open);
    this.traffic(dt, l);
    for (const t of this.things) {
      if (t.kind === 'person' && !t.loose) this.stroll(t, dt);
      t.z += move + t.vz * dt; t.x += t.vx * dt; if (t.loose) this.tumble(t, dt);
    }
    this.hits(w, h, l);
    const here = this.buildings.find((b) => b.open && Math.abs(b.z) < b.hz && Math.abs(b.x - this.x) < b.hx - .3) ?? null;
    if (here && !here.been) { here.been = true; this.through++; this.happened.push({ type: 'through', word: here.word }); }
    this.inside = here;
    this.things = this.things.filter((t) => !t.used && t.z < 16 && !(vehicle(t.kind) && t.z < -CFG.ahead - 40) && Math.abs(t.x) < 70);
    this.buildings = this.buildings.filter((b) => b.z - b.hz < 24); this.junctions = this.junctions.filter((j) => j.z - j.hz < 30); this.parks = this.parks.filter((p) => p.z - p.hz < 24);
    this.fill();
  }

  /** The nearest solid building whose corner is in the way within `reach`. */
  private solidAhead(w: number, l: number, reach: number) {
    let near: Building | null = null;
    for (const b of this.buildings) { const face = b.z + b.hz; if (!b.open && Math.abs(b.x - this.x) < b.hx + w - .02 && face <= -l + .001 && face + reach > -l && (!near || face > near.z + near.hz)) near = b; }
    return near;
  }
  /** Keeps the car on its own side of the walls beside it. */
  private sides(w: number, l: number) {
    let most = CFG.deep;
    for (const b of this.buildings) if (b.z + b.hz > -l + .001 && b.z - b.hz < l) { if (b.place === 'hall') most = Math.min(most, b.hx - w - .3); else if (!b.open && b.x * this.x > 0) most = Math.min(most, Math.abs(b.x) - b.hx - w); }
    if (Math.abs(this.x) <= most) return;
    const side = Math.sign(this.x), fast = Math.abs(this.vx); this.x = side * most; if (fast < .5 || this.vx * side < 0) return;
    this.vx = 0; if (most < CFG.deep && this.scraping <= 0) { this.scraping = .12; this.happened.push({ type: 'scrape', side, power: fast / CFG.steer }); }
  }

  // Everyone else
  private traffic(dt: number, l: number) {
    const cars = this.things.filter((t) => vehicle(t.kind) && !t.loose);
    for (const c of cars) {
      const way = c.turning ? 0 : Math.cos(c.face) > 0 ? -1 : 1;   // -1 drives away from the player, 1 towards them
      let want = c.pace;
      if (way) {
        // Slows for whatever is in front of it, the player included.
        const look = (z: number, x: number, hz: number, hx: number) => { const gap = (z - c.z) * way - hz - c.hz; if (gap > -1 && gap < 9 && Math.abs(x - c.x) < hx + c.hx + .3) want = Math.min(want, Math.max(0, (gap - 2) * 1.4)); };
        look(0, this.x, l, 1); for (const t of this.things) if (t !== c && Math.abs(t.x - c.x) < 5) look(t.z, t.x, t.hz, t.hx);
        const j = this.junctions.find((p) => (p.z - c.z) * way < 4 && (p.z - c.z) * way > 0);
        if (j && (j.hx < 0 ? this.hallNext(j, way) : false)) this.corner(c);
        else if (j && c.nerve > .8 && c.z < -12) this.corner(c);
        c.vz += (way * want - c.vz) * (1 - Math.exp(-dt * 3));
      } else {
        const k = 1 - Math.exp(-dt * 2.6); c.vx += (c.turning * c.pace - c.vx) * k; c.vz -= c.vz * k; c.face = Math.atan2(-c.vx, -c.vz);
        if (Math.abs(c.vx) > Math.abs(c.vz) && c.hz > c.hx) [c.hx, c.hz] = [c.hz, c.hx];
      }
    }
    if (this.far + this.time * 4 > this.nextCar && cars.length < 14) { this.nextCar = this.far + this.time * 4 + 24 + this.random() * 34; this.drive(-CFG.ahead + 10); }
  }
  private hallNext(j: Patch, way: number) { return this.halls.some((b) => (b.z - j.z) * way > 0 && (b.z - j.z) * way < b.hz + CFG.junction); }
  /** Traffic keeps left, so turning left never crosses another lane. */
  private corner(c: Thing) { c.turning = Math.cos(c.face) > 0 ? -1 : 1; }

  private stroll(t: Thing, dt: number) {
    const ahead = -t.z, soon = this.x + this.vx * clamp(ahead / Math.max(this.speed, 4), 0, 1);
    if (t.flee > 0) { t.flee -= dt; if (t.flee <= 0) { t.vx = 0; t.vz = 0; } }
    else if (ahead > 0 && ahead < t.nerve && Math.abs(t.x - soon) < 2.6 && this.y < 1.6) { t.flee = .9 + this.random() * .6; const away = Math.sign(t.x - soon) || 1; t.vx = away * CFG.run; t.vz = -.8; }
    // Turns round at the far pavement, and before walking into a glass front.
    else if (Math.abs(t.x) > 11.2 && Math.abs(t.vx) > .3 && t.x * t.vx > 0) t.vx *= -1;
    else if (t.vz && this.halls.some((b) => Math.abs(t.z - b.z) < b.hz + 1.2 && (b.z - t.z) * t.vz > 0)) t.vz *= -1;
    const pace = Math.hypot(t.vx, t.vz); t.stride += pace * dt; if (pace > .1) t.face = Math.atan2(-t.vx, -t.vz);
  }
  /** Things that have been hit fly, land, slide and lie down. */
  private tumble(t: Thing, dt: number) {
    t.loose += dt; t.vy -= CFG.gravity * dt; t.y += t.vy * dt; const car = vehicle(t.kind);
    if (car) t.face += t.spin * dt; else t.turn += t.spin * dt;
    const rest = car ? t.hy : Math.abs(Math.cos(t.turn)) * t.hy + Math.abs(Math.sin(t.turn)) * Math.max(.18, t.hx);
    const front = this.walls.some((b) => b.x * t.x > 0 && Math.abs(b.z - t.z) < b.hz && Math.abs(t.x) > Math.abs(b.x) - b.hx - t.hx);
    if (front && t.vx * t.x > 0) t.vx *= -.3;
    if (t.y > rest) return;
    t.y = rest; if (t.vy < 0) t.vy *= t.vy < -3 ? -.25 : 0;
    const drag = Math.exp(-dt * (car ? 1.9 : 3.2)); t.vx *= drag; t.vz *= drag; t.spin *= drag;
    if (!car) { const flat = Math.round((t.turn - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2; t.turn += (flat - t.turn) * (1 - Math.exp(-dt * 7)); }
  }

  // Hitting things
  private hits(w: number, h: number, l: number) {
    const py = this.y + h;
    for (const t of this.things) {
      if (Math.abs(t.z) > t.hz + l || t.used || (t.loose && (!vehicle(t.kind) || t.loose < .7)) || Math.abs(t.x - this.x) > t.hx + w || Math.abs(t.y - py) > t.hy + h) continue;
      const power = (this.speed + Math.max(0, t.vz)) / CFG.cruise, side = t.x - this.x;
      if (vehicle(t.kind)) {
        const bus = t.kind === 'bus'; if (!t.loose) this.count(); else if (power < .25) continue;
        this.fling(t, 'ram', (bus ? Math.sign(side || 1) * 3 : side * 2.4) + this.vx * .4, bus ? 0 : 1.6 + power * 1.4, -this.speed * (bus ? .35 : .8), power, (bus ? .5 : 2.6) * -Math.sign(side || 1) * (.6 + this.random() * .8));
        this.speed *= bus ? .35 : .62; this.vx -= Math.sign(side) * 2; continue;
      }
      this.count();
      if (t.kind === 'person') { this.people++; this.fling(t, 'bowl', side * 2.2 + this.vx * .6, 2.6 + power * 2.6, -this.speed * (.75 + this.random() * .3), power, -5 - this.random() * 5); this.speed *= .97; continue; }
      if (!BREAKS.has(t.kind)) { const tall = t.hy > 1.5; this.fling(t, 'knock', side * 2 + this.vx * .4, tall ? .8 : 2 + power * 2, -this.speed * (tall ? .5 : .85), power, tall ? -2.2 : -4 - this.random() * 5); this.speed *= tall ? .93 : .985; continue; }
      this.speed *= t.kind === 'glass' ? .97 : .95; this.smash(t, this.vx * .5, -this.speed * .7, power);
      // The panes on either side go too, which leaves room for the camera to follow.
      if (t.kind === 'glass') for (const n of this.things) if (n !== t && !n.used && n.kind === 'glass' && Math.hypot(n.x - t.x, n.z - t.z) < 3.4) this.smash(n, (n.x - this.x) * .8, -this.speed * .5, power * .7);
    }
    // Cars that have been hit take out whatever they slide into.
    for (const t of this.things) if (vehicle(t.kind) && t.loose && Math.hypot(t.vx, t.vz) > 3) for (const n of this.things) {
      if (n === t || n.used || n.loose || Math.abs(n.z - t.z) > n.hz + t.hz || Math.abs(n.x - t.x) > n.hx + t.hx || Math.abs(n.y - t.y) > n.hy + t.hy) continue;
      this.count(); const vx = t.vx * .8 + (n.x - t.x), vz = t.vz * .8;
      if (BREAKS.has(n.kind)) this.smash(n, vx, vz, .6);
      else { if (n.kind === 'person') this.people++; this.fling(n, vehicle(n.kind) ? 'ram' : n.kind === 'person' ? 'bowl' : 'knock', vx, 2.5, vz, .6, vehicle(n.kind) ? 1.5 : -4); t.vx *= .8; t.vz *= .8; }
    }
  }
  private count() { this.sinceHit = 0; this.combo++; this.best = Math.max(this.best, this.combo); }
  private smash(t: Thing, vx: number, vz: number, power: number) { if (t.used) return; t.used = true; this.smashed++; this.happened.push({ type: 'smash', thing: t, vx, vy: 1, vz, power }); }
  private fling(t: Thing, type: 'knock' | 'ram' | 'bowl', vx: number, vy: number, vz: number, power: number, spin: number) {
    if (!t.loose && type !== 'bowl') this.smashed++;
    Object.assign(t, { vx, vy, vz, spin, loose: .001 }); this.happened.push({ type, thing: t, vx, vy, vz, power });
  }

  // Laying the city out ahead
  private fill() { while (this.far + CFG.ahead + 60 > this.nextAt) this.nextAt += this.lay(-(this.nextAt - this.far)); }
  private add(kind: Kind, x: number, z: number, more: Partial<Thing> = {}) {
    const [hx, hy, hz] = kind === 'glass' ? [1.36, 2.2, .07] : STUFF[kind];
    this.things.push({ kind, x, y: hy, z, hx, hy, hz, colour: Math.floor(this.random() * 24), vx: 0, vy: 0, vz: 0, face: 0, loose: 0, spin: 0, turn: 0, stride: this.random() * 6, nerve: 0, flee: 0, pace: 0, turning: 0, ...more });
  }
  /** Most people see the car coming, some later than others, and a third are looking at their phones. */
  private person(x: number, z: number, vx = 0, vz = 0) { this.add('person', x, z, { vx, vz, face: this.random() * 6.3, nerve: this.random() < .35 ? 0 : 5 + this.random() * 9 }); }
  private drive(z: number) {
    const r = this.random, away = r() < .5, bus = r() < .14, lane = bus || r() < .5 ? 5.2 : 1.8, x = away ? -lane : lane, way = away ? -1 : 1, pace = 6 + r() * 3;
    if (this.buildings.some((b) => b.place === 'hall' && Math.abs(b.z - z) < b.hz + CFG.junction + 6) || this.things.some((t) => Math.abs(t.z - z) < 13 && Math.abs(t.x - x) < 2.4)) return;
    this.add(bus ? 'bus' : 'car', x, z, { face: away ? 0 : Math.PI, vz: way * pace, pace, nerve: r() });
  }
  /** A row of buildings that fills `long` metres. Tries a few, and keeps the one that needs the least stretching. */
  private houses(side: number, z: number, long: number, inner = CFG.front) {
    const r = this.random, grand = Math.floor(this.built / 3) % 3 === 1; let row: number[] = [1], best = Infinity;
    for (let t = 0; t < 12; t++) {
      const pick: number[] = []; let sum = 0;
      while (long - sum > 4) { const fit = HOUSES.flatMap((h, i) => (('grand' in h) === (grand && long > 30) && h.long < (long - sum) * 1.15 ? [i] : [])), other = fit.filter((i) => i !== pick.at(-1)), from = other.length ? other : fit; if (!from.length) break; const i = from[Math.floor(r() * from.length)]; pick.push(i); sum += HOUSES[i].long; }
      const off = sum ? Math.abs(Math.log(long / sum)) : Infinity; if (off < best) { best = off; row = pick; }
    }
    const k = long / row.reduce((s, i) => s + HOUSES[i].long, 0); let at = z;
    for (const style of row) { const hz = HOUSES[style].long * k / 2; this.buildings.push({ place: 'house', x: side * (inner + 7), z: at - hz, hx: 7, hz, h: HOUSES[style].tall * Math.sqrt(k) * (.94 + r() * .14), style, colour: Math.floor(r() * 24), word: 0, open: false }); at -= hz * 2; }
  }
  /** A row of panes from one point to another, along x or along z. */
  private panes(x0: number, z0: number, x1: number, z1: number) { const long = Math.hypot(x1 - x0, z1 - z0), n = Math.round(long / 2.8), along = Math.abs(z1 - z0) > 1; for (let i = 0; i < n; i++) { const f = (i + .5) / n, half = long / n / 2 - .03; this.add('glass', x0 + (x1 - x0) * f, z0 + (z1 - z0) * f, along ? { hx: .07, hz: half } : { hx: half, hz: .07 }); } }
  /** A shop with nothing but glass between the inside and the street. `near` is false when it leans on the building before it. */
  private shop(side: number, z: number, near: boolean) {
    const r = this.random, hz = 14, over = OVER[Math.floor(r() * OVER.length)], word = 1 + Math.floor(r() * (SIGNS.length - 1)), a = side * CFG.front, b = side * (CFG.front + 14), seated = SEATED.has(word);
    this.buildings.push({ place: 'shop', x: side * (CFG.front + 7), z, hx: 7, hz, h: 4.5 + over.upper * (.95 + r() * .12), style: over.style, colour: Math.floor(r() * 24), word, open: true });
    this.panes(a, z + hz, a, z - hz); this.panes(a, z - hz, b, z - hz); if (near) this.panes(a, z + hz, b, z + hz);
    for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) if (r() < .85) this.add(seated ? 'table' : 'shelf', side * (15 + k * 3.7), z + 9 - i * 6 + (r() - .5));
    for (let i = 0; i < 5; i++) this.person(side * (13.5 + r() * 10.5), z + (r() - .5) * 24);
    if (seated) for (let i = 0; i < 3; i++) this.add('table', side * 10.6, z + 8 - i * 7);
  }
  private park(side: number, z: number, long: number) {
    const r = this.random; this.parks.push({ x: side * 19, z: z - long / 2, hx: 6.6, hz: long / 2 - .4 });
    for (let d = 5; d < long - 3; d += 7) { this.add('tree', side * (14 + r() * 2), z - d); this.add('tree', side * (21 + r() * 3), z - d - 2); if (r() < .7) this.add('bench', side * (17.6 + r()), z - d - 3); }
    for (let i = 0; i < long / 4; i++) this.person(side * (13 + r() * 10), z - r() * long);
  }
  /** Lays a side street and the block after it. Returns how long they are together. */
  private lay(z0: number): number {
    const r = this.random, n = this.built++, kind = (k: number) => (k % 5 === 3 ? 'hall' : k % 5 === 1 ? 'square' : 'street'), what = kind(n), then = kind(n + 1);
    // hx is negative on the side streets next to a hall, where all traffic turns off.
    const j = z0 - CFG.junction / 2, z = z0 - CFG.junction, far = this.far - z, quiet = far < 45; this.junctions.push({ x: 0, z: j, hx: what === 'hall' || kind(n - 1) === 'hall' ? -1 : 1, hz: CFG.junction / 2 });
    for (const d of [-1, 1]) for (let i = 0; i < 3; i++) if (!quiet) this.person((r() - .5) * 20, j + d * 11 + (r() - .5) * 2, (r() < .5 ? -1 : 1) * (1.1 + r() * .5));

    if (what === 'hall') {
      const hz = 17, at = z - hz; this.buildings.push({ place: 'hall', x: 0, z: at, hx: 13, hz, h: 11, style: 0, colour: 0, word: 0, open: true });
      for (const s of [-1, 1]) this.houses(s, z, hz * 2, 13);
      this.panes(-12.6, z - .2, 12.6, z - .2); this.panes(-12.6, z - hz * 2 + .2, 12.6, z - hz * 2 + .2);
      for (let i = 0; i < 4; i++) for (const x of [-9.4, -5.6, -1.9, 1.9, 5.6, 9.4]) if (r() < .55) this.add('stall', x + (r() - .5) * .6, z - 6 - i * 7.2);
      for (let i = 0; i < 14; i++) this.person((r() - .5) * 22, z - 3 - r() * 28);
      this.easy = { '-1': false, 1: false }; return CFG.junction + hz * 2;
    }

    const long = 84 + Math.floor(r() * 3) * 8, garden = r() < .5 ? -1 : 1; let any = false;
    for (const s of [-1, 1] as const) {
      let from = z, left = long;
      if (what === 'square' && s === garden) { this.park(s, from, long); this.easy[s] = true; continue; }
      // After driving out of a shop there is always open ground or another shop, never a blank wall.
      if (this.easy[s]) { if (r() < .5) { this.shop(s, from - 14, true); from -= 28; left -= 28; any = true; } this.park(s, from, 20); from -= 20; left -= 20; }
      const end = then !== 'hall' && left > 40 && (r() < .6 || (s === 1 && !any)); if (end) { left -= 28; any = true; }
      this.houses(s, from, left); if (end) this.shop(s, from - left - 14, false); this.easy[s] = end;
    }
    // Along the pavements
    for (let at = Math.ceil((far + 2) / CFG.lamps) * CFG.lamps; at < far + long - 1; at += CFG.lamps) for (const s of [-1, 1]) this.add('lamp', s * 7.7, this.far - at, { face: s > 0 ? 0 : Math.PI });
    const trees = r() < .6;
    for (let d = 6; d < long - 4; d += 9) for (const s of [-1, 1]) { const pick = r(), x = s * (8.3 + r() * .4), at = z - d - r() * 3; if (Math.abs((this.far - at) % CFG.lamps) < 1.6) continue; if (trees && pick < .45) this.add('tree', s * 8.4, at); else if (pick < .58) this.add('bin', x, at); else if (pick < .66) this.add('post', x, at); else if (pick < .8) this.add('bench', x, at); }
    for (let i = 0; i < 14; i++) { const s = i % 2 ? 1 : -1; this.person(s * (9.2 + r() * 2.1), z - r() * long, 0, (r() < .5 ? -1 : 1) * (.9 + r() * .7)); }
    if (quiet) return CFG.junction + long;
    for (let i = 0; i < 2; i++) this.person((r() - .5) * 12, z - 12 - r() * (long - 24), (r() < .5 ? -1 : 1) * 1.2);   // crossing where they should not
    if (r() < .45) { const x = (r() < .5 ? -1 : 1) * 5.2, at = z - 20 - r() * (long - 46); this.add('barrier', x, at); this.add('barrier', x, at - 12, {}); for (let i = 0; i < 5; i++) this.add('cone', x - Math.sign(x) * 1.7, at + 1 - i * 3.3); }
    return CFG.junction + long;
  }
}
