import * as THREE from 'three';
import { at, chance, GROUND, N, xz, type Cell, type City } from './city';
import { crown, SKIN, WALL } from './materials';

export const F = .34;   // height of one storey, in plots. A plot is about nine metres across
export const px = (x: number) => x - N / 2 + .5;
const TINTS = new Map<string, THREE.Color>();
export const tint = (hex: string) => { let c = TINTS.get(hex); if (!c) TINTS.set(hex, c = new THREE.Color(hex)); return c; };

/** `home` and `mansard` wear a painted storey; `crown` and `fir` are leaves; the rest wear a surface such as stone or tiles. */
export type Kind = 'home' | 'mansard' | 'box' | 'cone' | 'gable' | 'tube' | 'ball' | 'crown' | 'fir';
export const KINDS: Kind[] = ['home', 'mansard', 'box', 'cone', 'gable', 'tube', 'ball', 'crown', 'fir'];
/** One piece of something, placed by its middle. The same pieces are drawn standing, falling and in bits. `seed` is which picture it wears, plus a fraction that decides which windows are lit. */
export type Part = { kind: Kind; x: number; y: number; z: number; sx: number; sy: number; sz: number; colour: string; turn: number; seed: number };
export type Emit = (kind: Kind, x: number, y: number, z: number, sx: number, sy: number, sz: number, colour: string, turn?: number, seed?: number) => void;

const C = {
  stone: ['#d6c8ae', '#cbbc9f', '#ddd2bd', '#c4b69e', '#d2bfa0'], stucco: ['#d2ad80', '#c9987a', '#d8c6a2', '#bf8468', '#e0d6c4', '#b5b19a', '#cfa66b'],
  brick: ['#8c5443', '#7a4c3e', '#9a6650', '#6b4d45', '#a58c70', '#85604c'], modern: ['#d6d3cb', '#bdb9b0', '#97928a', '#ac947a', '#cdc4b4'],
  tower: ['#c3c6c2', '#a9aeac', '#b9b0a1', '#8d9291', '#d0cbc0'], bronze: ['#8a7660', '#6d6257', '#a08c72', '#c2b69f'],
  tile: ['#a65f43', '#b06d4c', '#96563f', '#a9775a'], slate: ['#66655f', '#74716a', '#5a5a58'], trim: '#e0d9ca', dark: '#3b3e3e',
  leaf: ['#5d7038', '#6b7d42', '#4f6636', '#77824a', '#5a7446'], fir: ['#3f5638', '#4a603f', '#38503a'], autumn: ['#a87b3a', '#9c6237', '#b08c48'], blossom: ['#d9b9b4', '#cfa9a6'],
  bark: '#5d5046', lawn: '#7d8750', hedge: '#4f6238', road: '#64605b', walk: '#b7b0a4', kerb: '#cdc7bb', paint: '#cfcbc0', water: '#5f7f86',
};
export const CARS = ['#d9d9d6', '#2b2e31', '#8d9296', '#2f4257', '#6d2a28', '#b9b2a2', '#4d5a4c'];
/** Several separate choices from one stored number. */
const roll = (look: number, salt: number) => { const v = Math.sin(look * 917.3 + salt * 78.2) * 43758.5453; return v - Math.floor(v); };
const one = <T,>(list: T[], r: number) => list[Math.floor(r * list.length) % list.length];

/** Lists the pieces of whatever stands on a plot. `tall` is its height right now, which overshoots as it springs up. */
export function pieces(i: number, c: Cell, tall: number, city: City, emit: Emit) {
  const [cx, cz] = xz(i), x = px(cx), z = px(cz), k = tall / c.level, r = (salt: number) => roll(c.look, salt);
  const fat = k === 1 ? 1 : Math.min(1.15, Math.max(.8, 1 / Math.sqrt(Math.max(k, .05)))) * Math.min(1, k * 4);
  if (c.use === 'road') { road(i, x, z, Math.min(k, 1.2), city, emit); return; }
  if (c.use === 'tree') { green(x, z, k, fat, r, emit); return; }
  const b = new Build(x, z, F * k, k, fat, r, emit);
  if (c.use === 'town') town(b, c.level); else tower(b, c.level);
}

/** Puts up one building: keeps its place, its stretch while it grows, and its own choices. */
class Build {
  constructor(readonly x: number, readonly z: number, readonly H: number, readonly k: number, readonly fat: number, readonly r: (salt: number) => number, readonly emit: Emit) {}
  floor(f: number, w: number, d: number, wall: number, colour: string, ox = 0, oz = 0, tall = 1) { this.emit('home', this.x + ox, (f + tall / 2) * this.H, this.z + oz, w * this.fat, this.H * tall, d * this.fat, colour, 0, wall + ((this.r(90) + f * .1373) % .97) + .01); }
  /** A flat piece whose underside sits at height y, in storeys, plus a little. */
  slab(f: number, up: number, w: number, h: number, d: number, colour: string, skin: number, ox = 0, oz = 0) { this.emit('box', this.x + ox, f * this.H + (up + h / 2) * this.k, this.z + oz, w * this.fat, h * this.k, d * this.fat, colour, 0, skin); }
  put(kind: Kind, f: number, up: number, w: number, h: number, d: number, colour: string, skin: number, ox = 0, oz = 0, turn = 0) { this.emit(kind, this.x + ox, f * this.H + (up + h / 2) * this.k, this.z + oz, w, h * this.k, d, colour, turn, skin); }
  /** The clutter every real roof has. */
  roofTop(f: number, up: number, w: number, d: number, busy = 1) {
    const { r } = this, edge = .035;
    this.slab(f, up, w, .02, d, '#a8a297', SKIN.gravel);
    for (const s of [-1, 1]) { this.slab(f, up, w, .055, edge, C.trim, SKIN.concrete, 0, s * (d - edge) / 2); this.slab(f, up, edge, .055, d, C.trim, SKIN.concrete, s * (w - edge) / 2); }
    this.slab(f, up, w * .3, .13, d * .26, '#c6c1b6', SKIN.concrete, (r(61) - .5) * w * .3, (r(62) - .5) * d * .3);
    for (let n = 0; n < 1 + busy * 2; n++) this.slab(f, up + .02, .09, .05, .07, '#aeb1b0', SKIN.metal, (r(63 + n) - .5) * w * .7, (r(67 + n) - .5) * d * .7);
    if (r(71) > .62) for (let n = 0; n < 3; n++) this.slab(f, up + .035, w * .2, .012, d * .26, '#ffffff', SKIN.solar, (n - 1) * w * .23, d * .28);
    else if (r(71) < .3) this.garden(f, up + .02, w * .8, d * .3, 0, d * -.28);
  }
  garden(f: number, up: number, w: number, d: number, ox = 0, oz = 0) {
    this.slab(f, up, w, .025, d, C.lawn, SKIN.grass, ox, oz);
    for (let n = 0; n < 4; n++) { const s = .09 + this.r(80 + n) * .07; this.put('crown', f, up + .01, s, s, s, one(C.leaf, this.r(84 + n)), 0, ox + (n / 3 - .5) * w * .8, oz + (this.r(76 + n) - .5) * d * .4, n); }
  }
  chimneys(f: number, up: number, w: number, d: number) { for (const s of [-1, 1]) if (this.r(50 + s) > .25) { this.slab(f, up, .075, .17, .15, '#a88f7a', SKIN.ashlar, s * w * .4, (this.r(52 + s) - .5) * d * .4); for (const t of [-1, 1]) this.put('tube', f, up + .17, .028, .045, .028, '#a5674c', SKIN.plaster, s * w * .4, (this.r(52 + s) - .5) * d * .4 + t * .04); } }
}

function town(b: Build, n: number) {
  const { r } = b, kind = r(2), shop = r(3) > .42, d = .9 + r(4) * .08, w = .98;
  const awake = shop && n > 1 ? (r(5) > .5 ? WALL.shop : WALL.cafe) : -1;
  const cornice = (f: number, out = .05, h = .035) => b.slab(f, -h, w + out, h, d + out, C.trim, SKIN.ashlar);
  if (kind < .34) {   // Parisian: stone, iron balconies, a zinc mansard
    const c = one(C.stone, r(6)), roof = n >= 3 ? n - 1 : n;
    for (let f = 0; f < roof; f++) b.floor(f, w, d, f === 0 ? (awake >= 0 ? awake : WALL.arcade) : f === 1 || f === roof - 1 ? WALL.balcony : WALL.stone, c);
    if (n > 1) cornice(1, .035, .025);
    for (const f of [1, roof - 1]) if (n > 2 && f > 0) b.slab(f, 0, w + .07, .016, d + .07, C.trim, SKIN.ashlar);
    cornice(roof, .075, .04);
    if (roof < n) { b.emit('mansard', b.x, (roof + .5) * b.H, b.z, w * b.fat, b.H, d * b.fat, '#dfe3e4', 0, WALL.mansard + .1 + r(7) * .8); b.slab(n, 0, w * .8, .025, d * .8, one(C.slate, r(8)), SKIN.zinc); b.chimneys(n, 0, w * .8, d); }
    else b.roofTop(n, 0, w, d, 0);
  } else if (kind < .58) {   // Northern brick, with a steep roof if it is low enough
    const c = one(C.brick, r(6)), wall = r(9) > .5 ? WALL.brick : WALL.arched;
    for (let f = 0; f < n; f++) b.floor(f, w, d, f === 0 && awake >= 0 ? awake : f && wall === WALL.arched && f === n - 1 ? WALL.brick : wall, c);
    if (n > 1) b.slab(1, -.012, w + .025, .022, d + .025, C.trim, SKIN.ashlar); cornice(n, .045, .03);
    if (n <= 6) { b.put('gable', n, 0, w * b.fat, .3 + r(10) * .1, d * b.fat, one(r(11) > .4 ? C.slate : C.tile, r(12)), r(11) > .4 ? SKIN.zinc : SKIN.tiles, 0, 0, r(13) > .5 ? Math.PI / 2 : 0); b.chimneys(n, .14, w, d); } else b.roofTop(n, 0, w, d);
  } else if (kind < .78) {   // Southern stucco, shutters and terracotta
    const c = one(C.stucco, r(6));
    for (let f = 0; f < n; f++) b.floor(f, w, d, f === 0 ? (awake >= 0 ? awake : r(14) > .5 ? WALL.arcade : WALL.shutters) : WALL.shutters, c);
    if (n <= 7) { b.slab(n, -.01, w + .09, .025, d + .09, '#8d6f58', SKIN.wood); b.put('cone', n, .012, (w + .09) * b.fat, .17 + r(10) * .05, (d + .09) * b.fat, one(C.tile, r(12)), SKIN.tiles); b.chimneys(n, .02, w * .8, d); } else b.roofTop(n, 0, w, d);
  } else {   // Contemporary: a terrace set back at the top
    const c = one(C.modern, r(6)), wall = one([WALL.terrace, WALL.timber, WALL.ribbon], r(9)), back = n >= 4 ? n - 1 : n;
    for (let f = 0; f < back; f++) b.floor(f, w, d, f === 0 ? (awake >= 0 ? awake : WALL.lobby) : wall, c);
    if (back < n) { b.slab(back, 0, w, .03, d, '#bdb8ad', SKIN.paving); b.floor(back, w * .7, d * .74, WALL.lobby, c, w * -.1, d * -.08); b.garden(back, .03, w * .9, .13, 0, d * .4); b.roofTop(n, 0, w * .74, d * .78, 0); } else b.roofTop(n, 0, w, d);
  }
}

function tower(b: Build, n: number) {
  const { r } = b, kind = r(2), foot = n > 5 ? 2 : 1, base = one(C.modern, r(5));
  for (let f = 0; f < foot; f++) b.floor(f, .97, .97, f === 0 ? WALL.lobby : WALL.piers, base);
  b.slab(foot, 0, .99, .03, .99, C.walk, SKIN.paving); if (n > 5) b.garden(foot, .03, .9, .1, 0, .41);
  if (kind < .3) {   // a plain, well proportioned glass office
    const c = one(C.tower, r(6)), w = .8, d = .72 + r(7) * .1, wall = r(8) > .5 ? WALL.fins : WALL.curtain;
    for (let f = foot; f < n; f++) b.floor(f, w, d, wall, c);
    for (const s of [-1, 1]) { b.slab(n, 0, w, .15, .025, '#8f9494', SKIN.metal, 0, s * (d / 2 - .012)); b.slab(n, 0, .025, .15, d, '#8f9494', SKIN.metal, s * (w / 2 - .012)); } b.slab(n, 0, w * .5, .11, d * .5, '#b5b3ac', SKIN.metal);
  } else if (kind < .58) {   // stone and bronze, stepping back as it rises
    const c = one(C.bronze, r(6)), a = Math.floor(n * .55), t = Math.floor(n * .82), wide = (f: number) => (f < a ? .86 : f < t ? .68 : .5);
    for (let f = foot; f < n; f++) { b.floor(f, wide(f), wide(f), WALL.piers, c); if (f > foot && wide(f) < wide(f - 1)) { b.slab(f, 0, wide(f - 1) + .02, .035, wide(f - 1) + .02, C.trim, SKIN.ashlar); b.garden(f, .035, wide(f - 1) * .9, .06, 0, wide(f - 1) * .44); } }
    b.slab(n, -.02, wide(n - 1) + .03, .05, wide(n - 1) + .03, C.trim, SKIN.ashlar); b.put('box', n, .03, .26 * b.fat, .24, .26 * b.fat, c, SKIN.concrete); if (n > 12) b.put('tube', n, .27, .018, .6, .018, C.dark, SKIN.metal);
  } else if (kind < .82) {   // homes, with planted balconies that shift from floor to floor
    const c = one(C.modern, r(6)), w = .76;
    for (let f = foot; f < n; f++) { const s = (f % 3 - 1) * .016; b.floor(f, w, w, WALL.terrace, c, s, -s); if (f % 2) b.slab(f, 0, w + .1, .018, w + .1, '#dedad0', SKIN.concrete, s, -s); }
    b.roofTop(n, 0, w, w, 1);
  } else {   // two slim blocks of different heights around a concrete core
    const c = one(C.tower, r(6)), short = Math.max(foot + 1, Math.floor(n * (.68 + r(7) * .14)));
    for (let f = foot; f < n; f++) { b.floor(f, .42, .8, WALL.ribbon, c, -.2, 0); if (f < short) b.floor(f, .36, .72, WALL.curtain, '#b5bbb9', .23, .02); }
    b.slab(foot, 0, .1, (n - foot) * F + .16, .3, '#a5a199', SKIN.concrete, .035); b.roofTop(n, 0, .42, .8, 0); b.garden(short, .01, .34, .66, .23, .02);
  }
}

function tree(emit: Emit, x: number, z: number, y: number, size: number, k: number, pick: number, hue: number) {
  if (pick < .16) { emit('fir', x, y + size * .56 * k, z, size * .62, size * 1.05 * k, size * .62, one(C.fir, hue), hue * 6); emit('tube', x, y + size * .06 * k, z, .03, size * .14 * k, .03, C.bark, 0, SKIN.wood); return; }
  const slim = pick < .3, colour = pick > .95 ? one(C.blossom, hue) : pick > .87 ? one(C.autumn, hue) : one(C.leaf, hue), w = slim ? size * .36 : size * (.84 + hue * .22), h = slim ? size * 1.15 : size * .82;
  emit('tube', x, y + size * .17 * k, z, .028 + size * .02, size * .4 * k, .028 + size * .02, C.bark, 0, SKIN.wood);
  emit('crown', x, y + (size * .27 + h * .46) * k, z, w, h * k, w, colour, hue * 6);
}
/** Parks, formal gardens and small squares. */
function green(x: number, z: number, k: number, fat: number, r: (salt: number) => number, emit: Emit) {
  const kind = r(2), box = (ox: number, y: number, oz: number, w: number, h: number, d: number, c: string, skin: number) => emit('box', x + ox, (y + h / 2) * k, z + oz, w * fat, h * k, d * fat, c, 0, skin);
  if (kind < .6) {   // a grove
    box(0, 0, 0, 1, .03, 1, C.lawn, SKIN.grass); if (r(3) > .5) box((r(4) - .5) * .3, .03, 0, .13, .006, 1, '#c9b998', SKIN.gravel);
    const n = 4 + Math.floor(r(5) * 4); for (let t = 0; t < n; t++) { const a = r(6) * 6 + t * 2.4, d = .13 + t / n * .3; tree(emit, x + Math.cos(a) * d, z + Math.sin(a) * d, .02, (.38 + r(20 + t) * .38) * Math.min(fat, 1.1), k, r(30 + t), r(40 + t)); }
  } else if (kind < .82) {   // a formal garden: clipped hedges round a pool
    box(0, 0, 0, 1, .03, 1, '#cbbda1', SKIN.gravel);
    for (const a of [-1, 1]) for (const s of [-1, 1]) { box(a * .27, .03, s * .27, .3, .012, .3, C.lawn, SKIN.grass); box(a * .27, .03, s * .42, .32, .07, .04, C.hedge, SKIN.hedge); box(a * .42, .03, s * .27, .04, .07, .32, C.hedge, SKIN.hedge); tree(emit, x + a * .29, z + s * .29, .04, .34, k, .5, r(40 + a + s * 2)); }
    emit('tube', x, .055 * k, z, .3, .05 * k, .3, C.kerb, 0, SKIN.ashlar); emit('tube', x, .066 * k, z, .25, .034 * k, .25, C.water, 0, SKIN.gloss); emit('tube', x, .11 * k, z, .03, .12 * k, .03, C.kerb, 0, SKIN.ashlar); emit('tube', x, .16 * k, z, .1, .02 * k, .1, C.kerb, 0, SKIN.ashlar);
  } else {   // a paved square with a cafe
    box(0, 0, 0, 1, .045, 1, C.walk, SKIN.paving);
    for (const [a, s] of [[-.33, -.33], [.33, -.33], [-.33, .33]]) { box(a, .045, s, .17, .02, .17, C.kerb, SKIN.ashlar); tree(emit, x + a, z + s, .05, .46 + r(20 + a) * .16, k, .6, r(41 + a + s)); }
    for (let t = 0; t < 4; t++) { const a = .2 + (t % 2) * .19, s = .14 + Math.floor(t / 2) * .2; emit('tube', x + a, .09 * k, z + s, .012, .1 * k, .012, '#cfc8b8', 0, SKIN.wood); emit('cone', x + a, .155 * k, z + s, .125, .035 * k, .125, t % 3 ? '#e6dfcf' : '#a4584a', .78, SKIN.plaster); emit('tube', x + a, .075 * k, z + s, .055, .008, .055, '#8f7a63', 0, SKIN.wood); }
    box(-.02, .045, .02, .05, .03, .16, '#7d6650', SKIN.wood);
  }
}

const ARMS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
function road(i: number, x: number, z: number, k: number, city: City, emit: Emit) {
  const wet = GROUND[i] === 'water', [cx, cz] = xz(i), walk = .18, inner = .5 - walk;
  const joined = ARMS.map(([dx, dz]) => { const n = at(cx + dx, cz + dz); return n >= 0 && city.cells[n].use === 'road'; }), arms = joined.filter(Boolean).length;
  const box = (ox: number, y: number, oz: number, w: number, h: number, d: number, c: string, skin: number) => emit('box', x + ox, (y + h / 2) * k, z + oz, w * Math.min(k, 1), h * k, d * Math.min(k, 1), c, 0, skin);
  box(0, wet ? -.06 : 0, 0, 1, wet ? .085 : .025, 1, C.road, SKIN.asphalt);
  for (const a of [-1, 1]) for (const s of [-1, 1]) { box(a * (.5 - walk / 2), 0, s * (.5 - walk / 2), walk, .05, walk, C.walk, SKIN.paving); }
  ARMS.forEach(([dx, dz], n) => {
    if (!joined[n]) {   // pavement, with a kerb of paler stone
      box(dx * (.5 - walk / 2), 0, dz * (.5 - walk / 2), dx ? walk : inner * 2, .05, dz ? walk : inner * 2, C.walk, SKIN.paving); box(dx * (inner + .008), 0, dz * (inner + .008), dx ? .016 : inner * 2, .053, dz ? .016 : inner * 2, C.kerb, SKIN.ashlar);
      if (wet) box(dx * .485, .05, dz * .485, dx ? .04 : 1, .09, dz ? .04 : 1, C.stone[0], SKIN.ashlar);
      return;
    }
    if (arms > 2) for (let t = -2; t <= 2; t++) box(dx * .42 + (dz ? t * .125 : 0), .025, dz * .42 + (dx ? t * .125 : 0), dx ? .11 : .06, .0025, dz ? .11 : .06, C.paint, SKIN.paint);   // a crossing
    else for (const t of [.12, .36]) box(dx * t, .025, dz * t, dx ? .12 : .012, .0025, dz ? .12 : .012, C.paint, SKIN.paint);
  });
  if (wet) { box(0, -.3, 0, .34, .3, .34, C.stone[1], SKIN.ashlar); return; }
  // Traffic lights on two opposite corners of a junction, and bollards on the others.
  if (arms > 2) for (const s of [-1, 1]) {
    emit('tube', x + s * .345, .16 * k, z + s * .345, .012, .24 * k, .012, C.dark, 0, SKIN.metal); emit('box', x + s * .345, .29 * k, z + s * .345, .03, .07 * k, .03, '#26282a', 0, SKIN.gloss);
    emit('box', x + s * .328, .308 * k, z + s * .345, .006, .014, .014, chance(i, 77) > .5 ? '#d8402c' : '#3a3f3c', 0, SKIN.gloss); emit('box', x + s * .328, .272 * k, z + s * .345, .006, .014, .014, chance(i, 77) > .5 ? '#3a3f3c' : '#4fc07a', 0, SKIN.gloss);
    for (const t of [0, .07]) emit('tube', x + s * (.34 + t), .08 * k, z - s * (.41 - t), .014, .06 * k, .014, C.dark, 0, SKIN.metal);
  }
  const along = joined[0] && joined[1] && arms === 2, down = joined[2] && joined[3] && arms === 2, c = (s: number) => chance(i, s);
  if (along || down) {
    const place = (a: number, side: number): [number, number] => (along ? [a, side] : [side, a]);
    for (const s of [-1, 1]) {
      if (c(81 + s) > .5) { const [a, b] = place((c(83 + s) - .5) * .5, s * .25); car(emit, x + a, z + b, .025, k, along ? Math.PI / 2 : 0, one(CARS, c(85 + s))); }
      if (c(87 + s) > .38) { const [a, b] = place(-.28, s * .405); box(a, .05, b, .085, .006, .085, '#6d5c4c', SKIN.soil); tree(emit, x + a, z + b, .05, .36 + c(89 + s) * .14, k, .45 + c(91 + s) * .4, c(93 + s)); }
    }
    if (c(97) > .86) {   // a bus shelter: a glass back, a roof, a seat and a sign
      const [a, b] = place(-.06, -.44), [ra, rb] = place(-.06, -.425), [sa, sb] = place(.13, -.36), long = (w: number, h: number, d: number): [number, number, number] => (along ? [w, h, d] : [d, h, w]);
      box(a, .05, b - (along ? .02 : 0), ...long(.28, .16, .008), '#8fa3a6', SKIN.gloss); box(ra, .205, rb, ...long(.32, .014, .11), '#3a3e40', SKIN.metal); box(a, .085, b, ...long(.2, .01, .035), '#7d6650', SKIN.wood);
      emit('tube', x + sa, .15 * k, z + sb, .01, .2 * k, .01, C.dark, 0, SKIN.metal); box(sa, .24, sb, ...long(.045, .045, .008), '#b5402f', SKIN.gloss);
    }
    if (c(96) > .55) { const [a, b] = place(.24, -.36); emit('tube', x + a, .078 * k, z + b, .036, .056 * k, .036, '#37453c', 0, SKIN.metal); }   // a litter bin
    if (c(95) > .5) { const [a, b] = place(.1, .44); box(a, .05, b, along ? .13 : .035, .03, along ? .035 : .13, '#7d6650', SKIN.wood); }
  }
  if (lamp(i)) { emit('tube', x + .37, .26 * k, z + .37, .014, .42 * k, .014, C.dark, 0, SKIN.metal); emit('box', x + .35, .47 * k, z + .37, .075, .018, .03, C.dark, 0, SKIN.metal); }
}
export const lamp = (i: number) => GROUND[i] === 'land' && chance(i, 71) > .45;
/** A car seen from above roofs: body, glasshouse, wheels in shadow. */
export function car(emit: Emit, x: number, z: number, y: number, k: number, turn: number, colour: string) {
  emit('box', x, (y + .018) * k, z, .125, .026, .29, '#1c1d1f', turn, SKIN.plaster); emit('box', x, (y + .048) * k, z, .135, .042, .31, colour, turn, SKIN.gloss);
  const s = Math.sin(turn), c = Math.cos(turn); emit('box', x - s * .015, (y + .086) * k, z - c * .015, .112, .038, .165, '#20262b', turn, SKIN.gloss); emit('box', x - s * .015, (y + .107) * k, z - c * .015, .106, .008, .13, colour, turn, SKIN.gloss);
}

export const SHAPES: Record<Kind, (fine: boolean) => THREE.BufferGeometry> = {
  home: block, box: block, mansard: () => pinch(block(), .8, .8), gable: () => pinch(block(), 0, 1),
  cone: () => new THREE.ConeGeometry(.7071, 1, 4).rotateY(Math.PI / 4), tube: () => new THREE.CylinderGeometry(.5, .5, 1, 12), ball: () => new THREE.IcosahedronGeometry(.5, 2),
  crown: (fine) => crown(false, fine ? 38 : 22), fir: (fine) => crown(true, fine ? 34 : 22),
};
/** A unit cube with plain wall, not windows, on its top and bottom. */
function block(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1), uv = g.attributes.uv;
  for (let i = 8; i < 16; i++) uv.setXY(i, .01, .95);
  return g;
}
/** Draws in the top of a block: a mansard roof, or a ridge. */
function pinch(g: THREE.BufferGeometry, x: number, z: number) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * x, .5, p.getZ(i) * z); g.computeVertexNormals(); return g; }

const M = new THREE.Matrix4(), P = new THREE.Vector3(), S = new THREE.Vector3(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
/** Many copies of one shape in a single draw call. Refill it with start(), add() and done(). */
export class Batch {
  mesh: THREE.InstancedMesh;
  private n = 0;
  private seeds: THREE.InstancedBufferAttribute;
  constructor(shape: THREE.BufferGeometry, material: THREE.Material, private most: number, parent: THREE.Object3D, cast = true) {
    this.seeds = new THREE.InstancedBufferAttribute(new Float32Array(most), 1);
    shape.setAttribute('aSeed', this.seeds);
    this.mesh = new THREE.InstancedMesh(shape, material, most);
    this.mesh.setColorAt(0, tint('#ffffff'));
    this.mesh.count = 0; this.mesh.castShadow = cast; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    parent.add(this.mesh);
  }
  start() { this.n = 0; return this; }
  add(x: number, y: number, z: number, sx: number, sy: number, sz: number, colour: string, turn = 0, seed = 0) {
    this.pose(P.set(x, y, z), Q.setFromAxisAngle(UP, turn), S.set(sx, sy, sz), colour, seed);
  }
  pose(p: THREE.Vector3, q: THREE.Quaternion, s: THREE.Vector3, colour: string, seed = 0) {
    if (this.n >= this.most) return;
    M.compose(p, q, s);
    this.mesh.setMatrixAt(this.n, M); this.mesh.setColorAt(this.n, tint(colour)); this.seeds.array[this.n++] = seed;
  }
  done() {
    const { mesh, n, seeds } = this;
    mesh.count = n; mesh.visible = n > 0;
    mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, n * 16); mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.clearUpdateRanges(); mesh.instanceColor!.addUpdateRange(0, n * 3); mesh.instanceColor!.needsUpdate = true;
    seeds.clearUpdateRanges(); seeds.addUpdateRange(0, n); seeds.needsUpdate = true;
  }
}
