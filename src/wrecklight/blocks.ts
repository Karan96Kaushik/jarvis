/**
 * Wrecklight's map: a city without edges, worked out block by block from one seed. No screen code, so `npm run check` can run it on its own.
 * Streets run north to south (along z) and east to west (along x), at uneven distances. A block always comes back the same, so it can be
 * forgotten when it is far away and made again later. Some stretches of street are closed to traffic, which leaves T-junctions and corners.
 */

/** Values worth tuning, in metres. */
export const MAP = {
  half: 7,                      // from the middle of the road to the kerb
  front: 12,                    // where the buildings start
  pitch: 104, vary: 9,          // how far apart streets are on average, and how far each may be from its place
  lamps: 24,                    // least distance between street lamps
  deep: 14,                     // depth of every building
  shop: 28,                     // length of a shop
  lane: 1.9, parked: 5.7,       // from the middle of the road to moving and to parked cars
  closed: .45,                  // share of the stretches that may be closed which are
};
export type Kind = 'car' | 'bus' | 'person' | 'lamp' | 'tree' | 'post' | 'bin' | 'bench' | 'cone' | 'barrier' | 'table' | 'shelf' | 'stall' | 'glass';
/** Where a moving car is going: a line or a curve through three points, and the junction it leads to or leaves. */
export type Path = { x0: number; z0: number; x1: number; z1: number; x2: number; z2: number; long: number; at: number; turn: boolean; i: number; j: number; d: number };
/**
 * x, y, z is the middle; hx, hy, hz are half sizes, before it is turned by `face`. `turn` is how far it has tipped over, towards `way`.
 * `loose` counts up from the moment it is hit. For people, `nerve` is how close the car gets before they notice it, `flee` the time left running, and
 * `low` and `high` the ends of their walk. `home` is the block it belongs to and `n` its number there, so that what was broken stays broken.
 */
export type Thing = {
  kind: Kind; x: number; y: number; z: number; hx: number; hy: number; hz: number; colour: number;
  vx: number; vy: number; vz: number; face: number; way: number; loose: number; spin: number; turn: number; stride: number; nerve: number; flee: number; low: number; high: number;
  pace: number; wait: number; path: Path | null; home: Block | null; n: number; used?: boolean;
};
/** The buildings along the street: how long and tall each is in metres before it is fitted to its plot, which must match the models. `upper` is the height without the ground floor, for the ones that can stand over a shop; `grand` ones keep to their own blocks. */
export const HOUSES = [
  { name: 'villa', long: 12.2, tall: 14.8, upper: 9.7 }, { name: 'narrow', long: 7.9, tall: 14.8 }, { name: 'gabled', long: 16, tall: 16.6, upper: 13.1 }, { name: 'cottage', long: 11.2, tall: 14, upper: 10.3 }, { name: 'merchant', long: 10.8, tall: 14.9 },
  { name: 'flats', long: 16.3, tall: 23, grand: true }, { name: 'offices', long: 11.2, tall: 29.5, grand: true }, { name: 'tower', long: 12.4, tall: 40.8, grand: true },
] as const satisfies readonly { name: string; long: number; tall: number; upper?: number; grand?: boolean }[];
const OVER = HOUSES.flatMap((h, i) => ('upper' in h ? [{ style: i, upper: h.upper }] : []));
export type Place = 'house' | 'shop' | 'hall' | 'back';
/**
 * hx and hz are along x and z. `side` is the way the front faces: 0 for +z, then 1 for +x, 2 for -z, 3 for -x. `open` ones are drawn as a shell and can be driven through.
 * `style` is the place in HOUSES, and `word` the sign. `corner` ones show their end to a second street. A `back` is a tall block behind the others, and `yard` ones can be seen from behind.
 */
export type Building = { place: Place; x: number; z: number; hx: number; hz: number; h: number; side: number; style: number; colour: number; word: number; open: boolean; corner: boolean; yard: boolean; been?: boolean };
export type Patch = { x: number; z: number; hx: number; hz: number };
export type Sort = 'court' | 'solid' | 'park' | 'market';
/** `x0` to `z1` are the fronts of its buildings. `gone` holds the numbers of the things that were broken. */
export type Block = { i: number; j: number; key: string; sort: Sort; x0: number; x1: number; z0: number; z1: number; buildings: Building[]; parks: Patch[]; things: Thing[] };

export const SIGNS = ['MARKET', 'BAKERY', 'BOOKS', 'RECORDS', 'FLOWERS', 'GROCER', 'CAFÉ', 'TOYS'] as const;
const SEATED = new Set([1, 6]);   // signs with tables inside rather than shelves
/** Half sizes of everything that stands in the street. */
export const STUFF: Record<Exclude<Kind, 'glass'>, [number, number, number]> = {
  car: [1, .75, 2.1], bus: [1.25, 1.65, 5], person: [.3, .9, .3], lamp: [.16, 3.4, .16], tree: [.3, 2.6, .3], post: [.3, .8, .3], bin: [.32, .5, .32],
  bench: [.35, .45, .9], cone: [.22, .36, .22], barrier: [1.1, .5, .22], table: [.55, .5, .55], shelf: [.42, 1, 1.5], stall: [1.25, 1.25, .9],
};
export const thing = (kind: Kind, x: number, z: number, colour: number, more: Partial<Thing> = {}): Thing => {
  const [hx, hy, hz] = kind === 'glass' ? [1.36, 2.2, .07] : STUFF[kind];
  return { kind, x, y: hy, z, hx, hy, hz, colour, vx: 0, vy: 0, vz: 0, face: 0, way: 0, loose: 0, spin: 0, turn: 0, stride: colour * .7, nerve: 0, flee: 0, low: -Infinity, high: Infinity, pace: 0, wait: 0, path: null, home: null, n: -1, ...more };
};

/** One well-mixed number from 0 to 1 for a place on the map. */
function mix(seed: number, a: number, b: number, c: number) {
  let h = seed ^ Math.imul(a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1) ^ Math.imul(c, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** An endless run of numbers from 0 to 1. */
function dice(from: number) { let s = Math.floor(from * 4294967296) | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** The ways out of a junction: -z, +x, +z, -x. Turning right adds one. */
export const WAYS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const even = (n: number) => (n & 1) === 0;

export class Plan {
  readonly seed: number;
  constructor(seed: number) { this.seed = seed; }
  /** Where street number `i` that runs along z is, and street number `j` that runs along x. */
  x(i: number) { return i * MAP.pitch + (mix(this.seed, i, 0, 1) * 2 - 1) * MAP.vary; }
  z(j: number) { return j * MAP.pitch + (mix(this.seed, 0, j, 2) * 2 - 1) * MAP.vary; }
  /** The last street at or before a place. */
  left(x: number) { let i = Math.floor(x / MAP.pitch) + 1; while (this.x(i) > x) i--; return i; }
  above(z: number) { let j = Math.floor(z / MAP.pitch) + 1; while (this.z(j) > z) j--; return j; }
  /** Whether cars may use the stretch of street from junction (i, j) towards +z, or towards +x. No junction loses more than two of its four. */
  down(i: number, j: number) { return !(even(i) && even(j) && mix(this.seed, i, j, 3) < MAP.closed); }
  across(i: number, j: number) { return !(!even(i) && !even(j) && mix(this.seed, i, j, 4) < MAP.closed); }
  /** The same, for one of the four ways out of a junction. */
  open(i: number, j: number, d: number) { return d === 0 ? this.down(i, j - 1) : d === 1 ? this.across(i, j) : d === 2 ? this.down(i, j) : this.across(i - 1, j); }

  /** The block between streets i and i + 1, j and j + 1, with everything in it, and the closed stretches on its -x and -z sides. */
  block(i: number, j: number, gone?: Set<number>): Block {
    const r = dice(mix(this.seed, i, j, 5)), X = [this.x(i), this.x(i + 1)], Z = [this.z(j), this.z(j + 1)], pick = r();
    const b: Block = { i, j, key: `${i},${j}`, sort: pick < .5 ? 'court' : pick < .72 ? 'solid' : pick < .86 ? 'park' : 'market', x0: X[0] + MAP.front, x1: X[1] - MAP.front, z0: Z[0] + MAP.front, z1: Z[1] - MAP.front, buildings: [], parks: [], things: [] };
    let n = 0; const any = (k: number) => Math.floor(r() * k);
    // Everything is counted, whether or not it is still there, so that the numbers always match.
    const add = (kind: Kind, x: number, z: number, more: Partial<Thing> = {}) => { const t = thing(kind, x, z, any(24), { home: b, n: n++, ...more }); if (!gone?.has(t.n)) b.things.push(t); };
    /** Most people see the car coming, some later than others, and a third are looking at their phones. */
    const person = (x: number, z: number, more: Partial<Thing> = {}) => add('person', x, z, { face: r() * 6.3, nerve: r() < .35 ? 0 : 5 + r() * 9, stride: r() * 6, ...more });
    const walker = (x: number, z: number, alongX: boolean, low: number, high: number) => { const v = (r() < .5 ? -1 : 1) * (.9 + r() * .7); person(x, z, { ...(alongX ? { vx: v } : { vz: v }), low, high }); };
    /** A row of panes from one point to another, along x or along z. */
    const panes = (xa: number, za: number, xb: number, zb: number) => { const long = Math.hypot(xb - xa, zb - za), count = Math.round(long / 2.8), along = Math.abs(zb - za) > 1; for (let k = 0; k < count; k++) { const f = (k + .5) / count, half = long / count / 2 - .03; add('glass', xa + (xb - xa) * f, za + (zb - za) * f, along ? { hx: .07, hz: half } : { hx: half, hz: .07 }); } };
    const { x0, x1, z0, z1 } = b, wide = x1 - x0, tall = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    /** Places along one side of the block: `u` metres along its front, `v` metres in from it. */
    const side = (q: number) => {
      const N = [Math.round(Math.sin(q * Math.PI / 2)), Math.round(Math.cos(q * Math.PI / 2))], T = [N[1], -N[0]], S = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]][q];
      return { long: q % 2 ? tall : wide, along: q * Math.PI / 2 + Math.PI / 2, at: (u: number, v: number): [number, number] => [S[0] + T[0] * u - N[0] * v, S[1] + T[1] * u - N[1] * v] };
    };

    if (b.sort === 'court' || b.sort === 'solid') {
      const grand = b.sort === 'solid' && r() < .6, first = any(4), shops = b.sort === 'court' ? new Set([first, (first + 1 + any(3)) % 4, ...(r() < .4 ? [(first + 2) % 4] : [])]) : new Set<number>();
      // Each side starts at its own corner and stops where the next one starts.
      for (let q = 0; q < 4; q++) {
        const s = side(q), long = s.long - MAP.deep;
        const plot = (place: Place, u: number, l: number, h: number, style: number, more: Partial<Building> = {}) => { const [x, z] = s.at(u + l / 2, MAP.deep / 2); b.buildings.push({ place, x, z, hx: q % 2 ? MAP.deep / 2 : l / 2, hz: q % 2 ? l / 2 : MAP.deep / 2, h, side: q, style, colour: any(24), word: 0, open: false, corner: u < .1, yard: b.sort === 'court', ...more }); };
        const houses = (from: number, l: number) => { if (l < 1) return; const row = terrace(r, l, grand), k = l / row.reduce((sum, w) => sum + HOUSES[w].long, 0); let u = from; for (const w of row) { const own = HOUSES[w].long * k; plot('house', u, own, HOUSES[w].tall * Math.sqrt(k) * (.94 + r() * .14), w); u += own; } };
        if (!shops.has(q)) { houses(0, long); continue; }
        const rest = long - MAP.shop, before = rest < 24 || r() < .5 ? 0 : 10 + r() * (rest - 20), over = OVER[any(OVER.length)], word = 1 + any(SIGNS.length - 1), seated = SEATED.has(word), end = before + MAP.shop;
        houses(0, before); houses(end, rest - before); plot('shop', before, MAP.shop, 4.5 + over.upper * (.95 + r() * .12), over.style, { word, open: true });
        // Nothing but glass at the front, at the back and, on a corner, at the end.
        panes(...s.at(before, 0), ...s.at(end, 0)); panes(...s.at(before ? before : MAP.deep, MAP.deep), ...s.at(end, MAP.deep)); if (!before) panes(...s.at(0, 0), ...s.at(0, MAP.deep));
        for (let a = 0; a < 4; a++) for (let c = 0; c < 3; c++) if (r() < .8) add(seated ? 'table' : 'shelf', ...s.at(before + 5 + a * 6 + (r() - .5), 3 + c * 3.7), { face: s.along });
        for (let a = 0; a < 4; a++) person(...s.at(before + 2 + r() * 24, 1.5 + r() * 10.5));
        if (seated) for (let a = 0; a < 3; a++) add('table', ...s.at(before + 7 + a * 7, -1.6));
      }
      const gap = MAP.deep + 1.4, hx = wide / 2 - gap, hz = tall / 2 - gap;
      if (b.sort === 'court') {
        b.parks.push({ x: cx, z: cz, hx, hz });
        for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { add('tree', cx + a * (hx - 2 - r() * 2), cz + c * (hz - 2 - r() * 2)); if (r() < .6) add('bench', cx + a * 2.6, cz + c * hz * .45); }
        for (let a = 0; a < 5; a++) person(cx + (r() - .5) * hx * 1.7, cz + (r() - .5) * hz * 1.7);
      } else {
        // Nobody can get in here, so it holds tall blocks that show over the roofs.
        const flat = wide > tall, parts = r() < .7 ? 2 : 1; for (let k = 0; k < parts; k++) { const off = (k + .5) / parts * 2 - 1; b.buildings.push({ place: 'back', x: cx + (flat ? off * hx : 0), z: cz + (flat ? 0 : off * hz), hx: flat ? hx / parts : hx, hz: flat ? hz : hz / parts, h: (grand ? 30 : 17) + r() ** 1.6 * (grand ? 46 : 16), side: 0, style: any(4), colour: any(24), word: 0, open: false, corner: true, yard: false }); }
      }
    } else if (b.sort === 'park') {
      const hx = wide / 4 - 2, hz = tall / 4 - 2;
      for (const a of [-1, 1]) for (const c of [-1, 1]) {
        const px = cx + a * (hx + 2), pz = cz + c * (hz + 2); b.parks.push({ x: px, z: pz, hx, hz });
        for (let k = 0; k < 7; k++) { const e = k % 2 ? 1 : -1; add('tree', px + e * (hx * .45 + r() * hx * .45), pz + ((k + .5) / 7 * 2 - 1) * (hz - 2)); }
        add('bench', px + 2.4, pz + (r() - .5) * hz); for (let k = 0; k < 3; k++) person(px + (r() - .5) * hx * 1.8, pz + (r() - .5) * hz * 1.8);
      }
      for (let k = 0; k < 4; k++) walker(cx + (r() - .5) * 2.4, z0 + r() * tall, false, z0 + 1, z1 - 1);
    } else {
      const hz = 17; b.buildings.push({ place: 'hall', x: cx, z: cz, hx: 13, hz, h: 11, side: 0, style: 0, colour: 0, word: 0, open: true, corner: true, yard: false });
      panes(cx - 12.6, cz + hz - .2, cx + 12.6, cz + hz - .2); panes(cx - 12.6, cz - hz + .2, cx + 12.6, cz - hz + .2);
      for (let a = 0; a < 4; a++) for (const x of [-9.4, -5.6, -1.9, 1.9, 5.6, 9.4]) if (r() < .55) add('stall', cx + x + (r() - .5) * .6, cz + 11 - a * 7.2);
      for (let a = 0; a < 12; a++) person(cx + (r() - .5) * 22, cz + (r() - .5) * 28);
      for (const a of [-1, 1]) for (let z = z0 + 5; z < z1 - 3; z += 9) { add('tree', cx + a * (wide / 2 - 3), z); const p = r(); if (p < .5) add('table', cx + a * (17 + r() * 3), z + 4); else if (p < .7) add('bench', cx + a * 18, z + 4); }
      for (let a = 0; a < 8; a++) person(x0 + 2 + r() * (wide - 4), r() < .5 ? z0 + 2 + r() * 9 : z1 - 2 - r() * 9);
    }

    // Along the pavements, and the cars parked beside them.
    for (let q = 0; q < 4; q++) {
      const s = side(q), upright = q % 2 === 1, street = upright ? (q === 1 ? X[1] : X[0]) : q === 0 ? Z[1] : Z[0], from = upright ? Z[0] : X[0], full = (upright ? Z[1] : X[1]) - from, lamps = Math.floor(full / MAP.lamps), out = q < 2 ? -1 : 1;
      const cars = q === 1 ? this.down(i + 1, j) : q === 3 ? this.down(i, j) : q === 0 ? this.across(i, j + 1) : this.across(i, j);
      for (let k = 1; k < lamps; k++) { const a = from + k * full / lamps, c = street + out * 7.7; add('lamp', upright ? c : a, upright ? a : c, { face: s.along }); }
      const trees = r() < .6, corner = MAP.front - 8.4;
      for (let u = 5; u < s.long - 4; u += 9) {
        const p = r(), [x, z] = s.at(u + r() * 3, -corner + (trees && p < .45 ? 0 : r() * .4)), t = ((upright ? z : x) - from) / (full / lamps); if (Math.abs(t - Math.round(t)) * full / lamps < 1.7) continue;
        if (trees && p < .45) add('tree', x, z); else if (p < .58) add('bin', x, z); else if (p < .66) add('post', x, z); else if (p < .8) add('bench', x, z, { face: s.along });
      }
      for (let k = 0; k < 3; k++) { const [x, z] = s.at(r() * s.long, -.7 - r() * 2.1); walker(x, z, !upright, upright ? z0 - 1 : x0 - 1, upright ? z1 + 1 : x1 + 1); }
      if (!cars) continue;
      const row = -(MAP.front - MAP.parked);
      if (r() < .13) { const u = 16 + r() * (s.long - 38); for (const d of [0, 12]) add('barrier', ...s.at(u + d, row - .5), { face: s.along }); for (let k = 0; k < 5; k++) add('cone', ...s.at(u - 1 + k * 3.3, row - 1.2)); }
      else for (let u = 9 + r() * 14; u < s.long - 9; u += 8 + r() * 30) add('car', ...s.at(u, row), { face: s.along + (r() < .8 ? Math.PI : 0) });
    }
    // People on the zebra crossings, and the closed stretches, which are for walking and sitting.
    for (const upright of [true, false]) {
      const cars = upright ? this.down(i, j) : this.across(i, j), mid = upright ? X[0] : Z[0], from = upright ? Z[0] : X[0], to = upright ? Z[1] : X[1], put = (a: number, c: number): [number, number] => (upright ? [mid + c, a] : [a, mid + c]);
      if (cars) { for (const a of [from + 9.8, to - 9.8]) if (r() < .6) walker(...put(a + (r() - .5) * 2, (r() - .5) * 16), upright, mid - 9.5, mid + 9.5); continue; }
      for (let a = from + 13; a < to - 11; a += 10) for (const c of [-3.6, 3.6]) { add('tree', ...put(a, c)); const p = r(); if (p < .4) add('table', ...put(a + 5, c * .7)); else if (p < .7) add('bench', ...put(a + 4, c), { face: upright ? 0 : Math.PI / 2 }); }
      for (let k = 0; k < 6; k++) walker(...put(from + 10 + r() * (to - from - 20), (r() - .5) * 5), !upright, from + 9, to - 9);
    }
    return b;
  }
}
/** A row of buildings that fills `long` metres. Tries a few, and keeps the one that needs the least stretching. */
function terrace(r: () => number, long: number, grand: boolean) {
  let row: number[] = [1], best = Infinity;
  for (let t = 0; t < 14; t++) {
    const pick: number[] = []; let sum = 0;
    while (long - sum > 4) { const fit = HOUSES.flatMap((h, i) => (('grand' in h) === (grand && long > 30) && h.long < (long - sum) * 1.15 ? [i] : [])), other = fit.filter((i) => i !== pick.at(-1)), from = other.length ? other : fit; if (!from.length) break; const i = from[Math.floor(r() * from.length)]; pick.push(i); sum += HOUSES[i].long; }
    const off = sum ? Math.abs(Math.log(long / sum)) : Infinity; if (off < best) { best = off; row = pick; }
  }
  return row;
}
