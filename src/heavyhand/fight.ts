/** Attack on Titan combat rules: district objects, approaching Titans, throws, nape strikes and waves. No screen code. */

import { LEVELS, type Level } from './levels.ts';

/** Values worth tuning. Distances are in roughly human metres; as the 15-metre Attack Titan your eyes are twelve metres up. */
export const CFG = {
  eye: { x: 0, y: 12, z: 0 }, gravity: 30, hearts: 5,
  shore: -47,            // where the cobbled district street meets the Trost/Shiganshina canal
  canalEnd: -69,         // far bank of the district canal, leading back to the breached 50-metre Wall gate
  front: -17,            // how close a Titan comes before it swings at you
  spawn: -128,           // the breached outer gate of Wall Maria / Wall Rose
  slow: 36, fast: 88,    // speed of the gentlest and the hardest throw
  assist: .15,           // radians a throw may be off and still track a Titan
  stock: 17,             // district objects kept within reach
  windup: 1.25, rest: 1.7,
};
export type P3 = { x: number; y: number; z: number };
export type Kind = 'boulder' | 'bale' | 'tree' | 'cart' | 'boat' | 'house' | 'barrel' | 'bell' | 'abnormal' | 'rock' | 'limb';
/** Size, damage, and durability. An `abnormal` is a 4-metre Abnormal Titan that bounds in and can be grabbed and hurled. */
export const KINDS: Record<Kind, { r: number; hurt: number; blast?: number; stun?: number; tough?: boolean }> = {
  boulder: { r: 1.35, hurt: 2, tough: true }, bale: { r: 1.15, hurt: 1 }, tree: { r: 1.7, hurt: 1, stun: 1 }, cart: { r: 1.3, hurt: 1 }, boat: { r: 2, hurt: 2 },
  house: { r: 2.2, hurt: 3 }, barrel: { r: 1.05, hurt: 1, blast: 12 }, bell: { r: 1.2, hurt: 1, stun: 2.4, tough: true }, abnormal: { r: 1.5, hurt: 2 }, rock: { r: 1.4, hurt: 2 },
  limb: { r: 1.5, hurt: 3, tough: true },
};
export type Thing = P3 & {
  id: number; kind: Kind; vx: number; vy: number; vz: number; turn: number; tumble: number; spin: number; colour: number; age: number;
  /** `foe` is a crushed boulder pitched by the Beast Titan or Colossal Titan. `walk` is an Abnormal Titan bounding in. */
  state: 'rest' | 'held' | 'fly' | 'foe' | 'walk'; by: string; hit: number[]; bounced: number;
};
export type Breed = 'pure' | 'beast' | 'aberrant' | 'armored' | 'colossal';
export const BREEDS: Record<Breed, { h: number; hp: number; pace: number; worth: number }> = {
  pure: { h: 14.5, hp: 4, pace: 6.4, worth: 1 },
  beast: { h: 16.5, hp: 4, pace: 6.6, worth: 2 },
  aberrant: { h: 23, hp: 16, pace: 4.5, worth: 5 },
  armored: { h: 15.5, hp: 5, pace: 5.4, worth: 3 },
  colossal: { h: 34, hp: 33, pace: 4.6, worth: 12 },
};
/** Blows the Armored Titan's hardened plates or Colossal Titan's steam guard absorb on body hits before shattering. */
export const PLATE = 3, BOSS_PLATE = 4;
export type Giant = {
  plate: number; /** The Colossal Titan fights across three stages, counting down. */ part?: number;
  id: number; breed: Breed; x: number; z: number; to: number; h: number; hp: number; stride: number; push: number; left: boolean; right: boolean; colour: number; age: number; flash: number;
  state: 'walk' | 'reel' | 'trip' | 'windup' | 'swing' | 'rest' | 'sling' | 'fall'; t: number;
};
export type Happening = P3 & {
  type: 'grab' | 'catch' | 'throw' | 'break' | 'land' | 'hit' | 'arm' | 'fell' | 'blast' | 'punch' | 'struck' | 'block' | 'step' | 'splash' | 'sling' | 'growl' | 'wave' | 'down' | 'crack' | 'roar' | 'bolt' | 'won';
  kind?: Kind; size: number; zone?: Zone; giant?: number;
};
export type Zone = 'nape' | 'body' | 'legs';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Ground height along the district: flat cobbled street, shallow fordable district canal, then level outer avenue to the 50m Wall gate. */
export const floor = (z: number) => (z > CFG.shore || z < CFG.canalEnd ? 0 : -1.65 * Math.sin(((CFG.shore - z) / (CFG.shore - CFG.canalEnd)) * Math.PI));
export const SEA = -.72;

export class Fight {
  things: Thing[] = []; giants: Giant[] = []; hearts = CFG.hearts; felled = 0; best = 0; wave = 0; over = false;
  /** Nobody breaches the gate until you first grab something, so there is time to practise. */
  begun = false;
  /** How much of the usual width there is to play in: 1 on a wide screen, less on an upright phone. */
  spread = 1;
  /** The battle being played, or null for endless defence. */
  level: Level | null = null; won = false; plates = 0; clock = 0;
  private events: Happening[] = []; private ids = 1; private queue: { breed: Breed | 'abnormal'; wait: number }[] = []; private calm = 1.5; private restock = 0; private punched = 0;
  private targets = new Map<string, P3>(); private random: () => number;
  constructor(random: () => number = Math.random) { this.random = random; this.reset(); }

  play(level: number | null) { this.level = level === null ? null : LEVELS[level]; this.reset(); }
  /** How far along the goal is, from what is needed: waves cleared, armour plates shattered, or seconds held. */
  get progress(): { done: number; of: number } {
    const { level } = this, { goal } = level ?? {}; if (!level || !goal) return { done: 0, of: 0 };
    return goal.kind === 'plates' ? { done: Math.min(goal.n, this.plates), of: goal.n } : goal.kind === 'hold' ? { done: Math.min(goal.n, this.clock), of: goal.n } : { done: Math.min(this.wave, level.waves.length), of: level.waves.length };
  }
  private quiet() { return !this.queue.length && !this.giants.some((g) => g.state !== 'fall') && !this.things.some((t) => t.kind === 'abnormal' && t.state === 'walk'); }
  private judge(dt: number) {
    const { level } = this; if (!level) return; if (level.goal.kind === 'hold') this.clock += dt;
    const { done, of } = this.progress; if (done < of || ((level.goal.kind === 'fell' || level.goal.kind === 'boss') && !this.quiet())) return;
    // Remaining Titans dissolve in steam and nothing in the air can hurt you any more.
    this.won = true; this.queue = []; for (const g of this.giants) if (g.state !== 'fall') { g.state = 'fall'; g.t = 0; }
    this.things = this.things.filter((t) => t.state !== 'foe' && !(t.kind === 'abnormal' && t.state === 'walk')); this.tell('won', { x: 0, y: 0, z: -40 });
  }
  reset() {
    this.won = false; this.plates = this.clock = 0;
    this.things = []; this.giants = []; this.queue = []; this.targets.clear(); this.events = []; this.hearts = CFG.hearts; this.felled = this.wave = 0; this.over = this.begun = false; this.calm = 1.5;
    for (const [kind, x, z] of [['house', -17, -31], ['house', -9, -36], ['house', 10, -35], ['house', 18, -30], ['house', 3, -39], ['boat', -22, -43], ['boat', 24, -42], ['bell', 0, -27], ['barrel', 7, -24], ['barrel', -8, -22],
      ['cart', 12, -21], ['bale', -13, -18], ['bale', -4, -16], ['tree', 17, -17], ['tree', -20, -20], ['boulder', 4, -14.5], ['boulder', -8.5, -13.5], ['boulder', 10.5, -14]] as [Kind, number, number][]) this.put(kind, x * this.spread, z);
  }
  /** Draws everything in towards the middle when the view is narrow. `half` is how far you see to one side, per unit of distance. */
  fit(half: number) {
    const spread = clamp(half / .95, .4, 1), k = spread / this.spread; this.spread = spread; if (Math.abs(k - 1) < .01) return;
    for (const t of this.things) if (t.state === 'rest' || t.state === 'walk') t.x *= k; for (const g of this.giants) { g.x *= k; g.to *= k; }
  }
  take() { const e = this.events; this.events = []; return e; }
  private tell(type: Happening['type'], at: P3, size = 1, more: Partial<Happening> = {}) { this.events.push({ type, x: at.x, y: at.y, z: at.z, size, ...more }); }
  private put(kind: Kind, x: number, z: number, y = KINDS[kind].r * .8): Thing {
    const t: Thing = { id: this.ids++, kind, x, y, z, vx: 0, vy: 0, vz: 0, turn: this.random() * 6.3, tumble: 0, spin: 0, colour: Math.floor(this.random() * 5), age: 0, state: 'rest', by: '', hit: [], bounced: 0 };
    if (kind === 'house' || kind === 'boat') t.turn = (this.random() - .5) * 1.2;
    this.things.push(t); return t;
  }
  held(by: string) { return this.things.find((t) => t.by === by); }

  // What your Attack Titan hands can do. Directions are unit vectors from the eye.
  private off(dir: P3, at: P3) {
    const x = at.x - CFG.eye.x, y = at.y - CFG.eye.y, z = at.z - CFG.eye.z, d = Math.hypot(x, y, z) || 1;
    return { d, angle: Math.acos(clamp((x * dir.x + y * dir.y + z * dir.z) / d, -1, 1)) };
  }
  /** The thing a hand would close on. Incoming Beast Titan boulders come first, and are generous to catch. */
  pick(dir: P3): Thing | null {
    let best: Thing | null = null, least = 0;
    for (const t of this.things) {
      if (t.state === 'held' || t.state === 'fly') continue;
      const { d, angle } = this.off(dir, t), foe = t.state === 'foe'; if (d > (foe ? 75 : t.state === 'walk' ? 46 : 60)) continue;
      const score = angle - KINDS[t.kind].r * 1.1 / d - (foe ? .12 : t.state === 'walk' ? .05 : .035);
      if (score < least) { least = score; best = t; }
    }
    return best;
  }
  grab(by: string, dir: P3): Thing | null {
    if (this.over || this.held(by)) return null;
    const t = this.pick(dir); if (!t) return null;
    this.tell(t.state === 'foe' ? 'catch' : 'grab', t, KINDS[t.kind].r, { kind: t.kind });
    t.state = 'held'; t.by = by; t.vx = t.vy = t.vz = 0; t.hit = []; t.bounced = 0; this.begun = true; return t;
  }
  move(by: string, to: P3) { this.targets.set(by, to); }
  /** Opens a hand without throwing. */
  letGo(by: string) { const t = this.held(by); if (t) { t.state = 'fly'; t.by = ''; t.vx = t.vy = t.vz = 0; t.spin = 0; } this.targets.delete(by); }
  /** Throws towards whichever Titan lies nearest to any of these directions, or along the first if there is none. */
  throwIt(by: string, dirs: P3[], power: number): boolean {
    const t = this.held(by); this.targets.delete(by); if (!t || !dirs.length) return false;
    let aim: P3 | null = null, least = CFG.assist, drift = 0; const { eye } = CFG;
    for (const dir of dirs) {
      for (const g of this.giants) {
        if (g.state === 'fall') continue;
        const base = floor(g.z), away = Math.hypot(g.x - eye.x, g.z - eye.z), flat = Math.hypot(dir.x, dir.z) || .01, high = clamp(eye.y + dir.y / flat * away, base + g.h * .2, base + g.h * .92), at = { x: g.x, y: high, z: g.z };
        const { d, angle } = this.off(dir, at), miss = angle - g.h * .16 / d;
        if (miss < least) { least = miss; aim = at; drift = g.state === 'walk' ? BREEDS[g.breed].pace : 0; }
      }
      for (const o of this.things) if (o !== t && (o.state === 'walk' || o.state === 'foe')) { const { angle } = this.off(dir, o), miss = angle + .05; if (miss < least) { least = miss; aim = { ...o }; drift = o.state === 'walk' ? 8 : 0; } }
    }
    if (!aim) { const d = dirs[0], far = d.y < -.02 ? Math.min(110, -eye.y / d.y) : 110; aim = { x: eye.x + d.x * far, y: Math.max(0, eye.y + d.y * far), z: eye.z + d.z * far }; }
    const speed = CFG.slow + (CFG.fast - CFG.slow) * clamp(power, 0, 1), gap = Math.hypot(aim.x - t.x, aim.y - t.y, aim.z - t.z), time = Math.max(.08, gap / speed);
    t.vx = (aim.x - t.x) / time; t.vy = (aim.y - t.y) / time + CFG.gravity * time / 2; t.vz = (aim.z + drift * time - t.z) / time;
    t.state = 'fly'; t.by = ''; t.age = 0; t.hit = []; t.bounced = 0; t.spin = 3 + power * 9; this.tell('throw', t, power, { kind: t.kind }); return true;
  }
  /** Hardened Attack Titan punch against a Titan that has closed in. */
  punch(dir: P3): boolean {
    if (this.over || this.punched > 0) return false;
    let near: Giant | null = null, least = .1;
    for (const g of this.giants) { if (g.state === 'fall' || g.z < CFG.front - 13) continue; const { d, angle } = this.off(dir, { x: g.x, y: floor(g.z) + g.h * .62, z: g.z }), miss = angle - g.h * .3 / d; if (miss < least) { least = miss; near = g; } }
    if (!near) return false;
    this.punched = .42; const at = { x: near.x, y: Math.min(CFG.eye.y, floor(near.z) + near.h * .66), z: near.z + near.h * .2 };
    this.tell('punch', at, 1, { giant: near.id }); this.wound(near, 1, at, 'body', 0); near.push = Math.min(near.push, near.breed === 'aberrant' || near.breed === 'colossal' ? -12 : -27); return true;
  }

  step(dt: number) { for (let left = Math.min(dt, .25); left > 1e-6; left -= 1 / 60) this.tick(Math.min(left, 1 / 60)); }
  private tick(dt: number) {
    this.punched -= dt;
    if (!this.over && this.begun && !this.won) { this.waves(dt); this.judge(dt); }
    for (const g of this.giants) this.walk(g, dt);
    this.giants = this.giants.filter((g) => !(g.state === 'fall' && g.t > 3.2));
    for (const t of [...this.things]) this.carry(t, dt);
    this.things = this.things.filter((t) => t.y > -30);
    this.restock -= dt;
    if (this.restock < 0 && this.things.filter((t) => t.state === 'rest').length < CFG.stock) { this.restock = .8; this.grow(); }
  }
  /** Fresh district rubble and supplies appear within reach where there is room. */
  private grow(kind?: Kind) {
    const r = this.random, k = kind ?? (['boulder', 'boulder', 'boulder', 'tree', 'bale', 'cart', 'barrel', 'boat', 'bell'] as Kind[])[Math.floor(r() * 9)];
    for (let i = 0; i < 12; i++) {
      const z = k === 'house' ? -29 - r() * 10 : k === 'boat' ? -40 - r() * 3 : -13.5 - r() * 20, x = (r() - .5) * 2 * Math.min(24, 4 - z * .62) * this.spread;
      if (this.things.every((t) => t.state !== 'rest' || Math.hypot(t.x - x, t.z - z) > KINDS[t.kind].r + KINDS[k].r + .5)) { const t = this.put(k, x, z, -KINDS[k].r); t.age = 0; return; }
    }
  }
  private waves(dt: number) {
    if (this.quiet()) {
      const { level } = this, last = level && (level.goal.kind === 'fell' || level.goal.kind === 'boss') && this.wave >= level.waves.length; if (last) return;
      if ((this.calm -= dt) > 0) return;
      const n = ++this.wave, add = (breed: Breed | 'abnormal', count: number, wait: number) => { for (let i = 0; i < count; i++) this.queue.push({ breed, wait }); }; this.calm = 3.5;
      if (n > 1) { this.hearts = Math.min(CFG.hearts, this.hearts + 1); this.grow('house'); this.grow('house'); }
      if (level) { for (const [breed, count] of level.waves[(n - 1) % level.waves.length]) add(breed, count, breed === 'abnormal' ? 1.4 : level.goal.kind === 'hold' ? 2.6 : 3.6); if (level.goal.kind === 'hold') this.calm = 1.5; }
      else {
        if (n % 4 === 0) add('aberrant', Math.floor(n / 8) + 1, 2);
        add('pure', 1 + Math.ceil(n * .7), Math.max(1.8, 5 - n * .35)); if (n > 1) add('abnormal', 1 + Math.floor(n * .8), Math.max(.7, 2.2 - n * .15)); if (n > 2) add('beast', Math.ceil((n - 2) * .6), Math.max(2, 4.5 - n * .3)); if (n > 2) add('armored', Math.ceil((n - 2) * .4), Math.max(2.4, 5 - n * .3));
      }
      const [first, ...others] = this.queue; others.sort(() => this.random() - .5); this.queue = [{ ...first, wait: .4 }, ...others]; this.tell('wave', { x: 0, y: 0, z: CFG.spawn }, n); return;
    }
    const next = this.queue[0]; if (!next || (next.wait -= dt) > 0 || this.giants.length > 7) return;
    this.queue.shift(); const x = next.breed === 'colossal' ? 0 : (this.random() - .5) * (next.breed === 'pure' || next.breed === 'abnormal' ? 32 : 56) * this.spread;
    if (next.breed === 'abnormal') { const p = this.put('abnormal', x * .9, CFG.shore - 34); p.state = 'walk'; p.y = floor(p.z) + 1.5; return; }
    const { h, hp } = BREEDS[next.breed];
    // Heads for an open lane along the avenue so Titans do not walk inside one another.
    const lanes = [-15, 0, 15, -7.5, 7.5].map((l) => l * this.spread), used = (lane: number) => this.giants.reduce((s, g) => s + Math.max(0, 9 - Math.abs(g.to - lane)), 0) + this.random();
    const g: Giant = {
      plate: next.breed === 'armored' ? PLATE : next.breed === 'colossal' ? BOSS_PLATE : 0, part: 3, id: this.ids++, breed: next.breed, x, z: CFG.spawn,
      to: next.breed === 'aberrant' || next.breed === 'colossal' ? 0 : lanes.reduce((a, b) => (used(b) < used(a) ? b : a)),
      h: h * (next.breed === 'colossal' ? 1 : .93 + this.random() * .14), hp, stride: this.random() * 6, push: 0, left: true, right: true, colour: Math.floor(this.random() * 4), age: 0, flash: 0, state: 'walk', t: 0,
    };
    this.giants.push(g);
    if (next.breed === 'armored' || next.breed === 'beast' || next.breed === 'colossal') this.tell('bolt', { x: g.x, y: floor(g.z), z: g.z }, next.breed === 'colossal' ? 2 : 1, { giant: g.id });
  }

  private walk(g: Giant, dt: number) {
    g.t += dt; g.age += dt; g.flash = Math.max(0, g.flash - dt * 4); g.z += g.push * dt; g.push *= Math.exp(-dt * 4);
    const go = (state: Giant['state']) => { g.state = state; g.t = 0; if (state === 'windup') this.tell('growl', { x: g.x, y: g.h, z: g.z }, g.h / 14); }, stop = CFG.front - (g.h - 14) * .45, { pace } = BREEDS[g.breed];
    if (this.over && g.state !== 'fall') { if (g.state !== 'walk') go('walk'); return; }
    if (g.state === 'walk') {
      const before = Math.floor(g.stride / Math.PI), quick = pace * (g.z < CFG.shore ? 1.55 : 1); g.stride += dt * quick / g.h * 5.2; g.z += quick * dt; g.x += clamp(g.to - g.x, -1, 1) * dt * quick * .42;
      if (Math.floor(g.stride / Math.PI) !== before) {
        const wet = g.z < CFG.shore - 2 && g.z > CFG.canalEnd + 2 && (!this.level || this.level.place !== 'plains');
        this.tell(wet ? 'splash' : 'step', { x: g.x, y: wet ? SEA : floor(g.z), z: g.z + 1 }, g.h / 14);
      }
      if (g.breed === 'beast' && g.z > -62 && (g.left || g.right)) go('sling'); else if (g.breed === 'colossal' && g.part! > 1 && g.z > -56 && (g.left || g.right)) go('sling'); else if (g.z > stop) go('windup');
    } else if (g.state === 'reel' ? g.t > .75 : g.state === 'trip' ? g.t > 2.1 : g.state === 'rest' ? g.t > CFG.rest : false) go(g.z > stop - 1 ? 'windup' : 'walk');
    else if (g.state === 'windup' && g.t > CFG.windup) { go('swing'); this.strike(g); }
    else if (g.state === 'swing' && g.t > .5) go('rest');
    else if (g.state === 'sling') {
      if (g.breed === 'colossal' && ((!g.left && !g.right) || g.part === 1)) go('walk');   // closes in through the steam
      else if (!g.left && !g.right) { go('walk'); g.z = Math.max(g.z, -61.9); g.breed = 'pure'; }
      else if (g.t > 3.6) { g.t = 0; }
      else if (g.t > 1.9 && g.t - dt <= 1.9) {
        const side = g.right ? 1 : -1, t = this.put('rock', g.x + side * g.h * .3, g.z + 2, floor(g.z) + g.h * 1.02), time = 2.1, { eye } = CFG;
        t.state = 'foe'; t.spin = 4; t.vx = (eye.x + (this.random() - .5) * 5 - t.x) / time; t.vy = (eye.y - 1.5 - t.y) / time + CFG.gravity * time / 2; t.vz = (eye.z - t.z) / time; this.tell('sling', t);
      }
    }
  }
  /** A blow lands on you, unless something held in your Attack Titan grip blocks it. */
  private strike(from: P3 | Giant) {
    if (this.won) return;
    const shield = this.things.find((t) => t.state === 'held');
    if (shield) { this.tell('block', shield, 1); this.smash(shield); if ('hp' in from) { from.state = 'reel'; from.t = 0; from.push = -22; } return; }
    this.hearts--; this.tell('struck', { x: from.x, y: 11, z: -6 }, 1);
    if (this.hearts <= 0 && !this.over) { this.hearts = 0; this.over = true; for (const t of this.things) if (t.state === 'held') this.letGo(t.by); this.tell('down', { x: 0, y: 0, z: 0 }); }
  }
  private wound(g: Giant, hurt: number, at: P3, zone: Zone, stun: number) {
    if (g.state === 'fall') return;
    if (zone === 'body' && g.plate > 0) {
      g.plate = Math.max(0, g.plate - hurt); g.flash = 1; g.push = Math.min(g.push, -hurt * 3); this.tell('crack', at, g.plate ? 1 : 2, { giant: g.id });
      if (!g.plate) { this.plates++; g.state = 'reel'; g.t = -.6; } return;
    }
    g.hp -= hurt; g.flash = 1; this.tell('hit', at, hurt, { zone, giant: g.id });
    if (g.hp <= 0) { g.state = 'fall'; g.t = 0; g.push = -9; this.felled += BREEDS[g.breed].worth; this.best = Math.max(this.best, this.felled); this.tell('fell', { x: g.x, y: floor(g.z) + g.h * .5, z: g.z }, g.h / 14, { giant: g.id }); return; }
    if (g.breed === 'colossal' && g.part! > Math.ceil(g.hp / BREEDS.colossal.hp * 3)) {
      // Each third lost, the Colossal Titan unleashes a scalding steam blast and calls reinforcements through the breach.
      g.part = Math.ceil(g.hp / BREEDS.colossal.hp * 3); g.plate = BOSS_PLATE; g.state = 'reel'; g.t = -1.2; g.push = -16;
      this.queue.push({ breed: 'abnormal', wait: 1 }, { breed: 'abnormal', wait: .8 }, { breed: g.part > 1 ? 'pure' : 'beast', wait: 2 });
      this.tell('roar', { x: g.x, y: floor(g.z) + g.h * .8, z: g.z }, 2, { giant: g.id }); return;
    }
    // The largest Titans shrug off light blows.
    if ((g.breed === 'aberrant' || g.breed === 'colossal') && hurt < 3 && !stun) return;
    g.state = zone === 'legs' ? 'trip' : 'reel'; g.t = -stun; g.push = Math.min(g.push, -hurt * 5);
  }
  /** A severed Titan arm tumbles into reach, venting steam so it can be thrown back. */
  private tear(g: Giant, side: number) {
    const t = this.put('limb', g.x + side * g.h * .27, g.z + 1, floor(g.z) + g.h * .6), time = 1.7, x = clamp(t.x, -16 * this.spread, 16 * this.spread), z = -30;
    t.state = 'fly'; t.spin = 5; t.colour = g.breed === 'aberrant' ? 4 : g.breed === 'colossal' ? 5 : g.breed === 'beast' ? 6 : g.breed === 'armored' ? 7 : g.colour; t.hit = this.giants.map((o) => o.id); t.vx = (x - t.x) / time; t.vz = (z - t.z) / time; t.vy = (1 - t.y) / time + CFG.gravity * time / 2;
  }
  private smash(t: Thing, counts = true) {
    if (!this.things.includes(t)) return;
    const { r, blast } = KINDS[t.kind]; this.things = this.things.filter((o) => o !== t); this.tell('break', t, r, { kind: t.kind });
    if (t.kind === 'abnormal' && counts) { this.felled++; this.best = Math.max(this.best, this.felled); }
    if (!blast) return;
    this.tell('blast', t, blast);
    for (const g of this.giants) { const y = clamp(t.y, floor(g.z), floor(g.z) + g.h); if (Math.hypot(g.x - t.x, y - t.y, g.z - t.z) < blast + g.h * .15) this.wound(g, 2, { x: g.x, y, z: g.z + 1 }, 'body', .4); }
    for (const o of [...this.things]) if (o !== t && o.state !== 'held' && Math.hypot(o.x - t.x, o.y - t.y, o.z - t.z) < blast * .6 && (o.kind === 'abnormal' || o.kind === 'barrel')) this.smash(o);
  }

  private carry(t: Thing, dt: number) {
    if (!this.things.includes(t)) return;   // broken earlier in this same moment
    const { r, hurt, stun = 0, tough } = KINDS[t.kind], { gravity, eye } = CFG; t.age += dt;
    if (t.state === 'rest') { if (t.y < r * .8) t.y = Math.min(r * .8, t.y + dt * 3.4); return; }
    if (t.state === 'held') { const to = this.targets.get(t.by); if (to) { const k = 1 - Math.exp(-dt * 17); t.x += (to.x - t.x) * k; t.y += (to.y - t.y) * k; t.z += (to.z - t.z) * k; } t.tumble *= Math.exp(-dt * 6); return; }
    if (t.state === 'walk') {
      t.z += 9 * dt; t.x += clamp(t.x * .25 - t.x, -1, 1) * dt * 3; t.y = floor(t.z) + r + Math.abs(Math.sin(t.age * 7)) * .9;
      if (!this.over && t.z > -7) { this.strike(t); this.smash(t, false); }   // getting through does not count as a kill
      return;
    }
    t.vy -= gravity * dt; t.x += t.vx * dt; t.y += t.vy * dt; t.z += t.vz * dt; t.tumble += t.spin * dt;
    if (t.state === 'foe') { if (t.z > eye.z - 5) { this.things = this.things.filter((o) => o !== t); this.tell('break', t, r, { kind: t.kind }); if (!this.over) this.strike(t); } return; }

    for (const g of this.giants) {
      if (g.state === 'fall' || t.hit.includes(g.id)) continue;
      const base = floor(g.z), side = t.x - g.x, ahead = t.z - g.z;
      // Big things touch early, so what counts is where the middle of them would arrive.
      const until = t.vz < -4 && ahead > 0 ? Math.min(.2, ahead / -t.vz) : 0, f = (t.y + t.vy * until - base) / g.h; if (f < -.05 || f > 1.05 + r / g.h) continue;
      const zone: Zone = f > .78 ? 'nape' : f > .4 ? 'body' : 'legs', wide = g.h * (zone === 'nape' ? .13 : zone === 'body' ? .27 : .17); if (Math.abs(side) > wide + r || Math.abs(ahead) > g.h * .16 + r) continue;
      t.hit.push(g.id); const force = Math.hypot(t.vx, t.vy, t.vz); if (force < 9) continue;
      if (zone === 'body' && Math.abs(side) > g.h * .17 && hurt > 1) { const arm = side < 0 ? 'left' : 'right'; if (g[arm]) { g[arm] = false; this.tell('arm', { x: g.x + Math.sign(side) * g.h * .25, y: base + g.h * .6, z: g.z }, g.h / 14, { giant: g.id }); this.tear(g, Math.sign(side)); } }
      this.wound(g, hurt * (zone === 'nape' ? 2 : 1), { x: t.x, y: t.y, z: t.z }, zone, stun);
      if (!tough || t.bounced) { this.smash(t); return; }
      t.bounced++; t.vx = t.vx * -.15 + (this.random() - .5) * 14; t.vz *= -.22; t.vy = 7;
    }
    for (const o of [...this.things]) if (o !== t && (o.state === 'walk' || o.state === 'foe') && Math.hypot(o.x - t.x, o.y - t.y, o.z - t.z) < r + KINDS[o.kind].r + .8) { this.smash(o); if (!tough) { this.smash(t); return; } }
    const base = floor(t.z);
    if (t.z < CFG.shore - 2 && t.z > CFG.canalEnd + 2 && t.y < SEA && (!this.level || this.level.place !== 'plains')) { this.things = this.things.filter((o) => o !== t); this.tell('splash', { x: t.x, y: SEA, z: t.z }, r); if (t.kind === 'barrel') this.tell('blast', t, 4); if (t.kind === 'abnormal') { this.felled++; this.best = Math.max(this.best, this.felled); } return; }
    if (t.y > base + r * .8 || t.vy > 0) return;
    const force = Math.hypot(t.vx, t.vy, t.vz); t.y = base + r * .8;
    if (force > 24 && (!tough || t.bounced > 1)) { this.smash(t); return; }
    if (force > 9) { this.tell('land', t, r, { kind: t.kind }); t.bounced++; t.vy = -t.vy * .32; t.vx *= .6; t.vz *= .6; t.spin *= .7; return; }
    if (t.kind === 'abnormal') { t.state = 'walk'; t.tumble = 0; return; }
    t.state = 'rest'; t.vx = t.vy = t.vz = t.spin = 0; t.tumble = 0; if (Math.abs(t.x) > 30 || t.z < CFG.shore) this.things = this.things.filter((o) => o !== t);
  }
}
