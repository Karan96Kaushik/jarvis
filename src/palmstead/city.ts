/** What stands where, and nothing else: no screen, no storage, no imports, so `npm run check` can run it on its own. */
export const N = 26;
export const TALLEST = 24;   // floors in a tower
export const TOWN_TOP = 12;  // floors a sweep of town can grow to
export type Use = 'road' | 'town' | 'tower' | 'tree';
export type Ground = 'land' | 'water' | 'none';
/** `look` is a random number that settles a building's colours and shape, and travels with it. */
export type Cell = { use: Use | null; level: number; look: number };

export const at = (x: number, z: number) => (x < 0 || z < 0 || x >= N || z >= N ? -1 : z * N + x);
export const xz = (i: number): [number, number] => [i % N, Math.floor(i / N)];
export const sides = (i: number) => {
  const [x, z] = xz(i);
  return [at(x + 1, z), at(x - 1, z), at(x, z + 1), at(x, z - 1)].filter((n) => n >= 0);
};
/** A steady pseudo-random number, 0..1, for a plot. */
export const chance = (i: number, salt = 0) => { const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); };
export const isBuilding = (use: Use | null) => use === 'town' || use === 'tower';

/** An uneven island with a river through it. The same every time, so saved cities always fit. */
export const GROUND: Ground[] = Array.from({ length: N * N }, (_, i) => {
  const [x, z] = xz(i), dx = x - (N - 1) / 2, dz = z - (N - 1) / 2, a = Math.atan2(dz, dx);
  if (Math.hypot(dx, dz) > 11.9 + Math.sin(a * 3 + 1) * .7 + Math.sin(a * 5) * .5) return 'none';
  const river = N / 2 + 1.5 + Math.sin(z * .32) * 3.4;
  return Math.abs(x - river) < 1.15 ? 'water' : 'land';
});

const EMPTY: Cell = { use: null, level: 0, look: 0 };
type Change = [index: number, before: Cell];
/** `wreck` marks things that were broken. Everything broken in one chain of events comes back together. */
type Stroke = { changes: Change[]; wreck?: number };

export class City {
  cells: Cell[] = GROUND.map(() => EMPTY);
  /** Goes up with every change, so the picture knows when to redraw. */
  version = 0;
  private stroke: Change[] | null = null;
  private past: Stroke[] = [];

  /** Everything between begin() and commit() is undone in one go. */
  begin() { this.commit(); this.stroke = []; }
  commit() { if (this.stroke?.length) this.remember({ changes: this.stroke }); this.stroke = null; }
  revert() { if (this.stroke) this.restore(this.stroke); this.stroke = null; }
  private remember(s: Stroke) { this.past.push(s); if (this.past.length > 60) this.past.shift(); }
  /** Undoes the last thing. `mended` lists what was broken and is now whole again, so it can be shown flying back. */
  undo(): { mended: number[] } | null {
    this.commit();
    const s = this.past.pop();
    if (!s) return null;
    this.restore(s.changes);
    return { mended: s.wreck === undefined ? [] : [...new Set(s.changes.map(([i]) => i))].filter((i) => this.cells[i].use) };
  }
  private restore(changes: Change[]) {
    for (const [i, before] of [...changes].reverse()) this.cells[i] = before;
    this.version++;
  }

  /** Roads cross water as bridges; nothing replaces a building except another building. */
  allows(i: number, use: Use) {
    if (i < 0 || GROUND[i] === 'none') return false;
    const now = this.cells[i].use, built = isBuilding(now);
    if (use === 'road') return !built;
    if (GROUND[i] === 'water' || now === 'road') return false;
    return use === 'tree' ? !built : true;
  }
  put(i: number, use: Use | null, level = 1, look = Math.random()): boolean {
    if (use ? !this.allows(i, use) : i < 0 || !this.cells[i]?.use) return false;
    const old = this.cells[i], tall = isBuilding(use) ? Math.min(Math.max(Math.round(level), 1), TALLEST) : use ? 1 : 0;
    if (old.use === use && old.level === tall) return false;
    this.stroke?.push([i, old]);
    this.cells[i] = use ? { use, level: tall, look: old.use === use ? old.look : look } : EMPTY;
    this.version++;
    return true;
  }
  /** Something was knocked down. Calls with the same `wreck` number are put back together. */
  crumble(i: number, wreck: number): Cell | null {
    const old = this.cells[i];
    if (!old?.use) return null;
    const last = this.past.at(-1);
    if (last?.wreck === wreck) last.changes.push([i, old]); else this.remember({ changes: [[i, old]], wreck });
    this.cells[i] = EMPTY;
    this.version++;
    return old;
  }

  /** Fills whatever is empty: winding streets, towers towards the middle, green edges. Returns how many plots it used. */
  fill(random: () => number = Math.random): number {
    const ax = Math.floor(random() * 4), az = Math.floor(random() * 4), bend = random() * 6;
    const cx = (N - 1) / 2 + (random() - .5) * 7, cz = (N - 1) / 2 + (random() - .5) * 7;
    const wave = (v: number, k: number) => Math.round(Math.sin(v * .26 + bend + k) * 1.4);
    let used = 0;
    const lay = (i: number) => { if (i >= 0 && !this.cells[i].use && this.put(i, 'road')) used++; };
    for (let k = ax; k < N + 2; k += 5) for (let z = 0; z < N; z++) {
      lay(at(k + wave(z, 0), z));
      // Fill the side-step where a street bends, so it stays joined up.
      const a = k + wave(z, 0), b = k + wave(z + 1, 0);
      for (let x = Math.min(a, b); x <= Math.max(a, b); x++) lay(at(x, z));
    }
    for (let k = az; k < N; k += 6) for (let x = 0; x < N; x++) lay(at(x, k));
    for (let i = 0; i < N * N; i++) {
      if (GROUND[i] !== 'land' || this.cells[i].use) continue;
      const [x, z] = xz(i), near = Math.max(0, 1 - Math.hypot(x - cx, z - cz) / 12), r = random();
      if (r < .3 - near * .2) used += +this.put(i, 'tree', 1, random());
      else if (r < .36) continue;
      else if (near > .45 && random() < near * .62) used += +this.put(i, 'tower', 5 + near * near * 13 * (.4 + random() * .6), random());
      else used += +this.put(i, 'town', 2.6 + random() * 2.2 + near * 2.4 * random(), random());
    }
    return used;
  }

  save(): string {
    return JSON.stringify({ v: 2, cells: this.cells.flatMap((c, i) => (c.use ? [[i, c.use, c.level, Math.min(.999, +c.look.toFixed(3))]] : [])) });
  }
  /** Ignores anything that does not make sense, so a damaged save cannot break the toy. Returns whether there was a save. */
  load(text: string | null): boolean {
    try {
      const d = JSON.parse(text ?? 'null');
      if (d?.v !== 2 || !Array.isArray(d.cells)) return false;
      this.cells = GROUND.map(() => EMPTY); this.past = []; this.stroke = null; this.version++;
      const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0);
      for (const entry of d.cells) {
        if (!Array.isArray(entry)) continue;
        const [i, use, level, look] = entry;
        if (Number.isInteger(i) && this.cells[i] && ['road', 'town', 'tower', 'tree'].includes(use)) this.put(i, use, num(level), num(look) % 1);
      }
      return true;
    } catch { return false; }
  }
}
