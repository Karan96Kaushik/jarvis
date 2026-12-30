import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

/**
 * Prepares the downloaded buildings and trees for the street, while the game loads: into metres, onto the plot, and thinned out for the distance.
 * No page and no addresses in here, so `npm run check` can run it on its own. `public/credits/wrecklight.txt` says who made the models.
 */
export type House = 'villa' | 'narrow' | 'gabled' | 'cottage' | 'merchant' | 'flats' | 'offices' | 'tower';
/** What a surface is made of. `kind` picks the pattern drawn on it in `surfaces.ts`, and `paint` is how far it takes the colour of the individual building. */
type Look = { colour: [number, number, number]; rough: number; paint: number; kind: number };
export const KIND = { stone: 0, brick: 1, plaster: 2, glass: 3, tiles: 4, concrete: 5, wood: 6, sash: 7, shopfront: 8 };
const look = (kind: keyof typeof KIND, colour: [number, number, number], rough: number, paint = 0): Look => ({ colour, rough, paint, kind: KIND[kind] }), wall = (kind: keyof typeof KIND, by = 1) => look(kind, [by, by, by], .88, 1);
const STONE = look('stone', [.5, .45, .36], .8), PALE = look('stone', [.6, .56, .48], .7), FRAME = look('wood', [.62, .6, .54], .55), PLINTH = look('stone', [.2, .19, .175], .9), PANE = look('glass', [.02, .028, .034], .07), FLAT = look('sash', [.5, .48, .43], .5), DOOR = look('wood', [.075, .035, .014], .6), SASH = look('wood', [.09, .05, .025], .6);
const TILES = look('tiles', [.25, .07, .035], .85), SLATE = look('tiles', [.055, .058, .065], .7), BROWN = look('tiles', [.12, .065, .035], .85), BAND = look('concrete', [.34, .33, .31], .8), GRANITE = look('stone', [.045, .047, .052], .35), SHOPFRONT = look('shopfront', [.05, .052, .058], .35), TAR = look('concrete', [.06, .058, .055], .95);
/** Picks the finish from the name in the model, how high up it is and how far it faces the sky. */
type Pick = (name: string, y: number, up: number) => Look;
const old = (more: (y: number, up: number) => Record<string, Look>): Pick => (n, y, up) => ({ White: FRAME, Beige: STONE, Grey: PLINTH, DarkRed: TILES, DarkGrey: PANE, Brown: DOOR, LightYellow: wall('plaster'), ...more(y, up) })[n] ?? STONE;
/** `base` is the top of the dark ground floor, which gets shop windows. */
const modern = (base: number): Pick => (n, y, up) => (n === 'window' ? PANE : n === 'door' ? (up > .7 ? TAR : y < base ? SHOPFRONT : GRANITE) : n === '_defaultMat' ? wall('concrete') : BAND);

/**
 * `by` is how many metres one of the model's units is, and `front` where its main wall stands. `cut` is the top of the ground floor: shops use only what is above it.
 * `more` repeats the part between two heights, to add storeys. Those and the `plain` ones are simple enough to stay whole close by.
 */
const HOUSES: Record<House, { by: number; front: number; cut?: number; more?: [number, number, number]; plain?: boolean; pick: Pick }> = {
  villa: { by: 2.6, front: 1.68, cut: 1.95, pick: old((y, up) => ({ BrickRed: wall('brick'), Beige: y > 4.9 && up > .3 ? SLATE : STONE, LightYellow: PALE, Brown: y < 1.6 ? DOOR : SASH })) },
  narrow: { by: 2.6, front: 1.68, pick: old((y, up) => ({ BrickRed: wall('brick'), LightGrey: y > 4.9 && up > .3 ? SLATE : PALE, Brown: y < 1.6 ? DOOR : SASH })) },
  gabled: { by: 2.8, front: 1.03, cut: 1.24, pick: old((y) => ({ LightBlue: wall('plaster'), Beige: wall('plaster', .85), GreyBlue: STONE, Brown: y > 3.6 ? BROWN : DOOR })) },
  cottage: { by: 3, front: 1.2, cut: 1.24, pick: old(() => ({})) },
  merchant: { by: 3, front: 1.12, pick: old((y) => ({ LightBlue: wall('plaster'), Beige: wall('plaster', .85), GreyBlue: STONE, Brown: y > 3 ? BROWN : DOOR })) },
  flats: { by: 8, front: .59, more: [.8, 1.2, 3], pick: modern(0) },
  offices: { by: 9, front: .6, more: [.8, 1.2, 4], pick: modern(.5) },
  tower: { by: 10, front: .6, plain: true, pick: modern(.45) },
};
/** Every plot is this deep. */
const DEEP = 14;
/** Triangles in a building close by and further off, on a computer and on a phone. */
const MOST = { full: [3200, 560], light: [1200, 300] };
/** How many sprays of leaves a tree has, how much each is enlarged to make up for the missing ones, and triangles in the wood. */
const TREE = { full: [[300, 1.7, 420], [70, 3.3, 60]], light: [[170, 2.2, 160], [46, 4, 40]] };

/** Loose triangles: nine numbers each for the corners in `at`, and one for the finish in `of`. */
type Soup = { at: number[]; of: number[] };
const each = (s: Soup, go: (corners: number[], of: number) => void) => { for (let i = 0; i < s.of.length; i++) go(s.at.slice(i * 9, i * 9 + 9), s.of[i]); };
function facing(c: number[]) { const a = [c[3] - c[0], c[4] - c[1], c[5] - c[2]], b = [c[6] - c[0], c[7] - c[1], c[8] - c[2]], n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...n); return { n: l ? n.map((v) => v / l) : [0, 1, 0], big: l / 2 }; }
/** Keeps the part above or below a height. Triangles across it are cut in two. */
function slice(s: Soup, y: number, above: boolean): Soup {
  const out: Soup = { at: [], of: [] }, over = (p: number[]) => (above ? p[1] >= y : p[1] <= y);
  each(s, (c, of) => { const p = [c.slice(0, 3), c.slice(3, 6), c.slice(6)], ring: number[][] = []; p.forEach((a, k) => { const b = p[(k + 1) % 3]; if (over(a)) ring.push(a); if (over(a) !== over(b)) { const t = (y - a[1]) / (b[1] - a[1]); ring.push([a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t]); } }); for (let k = 2; k < ring.length; k++) { out.at.push(...ring[0], ...ring[k - 1], ...ring[k]); out.of.push(of); } });
  return out;
}
const lift = (s: Soup, by: number): Soup => ({ at: s.at.map((v, i) => (i % 3 === 1 ? v + by : v)), of: s.of }), join = (list: Soup[]): Soup => ({ at: list.flatMap((s) => s.at), of: list.flatMap((s) => s.of) });
/** Takes triangles away until about `most` are left, keeping the outline and the edges between finishes. `slack` is how far a surface may move, as a share of the whole. */
function thin(s: Soup, most: number, slack: number): Soup {
  if (s.of.length <= most) return s;
  const seen = new Map<number, number>(), place: number[] = [], kind: number[] = [], index = new Uint32Array(s.of.length * 3), n = (v: number) => Math.round((v + 64) * 256);
  for (let i = 0; i < index.length; i++) { const [x, y, z] = [s.at[i * 3], s.at[i * 3 + 1], s.at[i * 3 + 2]], of = s.of[Math.floor(i / 3)], key = ((n(x) * 32768 + n(y)) * 32768 + n(z)) * 64 + of; let k = seen.get(key); if (k === undefined) { seen.set(key, k = kind.length); place.push(x, y, z); kind.push(of); } index[i] = k; }
  const [less] = MeshoptSimplifier.simplify(index, new Float32Array(place), 3, Math.floor(most) * 3, slack, ['Prune']), out: Soup = { at: [], of: [] };
  for (let i = 0; i < less.length; i += 3) { for (const k of [0, 1, 2]) out.at.push(...place.slice(less[i + k] * 3, less[i + k] * 3 + 3)); out.of.push(kind[less[i]]); } return out;
}
/** One direction for each corner: smooth, except across an edge sharper than `crease`. */
function directions(s: Soup, crease: number) {
  const sides: ReturnType<typeof facing>[] = [], near = new Map<string, number[]>(), key = (i: number) => `${Math.round(s.at[i] * 500)},${Math.round(s.at[i + 1] * 500)},${Math.round(s.at[i + 2] * 500)}`, out = new Float32Array(s.at.length);
  each(s, (c) => { sides.push(facing(c)); }); for (let i = 0; i < s.at.length; i += 3) { const k = key(i), l = near.get(k); if (l) l.push(Math.floor(i / 9)); else near.set(k, [Math.floor(i / 9)]); }
  for (let i = 0; i < s.at.length; i += 3) { const mine = sides[Math.floor(i / 9)].n, sum = [0, 0, 0]; for (const t of near.get(key(i))!) { const { n, big } = sides[t]; if (n[0] * mine[0] + n[1] * mine[1] + n[2] * mine[2] > crease) for (const k of [0, 1, 2]) sum[k] += n[k] * big; } const l = Math.hypot(...sum) || 1; out.set(sum.map((v) => v / l), i); }
  return out;
}

/** A window: which way it faces, its middle along the wall and up it, and its size. */
type Window = { side: number; low: [number, number]; high: [number, number]; at: number };
const across = (n: number[]) => (Math.abs(n[2]) >= Math.abs(n[0]) ? { side: n[2] > 0 ? 1 : -1, u: 0, sign: n[2] > 0 ? 1 : -1, d: 2 } : { side: n[0] > 0 ? 2 : -2, u: 2, sign: n[0] > 0 ? -1 : 1, d: 0 });
/** Finds the windows, or the doors: pieces that nearly touch and face the same way belong together. */
function windows(s: Soup, looks: Look[], what = PANE) {
  const list: Window[] = []; each(s, (c, of) => { if (looks[of] !== what) return; const { side, u, sign, d } = across(facing(c).n), us = [c[u], c[u + 3], c[u + 6]].map((v) => v * sign), ys = [c[1], c[4], c[7]]; list.push({ side, low: [Math.min(...us), Math.min(...ys)], high: [Math.max(...us), Math.max(...ys)], at: c[d] }); });
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const a = list[i], b = list[j]; if (a.side !== b.side || Math.abs(a.at - b.at) > .4 || ![0, 1].every((k) => a.low[k] < b.high[k] + .17 && b.low[k] < a.high[k] + .17)) continue; for (const k of [0, 1]) { a.low[k] = Math.min(a.low[k], b.low[k]); a.high[k] = Math.max(a.high[k], b.high[k]); } list.splice(j, 1); j = i; }
  return list;
}
/** The finished shape. `aMat` is paint, roughness, pattern and which window it is; `aPane` where a corner is within its window, and the size of the window. */
function finish(s: Soup, looks: Look[], list: Window[]) {
  const g = new THREE.BufferGeometry(), n = s.of.length * 3, colour = new Float32Array(n * 3), mat = new Float32Array(n * 4), pane = new Float32Array(n * 4);
  s.of.forEach((of, t) => {
    const l = looks[of], c = s.at.slice(t * 9, t * 9 + 9); let w: Window | undefined, u = 0, sign = 1, id = 0;
    if ((l === PANE || l === FLAT) && list.length) { const f = across(facing(c).n); ({ u, sign } = f); const x = (c[u] + c[u + 3] + c[u + 6]) / 3 * sign, y = (c[1] + c[4] + c[7]) / 3, far = (q: Window) => (q.side === f.side ? 0 : 99) + Math.max(0, q.low[0] - x, x - q.high[0]) + Math.max(0, q.low[1] - y, y - q.high[1]); id = list.reduce((a, q, i) => (far(q) < far(list[a]) ? i : a), 0); w = list[id]; }
    for (const k of [0, 1, 2]) { const i = t * 3 + k; colour.set(l.colour, i * 3); mat.set([l.paint, l.rough, l.kind, id], i * 4); if (w) pane.set([c[k * 3 + u] * sign - (w.low[0] + w.high[0]) / 2, c[k * 3 + 1] - (w.low[1] + w.high[1]) / 2, w.high[0] - w.low[0], w.high[1] - w.low[1]], i * 4); }
  });
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(s.at), 3)); g.setAttribute('normal', new THREE.BufferAttribute(directions(s, .8), 3)); g.setAttribute('color', new THREE.BufferAttribute(colour, 3)); g.setAttribute('aMat', new THREE.BufferAttribute(mat, 4)); g.setAttribute('aPane', new THREE.BufferAttribute(pane, 4)); return g;
}
/** A flat panel in place of each window or door on the front, for the distance. Thinning would tear the real ones apart, so their frames, sills and corner stones go too. Glass on the sides stays as it is. */
function panels(list: Window[], of: number, grow: number): Soup {
  const front = list.filter((w) => w.side === 1 && w.high[0] - w.low[0] > .3 && w.high[1] - w.low[1] > .3);
  return { at: front.flatMap(({ low: [a, b], high: [c, d], at }) => { const z = at + .3, [l, r, y, t] = [a - grow, c + grow, Math.max(.02, b - grow), d + grow]; return [l, y, z, r, y, z, r, t, z, l, y, z, r, t, z, l, t, z]; }), of: front.flatMap(() => [of, of]) };
}
/** A dark box just inside the walls, so a gap never shows the sky. */
function core(long: number, tall: number, of: number): Soup {
  const x = long / 2 - .7, z = DEEP / 2 - .9, y = tall * .7, quad = (a: number[], b: number[], c: number[], d: number[]) => [...a, ...b, ...c, ...a, ...c, ...d];
  return { at: [...quad([-x, 0, z], [x, 0, z], [x, y, z], [-x, y, z]), ...quad([x, 0, z], [x, 0, -z], [x, y, -z], [x, y, z]), ...quad([-x, 0, -z], [-x, 0, z], [-x, y, z], [-x, y, -z])], of: Array(6).fill(of) };
}

/** One building, or the part of it above a shop, at both levels of detail. It stands on y = 0 with its front wall at z = 7, facing +z. */
export type Built = { long: number; tall: number; levels: THREE.BufferGeometry[]; windows: number };
async function open(data: ArrayBuffer) { const { scene } = await new GLTFLoader().parseAsync(data, ''); scene.updateMatrixWorld(true); return scene; }
export async function house(name: House, data: ArrayBuffer, light: boolean): Promise<{ whole: Built; above?: Built }> {
  await MeshoptSimplifier.ready; const t = HOUSES[name], scene = await open(data), looks: Look[] = [TAR], s: Soup = { at: [], of: [] }, v = new THREE.Vector3();
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return; const p = o.geometry.attributes.position, index = o.geometry.index, n = index ? index.count : p.count;
    for (let i = 0; i < n; i += 3) { const c = [0, 1, 2].flatMap((k) => v.fromBufferAttribute(p, index ? index.getX(i + k) : i + k).applyMatrix4(o.matrixWorld).toArray()), l = t.pick(o.material.name, (c[1] + c[4] + c[7]) / 3, facing(c).n[1]); let k = looks.findIndex((q) => q === l || (q.kind === l.kind && q.paint > 0 && q.paint === l.paint && q.colour.join() === l.colour.join())); if (k < 0) k = looks.push(l) - 1; s.at.push(...c); s.of.push(k); }
  });
  let whole = s; if (t.more) { const [low, high, times] = t.more, mid = slice(slice(s, low, true), high, false), by = high - low; whole = join([slice(s, low, false), ...Array.from({ length: times + 1 }, (_, i) => lift(mid, i * by)), lift(slice(s, high, true), times * by)]); }
  const span = (q: Soup, k: number) => { let low = Infinity, high = -Infinity; for (let i = k; i < q.at.length; i += 3) { low = Math.min(low, q.at[i]); high = Math.max(high, q.at[i]); } return [low, high]; }, [left, right] = span(whole, 0), [back] = span(whole, 2), [ground] = span(whole, 1), deep = (t.front - back) * t.by, mid = (left + right) / 2;
  const make = (q: Soup, base: number): Built => {
    // Into metres. Behind the first metre it is stretched to fill the depth of the plot, and what only shows from the back is left out.
    const at = q.at.map((n, i) => { if (i % 3 === 0) return (n - mid) * t.by; if (i % 3 === 1) return (n - base) * t.by; const d = (t.front - n) * t.by; return DEEP / 2 - (d < 1 ? d : 1 + (d - 1) * (DEEP - 1) / (deep - 1)); }), kept: Soup = { at: [], of: [] };
    // The side walls stand against the neighbours, so small details there go too, except on tall blocks, which show above them.
    const half = (right - left) * t.by / 2, roof: Soup = { at: [], of: [] };
    each({ at, of: q.of }, (c, of) => { const { n, big } = facing(c), z = (c[2] + c[5] + c[8]) / 3, x = Math.abs(c[0] + c[3] + c[6]) / 3; if (big < 1e-5 || (z < -DEEP / 2 + 2 && (n[2] < -.3 || big < .5)) || (!t.more && z < DEEP / 2 - 2 && x > half - 1.2 && big < .6 && looks[of].kind !== KIND.tiles)) return; const to = looks[of].kind === KIND.tiles ? roof : kept; to.at.push(...c); to.of.push(of); });
    const long = (right - left) * t.by, tall = Math.max(span(kept, 1)[1], roof.at.length ? span(roof, 1)[1] : 0), list = windows(kept, looks), levels: THREE.BufferGeometry[] = []; let last = kept, top = roof;
    const size = MOST[light ? 'light' : 'full']; [t.more || t.plain ? MOST.full[0] : size[0], size[1]].forEach((most, i) => {
      const extra = [core(long, tall, 0)]; top = thin(top, most * .12, .05);
      if (i) { const doors = looks.indexOf(DOOR), bare: Soup = { at: [], of: [] }; looks.push(FLAT); extra.push(panels(list, looks.length - 1, looks.includes(PALE) ? .24 : .1)); if (doors >= 0) extra.push(panels(windows(kept, looks, DOOR).filter((w) => w.low[1] < .8), doors, 0)); each(kept, (c, of) => { const l = looks[of], { n, big } = facing(c); if (l === PANE ? Math.abs(n[0]) > .7 : ![FRAME, SASH, DOOR].includes(l) && (big > .12 || (t.more && Math.abs(n[0]) > .7) || ![PALE, BAND].includes(l))) { bare.at.push(...c); bare.of.push(of); } }); last = bare; }
      last = thin(last, most - top.of.length - extra.reduce((n, e) => n + e.of.length, 0), i ? (light && t.more ? .055 : .025) : .015); levels.push(finish(join([last, top, ...extra]), looks, list));
    }); return { long, tall, levels, windows: list.length };
  };
  return { whole: make(whole, ground), ...(t.cut && { above: make(slice(whole, t.cut, true), t.cut) }) };
}

/** A tree at both levels, standing on y = 0. The same leaf picture is on every spray; the wood uses one dot of it that is solid. `aLeaf` is 1 on leaves. */
export async function tree(data: ArrayBuffer, light: boolean) {
  await MeshoptSimplifier.ready; const scene = await open(data), wood: Soup = { at: [], of: [] }, sprays: { at: number[]; uv: number[]; way: number[] }[] = [];
  // The trunks are drawn very thick. A city tree is slimmer.
  const slim = (y: number) => .5 + .5 * THREE.MathUtils.smoothstep(y, 1.6, 4);
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return; const { position: p, normal: d, uv } = o.geometry.attributes, index = o.geometry.index!, leaf = /Leaves/.test(o.material.name);
    for (let i = 0; i < index.count; i += leaf ? 6 : 3) { const c = Array.from({ length: leaf ? 6 : 3 }, (_, k) => index.getX(i + k)), at = c.flatMap((k) => { const y = p.getY(k); return [p.getX(k) * slim(y), y, p.getZ(k) * slim(y)]; }); if (leaf) sprays.push({ at, uv: c.flatMap((k) => [uv.getX(k), uv.getY(k)]), way: c.flatMap((k) => [d.getX(k), d.getY(k), d.getZ(k)]) }); else { wood.at.push(...at); wood.of.push(0); } }
  });
  return TREE[light ? 'light' : 'full'].map(([count, big, most]) => {
    const w = thin(wood, most, .2), at = [...w.at], way = [...directions(w, -.2)], uv = w.at.flatMap((_, i) => (i % 3 ? [] : [.25, .5])).slice(0, w.of.length * 6), leaf = Array(w.of.length * 3).fill(0), step = sprays.length / count;
    for (let i = 0; i < count; i++) { const s = sprays[Math.floor(i * step)], mid = [0, 1, 2].map((k) => (s.at[k] + s.at[k + 3] + s.at[k + 6] + s.at[k + 9] + s.at[k + 12] + s.at[k + 15]) / 6); at.push(...s.at.map((v, k) => mid[k % 3] + (v - mid[k % 3]) * big)); way.push(...s.way); uv.push(...s.uv); leaf.push(...Array(6).fill(1)); }
    const g = new THREE.BufferGeometry(); for (const [k, list, n] of [['position', at, 3], ['normal', way, 3], ['uv', uv, 2], ['aLeaf', leaf, 1]] as const) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(list), n)); return g;
  });
}
