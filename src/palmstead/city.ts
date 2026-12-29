/** Palmstead's rules only: no screen, no storage, no imports, so `npm run check` can run them on their own. */
export const N = 26;
export type Use = 'road' | 'home' | 'shop' | 'park';
export type Ground = 'land' | 'water' | 'none';
export type Cell = { use: Use | null; level: number };
export type Stats = {
  people: number; room: number; jobs: number; homes: number; shops: number; trees: number; cutOff: number;
  tier: number; advice: string;
};

/** Growing the city lets buildings go taller. */
export const TIERS = [
  { at: 0, name: 'Camp', cap: 3 }, { at: 60, name: 'Hamlet', cap: 5 }, { at: 200, name: 'Village', cap: 8 },
  { at: 600, name: 'Town', cap: 12 }, { at: 1500, name: 'City', cap: 16 },
];
const PER_FLOOR = { home: 4, shop: 3 };
const WORKERS = .5;      // share of people who want a job
const NEAR = 2;          // plots within which trees or water please a home

export const at = (x: number, z: number) => (x < 0 || z < 0 || x >= N || z >= N ? -1 : z * N + x);
export const xz = (i: number): [number, number] => [i % N, Math.floor(i / N)];
export const sides = (i: number) => {
  const [x, z] = xz(i);
  return [at(x + 1, z), at(x - 1, z), at(x, z + 1), at(x, z - 1)].filter((n) => n >= 0);
};
/** A steady pseudo-random number, 0..1, for a plot. */
export const chance = (i: number, salt = 0) => { const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); };

/** An uneven island with a river through it. The same every time, so saved cities always fit. */
export const GROUND: Ground[] = Array.from({ length: N * N }, (_, i) => {
  const [x, z] = xz(i), dx = x - (N - 1) / 2, dz = z - (N - 1) / 2, a = Math.atan2(dz, dx);
  if (Math.hypot(dx, dz) > 11.9 + Math.sin(a * 3 + 1) * .7 + Math.sin(a * 5) * .5) return 'none';
  const river = N / 2 + 1.5 + Math.sin(z * .32) * 3.4;
  return Math.abs(x - river) < 1.15 ? 'water' : 'land';
});

type Change = [index: number, before: Cell];

export class City {
  cells: Cell[] = GROUND.map(() => ({ use: null, level: 0 }));
  people = 0;
  peak = 0;
  /** Goes up with every change, so the picture knows when to redraw. */
  version = 0;
  private stroke: Change[] | null = null;
  private past: Change[][] = [];
  private cache: { version: number; stats: Omit<Stats, 'people' | 'tier' | 'advice'>; target: number; green: number } | null = null;

  get tier() { return TIERS.findLastIndex((t) => this.peak >= t.at); }
  get cap() { return TIERS[this.tier].cap; }

  /** Everything between begin() and commit() is undone in one go. */
  begin() { this.commit(); this.stroke = []; }
  commit() { if (this.stroke?.length) this.past = [...this.past.slice(-59), this.stroke]; this.stroke = null; }
  revert() { if (this.stroke) this.restore(this.stroke); this.stroke = null; }
  undo() { this.commit(); const s = this.past.pop(); if (s) this.restore(s); return !!s; }
  private restore(changes: Change[]) {
    for (const [i, before] of [...changes].reverse()) this.cells[i] = before;
    this.version++;
  }

  /** Whether something could go here. Roads cross water as bridges; nothing replaces a building except another building. */
  allows(i: number, use: Use) {
    if (i < 0 || GROUND[i] === 'none') return false;
    const now = this.cells[i].use, built = now === 'home' || now === 'shop';
    if (use === 'road') return !built;
    if (GROUND[i] === 'water' || now === 'road') return false;
    return use === 'park' ? !built : true;
  }
  put(i: number, use: Use | null, level = 0): boolean {
    if (use ? !this.allows(i, use) : i < 0 || !this.cells[i].use) return false;
    const tall = use === 'home' || use === 'shop' ? Math.min(Math.max(Math.round(level), 1), Math.max(this.cap, this.cells[i].level)) : 0;
    const old = this.cells[i];
    if (old.use === use && old.level === tall) return false;
    this.stroke?.push([i, old]);
    this.cells[i] = { use, level: tall };
    this.version++;
    return true;
  }
  clear() {
    this.cells = GROUND.map(() => ({ use: null, level: 0 }));
    this.past = []; this.stroke = null; this.people = this.peak = 0; this.version++;
  }

  joined(i: number) { return sides(i).some((n) => this.cells[n].use === 'road'); }

  private tally() {
    if (this.cache?.version === this.version) return this.cache;
    const s = { room: 0, jobs: 0, homes: 0, shops: 0, trees: 0, cutOff: 0 };
    const live: [number, number][] = [];
    this.cells.forEach((c, i) => {
      if (c.use === 'park') s.trees++;
      if (c.use !== 'home' && c.use !== 'shop') return;
      s[c.use === 'home' ? 'homes' : 'shops']++;
      if (!this.joined(i)) { s.cutOff++; return; }
      if (c.use === 'shop') s.jobs += c.level * PER_FLOOR.shop;
      else { s.room += c.level * PER_FLOOR.home; live.push([i, c.level * PER_FLOOR.home]); }
    });
    const work = s.room ? Math.min(1, s.jobs / (s.room * WORKERS)) : 0;
    let target = 0, green = 0;
    for (const [i, room] of live) {
      const [x, z] = xz(i);
      let near = 0;
      for (let dz = -NEAR; dz <= NEAR; dz++) for (let dx = -NEAR; dx <= NEAR; dx++) {
        const n = at(x + dx, z + dz);
        if (n >= 0) near += this.cells[n].use === 'park' ? 1 : GROUND[n] === 'water' ? .3 : 0;
      }
      const pleasant = Math.min(1, near / 3);
      green += pleasant * room;
      target += room * (.35 + .4 * work + .25 * pleasant);
    }
    return this.cache = { version: this.version, stats: s, target, green: s.room ? green / s.room : 0 };
  }

  /** People come and go gradually. */
  step(dt: number) {
    const { target } = this.tally(), gap = target - this.people;
    this.people = Math.abs(gap) < .05 ? target : this.people + gap * (1 - Math.exp(-dt * .35));
    this.peak = Math.max(this.peak, this.people);
  }

  stats(): Stats {
    const { stats: s, green } = this.tally(), tier = this.tier, next = TIERS[tier + 1];
    const roads = this.cells.some((c) => c.use === 'road');
    const advice = !roads ? 'Draw a road to begin.'
      : s.cutOff ? (s.cutOff === 1 ? 'A building has no road beside it, so it stands empty.' : `${s.cutOff} buildings have no road beside them, so they stand empty.`)
      : !s.homes ? 'Raise some homes beside the road.'
      : s.jobs < s.room * WORKERS * .8 ? 'People are looking for work. Raise some shops.'
      : green < .6 ? 'Homes fill faster with trees nearby.'
      : next ? `Reach ${next.at} people to build up to ${next.cap} floors.` : 'The city is thriving. Build on.';
    return { ...s, people: Math.round(this.people), tier, advice };
  }

  save(): string {
    const cells = this.cells.flatMap((c, i) => (c.use ? [[i, c.use, c.level]] : []));
    return JSON.stringify({ v: 1, people: this.people, peak: this.peak, cells });
  }
  /** Ignores anything that does not make sense, so a damaged save cannot break the game. */
  load(text: string | null) {
    try {
      const d = JSON.parse(text ?? 'null');
      if (d?.v !== 1 || !Array.isArray(d.cells)) return;
      const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0);
      this.clear();
      this.peak = num(d.peak);
      for (const [i, use, level] of d.cells)
        if (Number.isInteger(i) && this.cells[i] && ['road', 'home', 'shop', 'park'].includes(use)) this.put(i, use, num(level));
      this.people = num(d.people);
    } catch { /* start fresh */ }
  }
}
