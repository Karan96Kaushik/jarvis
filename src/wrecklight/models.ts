import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * Every solid thing on the road, built in code. Each vertex carries its own colour and finish, so a whole car, with paint,
 * glass, rubber and lights, is one shape and one draw call however many are on the road.
 */
/** `paint`: how far it takes the colour of the individual car. `glow`: light given off, where above 1 blooms. */
type Finish = { colour: string; paint?: number; rough?: number; metal?: number; glow?: number };
const BODY: Finish = { colour: '#ffffff', paint: 1, rough: .24, metal: .45 }, GLASS: Finish = { colour: '#06090d', rough: .06, metal: .5 };
const BLACK: Finish = { colour: '#101318', rough: .55, metal: .3 }, RUBBER: Finish = { colour: '#0b0c0e', rough: .85, metal: 0 }, STEEL: Finish = { colour: '#a7b0b8', rough: .3, metal: .9 }, GUN: Finish = { colour: '#39424c', rough: .42, metal: .8 };
const TAIL: Finish = { colour: '#ff1f12', rough: .4, glow: 5 }, HEAD: Finish = { colour: '#dff0ff', rough: .3, glow: 5 }, JET: Finish = { colour: '#7fd8ff', rough: .4, glow: 4 };

function part(g: THREE.BufferGeometry, f: Finish, x = 0, y = 0, z = 0) {
  g = g.index ? g.toNonIndexed() : g; g.translate(x, y, z);
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
  const n = g.attributes.position.count, c = new THREE.Color(f.colour), colour = new Float32Array(n * 3), mat = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { colour.set([c.r, c.g, c.b], i * 3); mat.set([f.paint ?? 0, f.rough ?? .5, f.metal ?? 0, f.glow ?? 0], i * 4); }
  g.setAttribute('color', new THREE.BufferAttribute(colour, 3)); g.setAttribute('aMat', new THREE.BufferAttribute(mat, 4));
  return g;
}
const join = (list: THREE.BufferGeometry[]) => { const g = mergeGeometries(list); list.forEach((x) => x.dispose()); return g; };
const box = (w: number, h: number, d: number, r = .03) => new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
const bar = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

/** A smooth shell drawn through slices: [z, middle y, half width, half height, squareness, middle x]. */
type Slice = [number, number, number, number, number, number?];
function hull(slices: Slice[], around = 22) {
  // Extra slices between the given ones, on a curve, so highlights run smoothly along the body.
  const curve = (a: number, b: number, c: number, d: number, t: number) => b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  const full: number[][] = [], steps = 3, at = (i: number) => { const s = slices[Math.min(slices.length - 1, Math.max(0, i))]; return [s[0], s[1], s[2], s[3], s[4], s[5] ?? 0]; };
  for (let i = 0; i < slices.length - 1; i++) for (let k = 0; k < steps; k++) full.push(at(i).map((v, j) => { const w = curve(at(i - 1)[j], v, at(i + 1)[j], at(i + 2)[j], k / steps); return j === 0 ? v + (at(i + 1)[0] - v) * k / steps : j === 2 || j === 3 ? Math.max(.004, w) : w; }));
  full.push(at(slices.length - 1));
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  full.forEach(([z, y, w, h, n, x], i) => { for (let k = 0; k <= around; k++) { const a = k / around * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); pos.push(x + w * Math.sign(c) * Math.abs(c) ** (2 / n), y + h * Math.sign(s) * Math.abs(s) ** (2 / n), z); uv.push(k / around, i / (full.length - 1)); } });
  for (let i = 0; i < full.length - 1; i++) for (let k = 0; k < around; k++) { const a = i * (around + 1) + k, b = a + around + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
  for (const [end, flip] of [[0, true], [full.length - 1, false]] as const) {
    const start = pos.length / 3, [z, y, , , , x] = full[end]; pos.push(x, y, z); uv.push(.5, .5);
    for (let k = 0; k <= around; k++) { const from = (end * (around + 1) + k) * 3; pos.push(pos[from], pos[from + 1], pos[from + 2]); uv.push(.5, .5); }
    for (let k = 1; k <= around; k++) index.push(start, ...(flip ? [start + k + 1, start + k] : [start + k, start + k + 1]));
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals();
  // The seam's two edges share a direction, or a line would show along the side.
  const nor = g.attributes.normal; for (let i = 0; i < full.length; i++) { const a = i * (around + 1), b = a + around, v = new THREE.Vector3(nor.getX(a) + nor.getX(b), nor.getY(a) + nor.getY(b), nor.getZ(a) + nor.getZ(b)).normalize(); nor.setXYZ(a, v.x, v.y, v.z); nor.setXYZ(b, v.x, v.y, v.z); }
  return g;
}
/** A hull lying across the car instead of along it. */
const across = (s: Slice[]) => hull(s, 14).rotateY(Math.PI / 2);
const both = (f: (d: number) => THREE.BufferGeometry[]) => [...f(-1), ...f(1)];

/** The wheel turns on x. Its glowing ring makes the spin easy to see. */
export function wheel() {
  const tyre = new THREE.LatheGeometry([[.24, -.15], [.35, -.16], [.4, -.12], [.41, 0], [.4, .12], [.35, .16], [.24, .15]].map(([x, y]) => new THREE.Vector2(x, y)), 26).rotateZ(Math.PI / 2);
  const spokes = Array.from({ length: 5 }, (_, i) => part(box(.27, .09, .5, .02).rotateX(i * Math.PI / 5), STEEL));
  return join([part(tyre, RUBBER), ...spokes, part(new THREE.CylinderGeometry(.25, .25, .1, 20).rotateZ(Math.PI / 2), BLACK), ...both((d) => [part(new THREE.TorusGeometry(.262, .012, 5, 28, Math.PI * 1.55).rotateY(Math.PI / 2), { ...JET, glow: 3 }, d * .155)])]);
}
/** The player's car: a low endurance racer with separate wheel arches and a wide wing. Wheels are drawn separately. */
export function hero() {
  return join([
    part(hull([[-2.2, .3, .5, .05, 3], [-2.05, .32, .74, .1, 3.4], [-1.5, .38, .8, .17, 3.6], [-.8, .43, .72, .21, 3.4], [.1, .45, .74, .24, 3.6], [1, .5, .8, .27, 3.6], [1.75, .55, .82, .25, 3.6], [2.1, .58, .78, .18, 4]]), BODY),
    part(hull([[-1.15, .55, .34, .02, 2.4], [-.65, .7, .47, .16, 2.4], [-.05, .8, .5, .25, 2.5], [.6, .8, .45, .22, 2.4], [1.3, .74, .27, .13, 2.2], [1.95, .7, .1, .05, 2]]), GLASS),
    part(hull([[-.1, 1.035, .2, .012, 2.4], [.3, 1.03, .24, .03, 2.4], [.9, .96, .18, .03, 2.4], [1.95, .78, .05, .02, 2]], 12), BODY),
    ...both((d) => [
      part(hull([[-2.12, .36, .06, .08, 2.6], [-1.85, .47, .17, .24, 2.8], [-1.35, .54, .2, .34, 2.8], [-.85, .46, .17, .25, 2.8], [-.45, .36, .05, .1, 2.6]], 16), BODY, d * .8),
      part(hull([[.45, .42, .06, .13, 2.6], [.9, .54, .19, .32, 2.8], [1.4, .6, .21, .38, 2.8], [1.9, .6, .19, .28, 2.8], [2.18, .6, .12, .13, 2.6]], 16), BODY, d * .8),
      part(box(.12, .1, 1.7), BLACK, d * .86, .2, 0), part(bar(.02, .025, 1.5), { ...JET, glow: 2.6 }, d * .925, .21, 0),
      part(box(.3, .035, .1), HEAD, d * .74, .5, -1.98), part(box(.2, .025, .08), HEAD, d * .68, .41, -2.12),
      part(box(.05, .42, .34), BLACK, d * .5, .96, 1.86), part(box(.03, .28, .62), BLACK, d * 1, 1.14, 1.98),
      part(new THREE.CylinderGeometry(.15, .17, .3, 18).rotateX(Math.PI / 2), STEEL, d * .36, .46, 2.1), part(new THREE.CircleGeometry(.12, 18), { ...JET, glow: 6 }, d * .36, .46, 2.262),
      part(box(.2, .06, .12), BLACK, d * .66, .88, -.5), part(box(.36, .12, .5), BLACK, d * .56, .52, .62),
    ]),
    part(across([[-1, 1.18, .2, .018, 2.5, -1.98], [0, 1.2, .26, .026, 2.5, -1.98], [1, 1.18, .2, .018, 2.5, -1.98]]), BLACK),
    part(bar(1.5, .035, .03), TAIL, 0, .7, 2.16), part(box(1.5, .2, .3), BLACK, 0, .24, 2.02), ...[-.5, -.25, 0, .25, .5].map((x) => part(bar(.02, .17, .36), GUN, x, .22, 2.08)),
    part(box(1.7, .04, .5), BLACK, 0, .17, -2.02),
  ]);
}
/** The spaceship: a needle nose, swept wings and two large engines. */
export function ship() {
  return join([
    part(hull([[-2.9, .42, .03, .03, 2], [-2.2, .45, .16, .1, 2.2], [-1.2, .5, .36, .2, 2.5], [-.2, .54, .52, .28, 2.8], [.9, .56, .5, .28, 3], [1.7, .56, .36, .22, 3]]), { ...BODY, colour: '#e9eef2', paint: 0 }),
    part(hull([[-1.55, .62, .1, .02, 2.2], [-1, .72, .22, .12, 2.2], [-.35, .8, .25, .16, 2.3], [.4, .82, .16, .09, 2.2]], 16), GLASS),
    part(box(.1, .04, 2.2), { ...BODY, colour: '#ff5638', paint: 0 }, 0, .83, .75),
    ...both((d) => [
      part(across([[0, .5, .85, .09, 2.4, -.5], [.9, .47, .55, .05, 2.4, -.95], [1.75, .4, .24, .025, 2.4, -1.45]]).scale(d, 1, 1), { ...BODY, colour: '#e9eef2', paint: 0 }, d * .35),
      part(hull([[-.35, .55, .16, .16, 2.2], [.1, .56, .27, .27, 2.4], [1.1, .56, .3, .3, 2.5], [1.95, .56, .24, .24, 2.4]], 20), GUN, d * .62),
      part(hull([[-.05, .72, .16, .16, 2.4], [.7, .74, .22, .19, 2.4], [1.5, .72, .14, .14, 2.4]], 14), { ...BODY, colour: '#ff5638', paint: 0 }, d * .62),
      part(new THREE.CircleGeometry(.2, 22), { ...JET, glow: 7 }, d * .62, .56, 1.965),
      part(hull([[.95, .55, .03, .1, 2.4], [1.4, .62, .035, .3, 2.6], [1.95, .74, .025, .3, 2.6]], 10), { ...BODY, colour: '#ff5638', paint: 0 }, d * 2.1),
      part(bar(.03, .03, .9), { ...JET, glow: 4 }, d * 2.13, .42, 1.35),
    ]),
  ].map((g) => { if (g.boundingBox === null) g.computeBoundingBox(); return g; }));
}
const wheels = (x: number, zs: number[], r: number) => zs.flatMap((z) => both((d) => [part(new THREE.CylinderGeometry(r, r, .26, 18).rotateZ(Math.PI / 2), RUBBER, d * x, r, z), part(new THREE.CylinderGeometry(r * .6, r * .6, .28, 12).rotateZ(Math.PI / 2), STEEL, d * x, r, z)]));
/** Traffic. These are built around their own middle, because they tumble. */
export function coupe() {
  return join([
    part(hull([[-2.1, .44, .7, .12, 3.4], [-1.9, .5, .9, .2, 3.8], [-1, .56, .96, .26, 4], [.4, .6, .96, .3, 4], [1.6, .62, .95, .28, 4], [2.08, .6, .82, .2, 4]]), BODY),
    part(hull([[-1.05, .8, .66, .03, 3], [-.5, 1, .7, .2, 3], [.2, 1.12, .7, .28, 3.1], [.9, 1.06, .67, .23, 3], [1.75, .86, .6, .04, 3]]), GLASS), part(hull([[-.35, 1.32, .5, .02, 3], [.2, 1.4, .56, .025, 3], [.95, 1.27, .5, .02, 3]], 14), BODY),
    ...wheels(.84, [-1.3, 1.32], .37), part(bar(1.6, .05, .05), TAIL, 0, .74, 2.05), part(box(1.4, .2, .16), BLACK, 0, .36, 2.04), ...both((d) => [part(box(.34, .07, .1), HEAD, d * .66, .58, -1.99)]),
  ]).translate(0, -.75, 0);
}
export function van() {
  return join([
    part(hull([[-2.1, .5, .78, .24, 4], [-1.9, .66, .92, .42, 4.4], [-1.2, .84, .96, .62, 5], [.4, .9, .97, .68, 6], [1.8, .9, .97, .68, 6], [2.08, .88, .92, .62, 6]]), BODY),
    part(hull([[-1.95, .86, .6, .04, 3.4], [-1.5, 1.1, .84, .2, 4], [-.9, 1.18, .97, .2, 5], [-.5, 1.18, .975, .18, 5]], 18), GLASS), part(box(1.98, .1, 2.2), BLACK, 0, .62, .75), part(bar(1.99, .03, 2.1), { colour: '#ffd9a0', glow: 1.6 }, 0, 1.38, .75),
    ...wheels(.84, [-1.25, 1.3], .37), ...both((d) => [part(bar(.09, .5, .05), TAIL, d * .8, 1.05, 2.08), part(box(.3, .08, .1), HEAD, d * .66, .6, -2.02)]), part(box(1.5, .9, .04), GUN, 0, .95, 2.08),
  ]).translate(0, -.75, 0);
}
export function tanker() {
  const tank = (z: number) => part(new THREE.TorusGeometry(1.06, .035, 6, 30), GUN, 0, 1.5, z);
  return join([
    part(new THREE.CapsuleGeometry(1.03, 5, 8, 30).rotateX(Math.PI / 2), { colour: '#dfe3e4', rough: .2, metal: .85 }, 0, 1.5, 1.05), ...[-1.2, .2, 1.8, 3.4].map(tank), ...both((d) => [part(box(.05, .3, 5), { colour: '#ff8a1f', rough: .4, glow: 1.2 }, d * 1.03, 1.45, 1.05)]),
    part(hull([[-4.6, 1.05, .9, .55, 4.5], [-4.35, 1.3, 1.12, .85, 5], [-3.4, 1.45, 1.18, 1, 6], [-2.6, 1.45, 1.15, .98, 6]]), { ...BODY, paint: 0, colour: '#d8492a' }), part(hull([[-4.62, 1.75, .8, .16, 4], [-4.3, 1.85, 1.1, .26, 5], [-3.6, 1.85, 1.2, .24, 6]], 18), GLASS),
    part(box(2.1, .24, 8.2), BLACK, 0, .5, .3), ...wheels(1.02, [-3.6, 1.9, 2.9, 3.9], .46), part(bar(2, .09, .06), TAIL, 0, .74, 4.56), ...both((d) => [part(box(.4, .12, .1), HEAD, d * .8, .82, -4.58)]), part(box(1.2, .5, .06), { colour: '#ffb020', rough: .5, glow: .5 }, 0, 1.2, 4.6),
  ]).translate(0, -1.3, 0);
}
/** Things to smash. */
export function block() {
  return join([part(box(2.4, 1.4, .8, .07), { ...BODY, rough: .42, metal: .25 }), ...both((d) => [part(box(2.1, 1.06, .08, .03), { ...BODY, colour: '#b9b9b9', rough: .5, metal: .3 }, 0, 0, d * .42), part(bar(1.5, .06, .03), { colour: '#ffffff', paint: 1, glow: 2.2 }, 0, -.36, d * .47), part(box(.2, 1.44, .96, .04), GUN, d * 1.12), part(box(.5, .16, .06), GUN, d * .62, .34, .45)])]);
}
export function crate() {
  const rim = [-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [part(box(1.72, .16, .16, .03), GUN, 0, a * .78, b * .78), part(box(.16, 1.72, .16, .03), GUN, a * .78, 0, b * .78), part(box(.16, .16, 1.72, .03), GUN, a * .78, b * .78, 0)]));
  return join([part(box(1.56, 1.56, 1.56, .05), { ...BODY, rough: .5, metal: .2 }), ...rim, part(box(1, 1, 1.63, .04), { ...BODY, colour: '#a2a2a2', rough: .55, metal: .2 }), part(bar(.6, .05, 1.67), { colour: '#ffffff', paint: 1, glow: 2.4 })]);
}
export function pylon() {
  return join([part(new THREE.CylinderGeometry(.3, .4, 4.8, 12), GUN), part(new THREE.CylinderGeometry(.5, .56, .3, 12), BLACK, 0, -2.25), ...[-1.2, 0, 1.2].map((y) => part(new THREE.CylinderGeometry(.39, .39, .34, 14), { colour: '#ffffff', paint: 1, glow: 3 }, 0, y)), part(new THREE.SphereGeometry(.3, 14, 8), { colour: '#ffffff', paint: 1, glow: 5 }, 0, 2.4)]);
}
export function ramp() {   // slopes up away from the player: 4.4 wide, 2.2 high, 9 long
  const wedge = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-4.5, 0), new THREE.Vector2(4.5, 0), new THREE.Vector2(4.5, 2.2)]), { depth: 4.4, bevelEnabled: false }).translate(0, 0, -2.2).rotateY(Math.PI / 2), slope = Math.atan2(2.2, 9);
  const on = (g: THREE.BufferGeometry, f: Finish, x: number, t: number) => part(g.rotateX(slope), f, x, (t + .5) * 2.2 + .03, -t * 9);
  return join([part(wedge, GUN), ...[-.36, -.14, .08, .3].flatMap((t) => both((d) => [on(bar(1.5, .05, .28).rotateY(d * -.55), { colour: '#ffffff', paint: 1, glow: 3 }, d * .62, t)])), ...both((d) => [on(bar(.12, .1, 9.1), { colour: '#ffffff', paint: 1, glow: 2.4 }, d * 2.12, 0)])]);
}
export function ring() {
  return join([part(new THREE.TorusGeometry(2.75, .16, 10, 60), GUN), part(new THREE.TorusGeometry(2.6, .06, 8, 60), { colour: '#ffffff', paint: 1, glow: 6 }), ...Array.from({ length: 6 }, (_, i) => part(box(.7, .34, .5).translate(0, 2.8, 0).rotateZ(i * Math.PI / 3), STEEL))]);
}
/** The road's own furniture. */
export function gantry(half: number) {
  const x = half + 1.5, top = 8.6;
  return join([...both((d) => [part(box(.5, 6.4, .7), GUN, d * x, 2.6), part(box(.42, 3.4, .6).rotateZ(d * .72), GUN, d * (x - 1), 6.9), part(bar(.06, 4.6, .1), { colour: '#ffffff', paint: 1, glow: 3 }, d * (x - .28), 2.9), part(box(1.1, .5, 1.3), BLACK, d * x, -.3)]),
    part(box(x * 2 - 3.6, .42, .6), GUN, 0, top - .5), part(box(x * 2 - 5, .22, 1.2), BLACK, 0, top - .82), part(bar(x * 2 - 6, .05, .55), { colour: '#eaf6ff', glow: 2.6 }, 0, top - .95), part(box(4, .9, .3), BLACK, 0, top + .1), part(bar(3.4, .1, .32), { colour: '#ffffff', paint: 1, glow: 3 }, 0, top + .1)]);
}
export function gate() {
  return join([part(new THREE.TorusGeometry(27, 1.5, 8, 64), GUN), part(new THREE.TorusGeometry(25.4, .14, 6, 90), { colour: '#ffffff', paint: 1, glow: 5 }), ...Array.from({ length: 12 }, (_, i) => part(box(5.5, 3.6, 5).translate(0, 27, 0).rotateZ(i * Math.PI / 6), i % 3 ? GUN : STEEL)), ...Array.from({ length: 24 }, (_, i) => part(bar(.7, .16, 5.1).translate(0, 25.3, 0).rotateZ(i * Math.PI / 12 + .1), { colour: '#ffd9a0', glow: 4 }))]);
}
/** The barrier along one edge, cut finely enough to follow the bends. */
export const rail = () => join([part(new THREE.BoxGeometry(.5, .62, 262, 1, 1, 90), GUN, 0, .25, -119), part(new THREE.BoxGeometry(.52, .07, 262, 1, 1, 90), { colour: '#ffffff', paint: 1, glow: 3.4 }, 0, .47, -119), part(new THREE.BoxGeometry(.8, 1.3, 262, 1, 1, 90), BLACK, 0, -.72, -119)]);

/** Broken pieces: a lump, and a bent sheet of bodywork. */
export function chunk() { const g = new THREE.IcosahedronGeometry(.62, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + .32 * Math.sin(p.getX(i) * 9.1 + p.getY(i) * 5.3 + p.getZ(i) * 7.7); p.setXYZ(i, Math.max(-.5, Math.min(.5, p.getX(i) * k)), Math.max(-.5, Math.min(.5, p.getY(i) * k)), Math.max(-.5, Math.min(.5, p.getZ(i) * k))); } g.computeVertexNormals(); return part(g, { ...BODY, rough: .6, metal: .2 }); }
export function sheet() { const g = new THREE.BoxGeometry(1, .06, 1, 4, 1, 4), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + .22 * Math.sin(p.getX(i) * 3 + 1) * Math.cos(p.getZ(i) * 4)); g.computeVertexNormals(); return part(g, BODY); }
/** An asteroid, pitted by layers of bumps. */
export function rock(detail: number) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new THREE.Vector3(), bump = (k: number, s: number) => Math.sin(v.x * k + s) * Math.sin(v.y * k * 1.1 + s * 2) * Math.sin(v.z * k * .9 + s * 3);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const pit = (x: number, y: number, z: number, r: number) => -.22 * Math.max(0, 1 - Math.hypot(v.x - x, v.y - y, v.z - z) / r); v.multiplyScalar(1 + bump(2.3, 1) * .3 + bump(5.1, 2) * .14 + bump(11, 4) * .05 + pit(.7, .5, .5, .6) + pit(-.6, .1, .8, .5) + pit(.1, -.8, .6, .55)); p.setXYZ(i, v.x, v.y, v.z); }
  // Smooth across the triangles, which are not joined to each other.
  const sum = new Map<string, THREE.Vector3>(), key = (i: number) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; g.computeVertexNormals(); const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) { const k = key(i); sum.set(k, (sum.get(k) ?? new THREE.Vector3()).add(v.fromBufferAttribute(n, i))); }
  for (let i = 0; i < p.count; i++) { const s = sum.get(key(i))!; v.copy(s).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return part(g, { colour: '#ffffff', paint: 1, rough: .92, metal: .1 });
}
