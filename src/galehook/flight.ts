/** Galehook's rules: hooklines, swinging, pulling bolts, taking lamps, and what hurts. No screen code. */
import { away, Beast, BREEDS, clamp, v, WALK, type Bolt, type V } from './beasts.ts';
import { HUNTS, wave, type Hunt } from './hunts.ts';

/** Values worth tuning. Distances are in metres, times in seconds. */
export const CFG = {
  gravity: 23, hearts: 4,
  reach: 88, close: 46,   // the longest line you can throw, and how near you must be to catch a bolt
  tug: 9,              // the jerk forward when a line bites
  reel: 8, short: 10, // how fast a line winds in, and how short it gets
  drive: 10.5,         // push along the way you face while on a line
  spin: 11, orbit: 13, // push along your path while on a bolt, and how long that line stays
  lean: 13,            // push to the side you point at
  drag: .0105,         // air. This sets the top speed
  most: 62,            // nothing goes faster than this
  updraught: 29,       // the clouds throw you back up at this speed
  roof: 74,            // above this the air grows thin and you sink back down
  edge: 172,           // past here the wind turns you round
  fling: 1.07, lift: 7,   // what letting go at the right moment is worth
  load: .16, loadFast: 62,   // how fast the ring closes: a steady part, and one that needs speed
  early: .9,           // let go before this and the bolt stays in. A little short of gold still counts
  gold: 1.05,          // seconds the ring stays gold before the beast bucks you off
  dive: 80, taken: 6, // pull towards an uncovered lamp, and how near counts as reaching it
  beam: 2.1, safe: 1.8,  // how wide the hot light is, and how long you cannot be hurt again
  bell: 72,            // how far the bell carries
  flare: 4.4, flareLife: 8,
  kites: 14, mend: 26, // kites aloft, and seconds between ones that mend you
  breeze: .085,        // Wind gained by each new line. Full Wind makes everything faster
};
export type Post = { x: number; z: number; r: number; h: number; look: number };
export type Kite = V & { mend: boolean; gone: number; sway: number };
export type Flare = V & { t: number; id: number };
export type Anchor = { kind: 'post'; post: Post; y: number } | { kind: 'kite'; kite: Kite } | { kind: 'bolt'; beast: Beast; bolt: Bolt } | { kind: 'lamp'; beast: Beast };
export type Line = { id: string; to: Anchor; len: number; age: number; load: number; /** Seconds the ring has been gold. */ gold: number };
export type Happening = { type: 'hook' | 'miss' | 'let' | 'fling' | 'gold' | 'pull' | 'loose' | 'buck' | 'hurt' | 'cloud' | 'kite' | 'mend' | 'aim' | 'burn' | 'draw' | 'toll' | 'held' | 'step' | 'flare' | 'pop' | 'shut' | 'open' | 'stage' | 'bare' | 'free' | 'near' | 'wave' | 'won' | 'down'; x: number; y: number; z: number; size: number; beast?: number };

/** Rock stacks, all clear of the ring the beasts walk. The same every time, so places can be learnt. */
export function stacks(): Post[] {
  const out: Post[] = []; let seed = 71; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const put = (from: number, to: number, n: number, low: number, high: number, gap: number) => { for (let i = 0, tries = 0; i < n && tries < 900; tries++) { const a = r() * Math.PI * 2, d = from + r() * (to - from), x = Math.cos(a) * d, z = Math.sin(a) * d; if (out.some((p) => Math.hypot(p.x - x, p.z - z) < gap)) continue; out.push({ x, z, r: 3.2 + r() * 3.4, h: low + r() * (high - low), look: r() }); i++; } };
  out.push({ x: 0, z: 30, r: 5, h: 46, look: .4 });   // where you start
  put(6, 42, 8, 48, 84, 19); put(100, 128, 15, 58, 104, 21); put(134, 166, 11, 70, 122, 27); return out;
}
/** Smallest first: how good a target is for a line. */
type Pick = { to: Anchor; score: number };

export class Flight {
  posts = stacks(); kites: Kite[] = []; beasts: Beast[] = []; flares: Flare[] = []; lines = new Map<string, Line>();
  p = v(); vel = v(); yaw = 0; steer = 0; hearts = CFG.hearts; hunt: Hunt | null = null; wave = 0; lamps = 0; time = 0; wind = 0; rest = 0; begun = false; over = false; won = false; bolts = 0; best = 0;
  /** Longer warnings and a longer gold ring, because hands on a camera arrive a little late. */
  gentle = 1;
  private told: Happening[] = []; private calm = 0; private nextId = 1; private mending = 8; private idle = 0; private closeTo = new Set<Beast>();
  constructor() { this.play(0); }

  /** Starts a hunt, or an all-night watch for null. */
  play(n: number | null) {
    this.hunt = n === null ? null : HUNTS[n]; const post = this.posts[0]; this.p = v(post.x, post.h + 1.2, post.z); this.vel = v(); this.yaw = 0; this.lines.clear(); this.beasts = []; this.flares = []; this.told = []; this.closeTo.clear();
    Object.assign(this, { hearts: CFG.hearts, wave: 0, lamps: 0, time: 0, wind: 0, rest: 0, begun: false, over: false, won: false, bolts: 0, calm: 0, mending: 8, idle: 0, steer: 0 });
    this.kites = Array.from({ length: CFG.kites }, (_, i) => { const a = (i + .3) / CFG.kites * Math.PI * 2, r = i % 2 ? 58 : 84; return { x: Math.cos(a) * r, y: 44 + (i * 37 % 26), z: Math.sin(a) * r, mend: false, gone: 0, sway: i }; });
    if (this.hunt) this.bring(this.hunt.who); else this.nextWave();
  }
  private bring(who: Beast['breed'][]) { const start = Math.PI * .5 + .35; who.forEach((b, i) => this.beasts.push(new Beast(this.nextId++, b, (start + i / who.length * Math.PI * 2) * WALK.lane, i % 2 ? -1 : 1, this.gentle))); this.face(); }
  private face() { const b = this.quarry; if (b) this.yaw = Math.atan2(b.p.x - this.p.x, b.p.z - this.p.z); }
  private nextWave() { this.wave++; this.beasts = this.beasts.filter((b) => b.up || b.sunk < 1); this.bring(wave(this.wave)); this.tell('wave', this.p, this.wave); }
  take() { const t = this.told; this.told = []; return t; }
  private tell(type: Happening['type'], at: V, size = 1, beast?: Beast) { this.told.push({ type, x: at.x, y: at.y, z: at.z, size, beast: beast?.id }); }
  get speed() { return Math.hypot(this.vel.x, this.vel.y, this.vel.z); }
  get left() { return this.beasts.reduce((n, b) => n + (b.up ? b.left : 0), 0); }
  /** The beast the view keeps an eye on: the one you are hooked to, or else the nearest still up. */
  get quarry(): Beast | null { for (const l of this.lines.values()) if (l.to.kind === 'bolt' || l.to.kind === 'lamp') return l.to.beast; let best: Beast | null = null, d = Infinity; for (const b of this.beasts) if (b.up) { const e = away(b.heart, this.p) - (b.state === 'bare' ? 40 : 0); if (e < d) { d = e; best = b; } } return best; }

  // Lines

  spot(a: Anchor): V {
    if (a.kind === 'bolt') return a.bolt.at; if (a.kind === 'lamp') return a.beast.lamp; if (a.kind === 'kite') return a.kite;
    const { post } = a, dx = this.p.x - post.x, dz = this.p.z - post.z, d = Math.hypot(dx, dz) || 1; return v(post.x + dx / d * post.r, a.y, post.z + dz / d * post.r);
  }
  /** What a line thrown along this direction would catch. `eye` is where the view is from. */
  seek(eye: V, dir: V): Anchor | null {
    const { p } = this; let best: Pick | null = null;
    const offer = (to: Anchor, at: V, cone: number, extra: number) => { const d = away(at, eye) || 1, far = away(at, p); if (far > (to.kind === 'bolt' ? CFG.close : CFG.reach)) return; const cos = ((at.x - eye.x) * dir.x + (at.y - eye.y) * dir.y + (at.z - eye.z) * dir.z) / d, off = Math.acos(clamp(cos, -1, 1)); if (off > cone) return; const score = off / cone + extra + far / CFG.reach * .25; if (!best || score < best.score) best = { to, score }; };
    for (const b of this.beasts) { if (b.state === 'bare') offer({ kind: 'lamp', beast: b }, b.lamp, .34, -.8); else if (b.up) for (const o of b.bolts) if (!o.out && o.open) offer({ kind: 'bolt', beast: b, bolt: o }, o.at, .17, -.55); }
    for (const k of this.kites) if (!k.gone) offer({ kind: 'kite', kite: k }, k, .1, k.mend ? -.3 : -.05);
    for (const post of this.posts) {
      // Nearest the ray comes to the middle of the stack, then the height it passes at.
      const flat = dir.x * dir.x + dir.z * dir.z || 1e-6, s = ((post.x - eye.x) * dir.x + (post.z - eye.z) * dir.z) / flat; if (s < 2) continue;
      const y = clamp(eye.y + dir.y * s, 4, post.h - 1), hold = clamp(Math.max(y, p.y + 11), 4, post.h - 1); offer({ kind: 'post', post, y: hold }, v(post.x, y, post.z), .5, .2 + (post.h < p.y + 4 ? .35 : 0) + (Math.hypot(post.x - p.x, post.z - p.z) < post.r + 4 ? .5 : 0));
    }
    return (best as Pick | null)?.to ?? null;
  }
  hook(id: string, eye: V, dir: V): boolean {
    if (this.over || this.won) return false; const to = this.seek(eye, dir); if (!to) { this.tell('miss', v(eye.x + dir.x * 40, eye.y + dir.y * 40, eye.z + dir.z * 40)); return false; }
    this.lines.delete(id); const at = this.spot(to), d = away(at, this.p) || 1; if (!this.begun) { this.begun = true; this.calm = 0; }
    this.lines.set(id, { id, to, len: d, age: 0, load: to.kind === 'bolt' ? to.bolt.loose : 0, gold: 0 });
    this.vel.x += (at.x - this.p.x) / d * CFG.tug; this.vel.y += (at.y - this.p.y) / d * CFG.tug + 3; this.vel.z += (at.z - this.p.z) / d * CFG.tug;
    if (this.idle < 1.6) this.wind = Math.min(1, this.wind + CFG.breeze); this.idle = 0; this.tell('hook', at, d / CFG.reach); return true;
  }
  letGo(id: string) {
    const l = this.lines.get(id); if (!l) return; this.lines.delete(id); this.idle = 0; const at = this.spot(l.to);
    if (l.to.kind === 'bolt') {
      if (l.load < CFG.early) { l.to.bolt.loose = Math.max(l.to.bolt.loose, l.load * .6); this.tell('loose', at, l.load); return; }
      const { beast, bolt } = l.to; this.bolts++; this.wind = Math.min(1, this.wind + .22); const stage = beast.stage, last = beast.unbolt(bolt); this.tell('pull', at, 1, beast); this.cut(bolt);
      // The bolt lets go all at once, and so do you.
      const n = this.speed || 1; this.vel.x *= 1 + 8 / n; this.vel.z *= 1 + 8 / n; this.vel.y = clamp(this.vel.y, 0, 12) + 16; this.rest = Math.max(this.rest, .9);
      if (last) this.tell('bare', beast.lamp, 1, beast); else if (beast.stage > stage) this.tell('stage', beast.p, 1, beast); return;
    }
    if (l.to.kind === 'kite') { this.vel.y = Math.max(this.vel.y, 0) + 13; this.kiteDone(l.to.kite); return; }
    if (l.to.kind === 'post' && this.vel.y > 2 && l.age > .35) { this.vel.x *= CFG.fling; this.vel.z *= CFG.fling; this.vel.y += CFG.lift; this.tell('fling', this.p, Math.min(1, this.speed / 45)); } else this.tell('let', this.p);
  }
  private kiteDone(k: Kite) { if (k.gone) return; if (k.mend && this.hearts < CFG.hearts) { this.hearts++; this.tell('mend', k); } else this.tell('kite', k); k.mend = false; k.gone = 9; }
  private cut(bolt: Bolt) { for (const [id, l] of this.lines) if (l.to.kind === 'bolt' && l.to.bolt === bolt) this.lines.delete(id); }

  // Time

  step(dt: number) { const n = Math.max(1, Math.ceil(dt * 120)); for (let i = 0; i < n; i++) this.tick(dt / n); }
  private tick(dt: number) {
    const { p, vel } = this; if (!this.begun) return;
    if (!this.over && !this.won) this.time += dt; this.rest = Math.max(0, this.rest - dt); this.idle += dt; if (this.idle > 2.5 && !this.lines.size) this.wind = Math.max(0, this.wind - dt * .12);
    for (const b of this.beasts) for (const o of b.bolts) o.jam = false; for (const l of this.lines.values()) if (l.to.kind === 'bolt') l.to.bolt.jam = true;   // a line you hang from holds the shutter open
    for (const b of this.beasts) b.step(dt, p, vel, (type, at, size) => { if (this.over || this.won) { if (type !== 'step') return; } if (type === 'flare') { if (this.flares.length < 7) this.flares.push({ ...at, y: at.y - 3, t: 0, id: this.nextId++ }); } if (type === 'toll') this.toll(at); this.tell(type, at, size, b); }, this.beasts.some((o) => o !== b && (o.state === 'aim' || o.state === 'burn' || o.state === 'toll')));
    if (!this.hunt) this.beasts = this.beasts.filter((b) => b.up || b.t < 14);
    this.fly(dt); this.hold(dt); this.bump(dt); this.turn(dt); this.harm(dt); this.aloft(dt);
    if (this.over || this.won) return;
    if (!this.beasts.some((b) => b.up)) { if (this.hunt) { this.won = true; this.lines.clear(); this.tell('won', p); } else if ((this.calm += dt) > 3.5) { this.calm = 0; this.nextWave(); } }
  }
  private fly(dt: number) {
    const { p, vel } = this, eager = 1 + this.wind * .55, on = this.lines.size > 0; let ax = 0, ay = -CFG.gravity, az = 0;
    const k = this.speed * CFG.drag / (1 + this.wind * .5); ax -= vel.x * k; ay -= vel.y * k; az -= vel.z * k;
    ax -= Math.cos(this.yaw) * this.steer * CFG.lean; az += Math.sin(this.yaw) * this.steer * CFG.lean;
    const latched = [...this.lines.values()].some((l) => l.to.kind === 'bolt');
    if (on && latched) { const n = Math.hypot(vel.x, vel.z) || 1; ax += vel.x / n * CFG.spin * eager; az += vel.z / n * CFG.spin * eager; }
    else if (on) { ax += Math.sin(this.yaw) * CFG.drive * eager; az += Math.cos(this.yaw) * CFG.drive * eager; }
    const r = Math.hypot(p.x, p.z); if (r > CFG.edge) { const s = (r - CFG.edge) * 2.4 + 12; ax -= p.x / r * s; az -= p.z / r * s; } if (p.y > CFG.roof) ay -= (p.y - CFG.roof) * .9 + Math.max(0, vel.y) * .8;
    vel.x += ax * dt; vel.y += ay * dt; vel.z += az * dt; const fast = this.speed; if (fast > CFG.most) { const s = CFG.most / fast; vel.x *= s; vel.y *= s; vel.z *= s; }
    p.x += vel.x * dt; p.y += vel.y * dt; p.z += vel.z * dt;
  }
  private hold(dt: number) {
    const { p, vel } = this;
    for (const l of [...this.lines.values()]) {
      l.age += dt; const at = this.spot(l.to), dx = at.x - p.x, dy = at.y - p.y, dz = at.z - p.z, d = Math.hypot(dx, dy, dz) || 1, ux = dx / d, uy = dy / d, uz = dz / d;
      if (l.to.kind === 'lamp') {
        const a = CFG.dive * dt; vel.x += ux * a; vel.y += (uy + .22) * a; vel.z += uz * a; const off = 1 - Math.exp(-dt * 5), along = Math.max(0, vel.x * ux + vel.y * uy + vel.z * uz); vel.x += (ux * along - vel.x) * off; vel.y += (uy * along - vel.y) * off; vel.z += (uz * along - vel.z) * off;
        if (d < CFG.taken) this.free(l.to.beast, ux, uz); continue;
      }
      if (l.to.kind === 'bolt' && (l.to.bolt.out || !l.to.bolt.open)) { this.lines.delete(l.id); this.tell('loose', at, l.load); continue; }
      const short = l.to.kind === 'bolt' ? CFG.orbit : l.to.kind === 'kite' ? 5 : CFG.short, reel = l.to.kind === 'bolt' ? 30 : l.to.kind === 'kite' ? 40 : CFG.reel * (1 + this.wind * .5);
      l.len = Math.max(short, Math.min(l.len, d + .5) - reel * dt);
      if (d > l.len) {
        // The line is tight: slide along it, never stretch it. Hauling in adds the speed it takes.
        const over = Math.min(d - l.len, 60 * dt); p.x += ux * over; p.y += uy * over; p.z += uz * over; const going = vel.x * ux + vel.y * uy + vel.z * uz, want = l.len > short + .1 ? reel * .8 : 0; if (going < want) { const f = Math.min(want - going, 260 * dt + Math.max(0, -going)); vel.x += ux * f; vel.y += uy * f; vel.z += uz * f; }
      }
      if (l.to.kind === 'kite' && d < 9) { this.lines.delete(l.id); vel.y = Math.max(vel.y, 4) + 12; this.kiteDone(l.to.kite); continue; }
      if (l.to.kind === 'bolt' && d < CFG.orbit + 8) {
        const was = l.load; l.load = Math.min(1, l.load + dt * (CFG.load + this.speed / CFG.loadFast * (1 + this.wind * .5)) * (l.to.beast.breed === 'string' ? .8 : 1));
        if (l.load >= 1) { if (was < 1) this.tell('gold', at, 1, l.to.beast); l.gold += dt; if (l.gold > CFG.gold * this.gentle) { this.lines.delete(l.id); l.to.bolt.loose = .5; l.to.beast.flinch = .8; vel.x -= ux * 24; vel.y += 14; vel.z -= uz * 24; this.tell('buck', at, 1, l.to.beast); this.hurt(at); } }
      }
    }
  }
  private free(b: Beast, ux: number, uz: number) {
    for (const [id, l] of this.lines) if (l.to.kind === 'lamp' && l.to.beast === b) this.lines.delete(id);
    const at = { ...b.lamp }; b.sleep(); this.lamps++; this.best = Math.max(this.best, this.hunt ? 0 : this.lamps); this.vel = v(ux * 20, 32, uz * 20); this.rest = 2.5; this.wind = 1; this.flares = []; this.tell('free', at, b.spec.wide / 6, b); if (!this.hunt && this.hearts < CFG.hearts) { this.hearts++; this.tell('mend', at); }
  }
  /** Rock and brick push you aside but never hurt. */
  private bump(dt: number) {
    const { p, vel } = this, push = (x: number, z: number, r: number, low: number, high: number) => {
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || .01; if (d > r + 1 || p.y > high + 1 || p.y < low) return;
      if (p.y > high - 1.5 && vel.y <= 0) { p.y = high + 1; vel.y = 0; const f = Math.exp(-dt * 3); vel.x *= f; vel.z *= f; return; }
      const nx = dx / d, nz = dz / d, into = vel.x * nx + vel.z * nz; p.x = x + nx * (r + 1); p.z = z + nz * (r + 1); if (into < 0) { vel.x -= nx * into * 1.15; vel.z -= nz * into * 1.15; }
    };
    for (const s of this.posts) push(s.x, s.z, s.r, -5, s.h);
    for (const b of this.beasts) if (b.breed !== 'string' && b.state !== 'bare') push(b.p.x, b.p.z, b.spec.wide * .85, b.p.y - 2, b.p.y + b.spec.tower);
    if (p.y < 1.5) { p.y = 1.5; const hard = -vel.y; vel.y = CFG.updraught; vel.x *= .82; vel.z *= .82; this.wind *= .5; this.tell('cloud', p, clamp(hard / 40, .3, 1.4)); }
  }
  /** Turns the view towards the quarry, or the way you are going when it is close. */
  private turn(dt: number) {
    const { p, vel } = this, b = this.quarry, n = Math.hypot(vel.x, vel.z); let x = 0, z = 0;
    // On a bolt, look at the bolt: its ring says when to let go.
    const held = [...this.lines.values()].find((l) => l.to.kind === 'bolt' || l.to.kind === 'lamp');
    if (held) { const at = this.spot(held.to), dx = at.x - p.x, dz = at.z - p.z, d = Math.hypot(dx, dz) || 1, k = Math.min(3, d / 3); x += dx / d * k; z += dz / d * k; }
    else if (b) { const at = b.heart, dx = at.x - p.x, dz = at.z - p.z, d = Math.hypot(dx, dz) || 1, k = clamp((d - 6) / 16, .6, 1) * (b.state === 'bare' ? 1.6 : 1); x += dx / d * k; z += dz / d * k; }
    if (n > 3) { const k = Math.min(.55, n / 40); x += vel.x / n * k; z += vel.z / n * k; }
    x -= Math.cos(this.yaw) * this.steer * .35; z += Math.sin(this.yaw) * this.steer * .35;
    if (Math.hypot(x, z) < .15) return; let gap = Math.atan2(x, z) - this.yaw; gap = Math.atan2(Math.sin(gap), Math.cos(gap)); const most = held ? 4 : 3.2; this.yaw += clamp(gap * (held ? 5 : 3.6), -most, most) * dt;
  }

  // Trouble

  private hurt(from: V) { if (this.rest > 0 || this.over || this.won) return; this.hearts--; this.rest = CFG.safe; this.wind = 0; this.tell('hurt', from); if (this.hearts <= 0) { this.over = true; this.lines.clear(); this.tell('down', this.p); } }
  private toll(at: V) {
    if (away(at, this.p) > CFG.bell) return; if (this.lines.size) { this.tell('held', this.p); return; }
    const dx = this.p.x - at.x, dz = this.p.z - at.z, d = Math.hypot(dx, dz) || 1; this.vel.x += dx / d * 38; this.vel.z += dz / d * 38; this.vel.y += 8; this.hurt(at);
  }
  private harm(dt: number) {
    const { p } = this, riding = [...this.lines.values()].some((l) => l.to.kind === 'kite');   // a kite whisks you clear of the light
    for (const b of this.beasts) {
      if (!riding && b.offBeam(p) < CFG.beam) { if (!this.rest) this.vel.y -= 6; this.hurt(b.lamp); }
      if (!b.up || b.state === 'bare') continue; const d = Math.hypot(p.x - b.p.x, p.z - b.p.z), close = d < b.spec.wide + 9 && this.speed > 24 && !this.lines.size; if (close && !this.closeTo.has(b)) { this.closeTo.add(b); this.wind = Math.min(1, this.wind + .12); this.tell('near', p); } else if (d > b.spec.wide + 25) this.closeTo.delete(b);
    }
    for (let i = this.flares.length - 1; i >= 0; i--) { const f = this.flares[i], d = away(f, p) || 1; f.t += dt; const chase = f.t > 1 ? 4.5 * dt / d : 0; f.x += (p.x - f.x) * chase; f.y += (p.y - f.y) * chase; f.z += (p.z - f.z) * chase; const hit = d < CFG.flare && f.t > .8; if (!hit && f.t < CFG.flareLife) continue; this.flares.splice(i, 1); this.tell('pop', f, hit ? 1.4 : .5); if (hit) { this.vel.y += 9; this.hurt(f); } }
  }
  private aloft(dt: number) {
    for (const k of this.kites) { if (k.gone) k.gone = Math.max(0, k.gone - dt); k.y += Math.sin(this.time * .6 + k.sway) * .35 * dt; }
    if (this.hearts < CFG.hearts && !this.kites.some((k) => k.mend) && (this.mending -= dt) < 0) { this.mending = CFG.mend; const free = this.kites.filter((k) => !k.gone); if (free.length) free.reduce((a, b) => (away(a, this.p) < away(b, this.p) ? a : b)).mend = true; }
  }
}
export { BREEDS };
