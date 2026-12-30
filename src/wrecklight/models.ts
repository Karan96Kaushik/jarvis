import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * Every solid thing in the street, built in code. Each vertex carries its own colour and finish, so a whole car, with paint,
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

/** The wheel turns on x. Its spokes make the spin easy to see. */
export function wheel() {
  const tyre = new THREE.LatheGeometry([[.24, -.15], [.35, -.16], [.4, -.12], [.41, 0], [.4, .12], [.35, .16], [.24, .15]].map(([x, y]) => new THREE.Vector2(x, y)), 26).rotateZ(Math.PI / 2);
  const spokes = Array.from({ length: 5 }, (_, i) => part(box(.27, .09, .5, .02).rotateX(i * Math.PI / 5), STEEL));
  return join([part(tyre, RUBBER), ...spokes, part(new THREE.CylinderGeometry(.25, .25, .1, 20).rotateZ(Math.PI / 2), BLACK), ...both((d) => [part(new THREE.TorusGeometry(.262, .012, 5, 28).rotateY(Math.PI / 2), STEEL, d * .155)])]);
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
      part(box(.12, .1, 1.7), BLACK, d * .86, .2, 0), 
      part(box(.3, .035, .1), HEAD, d * .74, .5, -1.98), part(box(.2, .025, .08), HEAD, d * .68, .41, -2.12),
      part(box(.05, .42, .34), BLACK, d * .5, .96, 1.86), part(box(.03, .28, .62), BLACK, d * 1, 1.14, 1.98),
      part(new THREE.CylinderGeometry(.15, .17, .3, 18).rotateX(Math.PI / 2), STEEL, d * .36, .46, 2.1), part(new THREE.CircleGeometry(.12, 18), { ...GUN, colour: '#ff9a4a', glow: .5 }, d * .36, .46, 2.262),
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
/** A double-decker, with its door on the left. */
export function bus() {
  const red: Finish = { ...BODY, colour: '#c2140f', paint: 0, rough: .3, metal: .15 }, seat: Finish = { colour: '#ffdca8', rough: .5, glow: .55 }, panes = (y: number, h: number) => both((d) => Array.from({ length: 6 }, (_, i) => part(box(.04, h, 1.36), GLASS, d * 1.235, y, -3.7 + i * 1.5)));
  return join([
    part(box(2.44, 3.86, 9.9, .22), red, 0, 2.2), part(box(2.3, .3, 9.7), BLACK, 0, .34), part(bar(2.46, .07, 9.6), { colour: '#efe3c4', rough: .5 }, 0, 2.3), ...panes(1.72, .86), ...panes(3.2, .78),
    part(box(2.1, 1.05, .1), GLASS, 0, 1.68, -4.93), part(box(2.1, .84, .1), GLASS, 0, 3.2, -4.93), part(box(1.7, .32, .08), { colour: '#ffb636', rough: .5, glow: 1.1 }, 0, 2.52, -4.95), part(box(2, .7, .1), GLASS, 0, 3.2, 4.93), part(box(1.2, .5, .1), GLASS, 0, 1.8, 4.93), part(box(1.9, .05, 8.6), seat, 0, 3.95),
    ...wheels(1.05, [-3.2, 2.7], .5), ...both((d) => [part(box(.34, .2, .08), HEAD, d * .86, .82, -4.95), part(box(.16, .5, .08), TAIL, d * 1.02, 1.1, 4.95)]),
  ]).translate(0, -2.1, 0);
}

/** Which way a part of a person swings: the height it turns about, its side, whether it is a leg, and whether it is below the knee. */
function limb(g: THREE.BufferGeometry, y = 0, side = 0, leg = 0, lower = 0) { const n = g.attributes.position.count, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set([y, side, leg, lower], i * 4); g.setAttribute('aLimb', new THREE.BufferAttribute(a, 4)); return g; }
/** Someone out for a walk, 1.8 m tall, facing away. `paint` above 1 asks the surface for trousers, skin or hair. One in two wears a long coat and carries a bag. */
export function person(coat: boolean) {
  const cloth: Finish = { colour: '#ffffff', paint: 1, rough: .85 }, legs: Finish = { ...cloth, paint: 2 }, skin: Finish = { ...cloth, paint: 3, rough: .6 }, hair: Finish = { ...cloth, paint: 4, rough: .7 }, tube = (a: number, b: number, h: number) => new THREE.CylinderGeometry(a, b, h, 7);
  return join([
    ...both((d) => [
      limb(part(tube(.085, .068, .46), legs, d * .095, -.22), -.02, d, 1), limb(part(new THREE.SphereGeometry(.07, 7, 5), legs, d * .095, -.44), -.02, d, 1), limb(part(tube(.066, .048, .4), legs, d * .095, -.64), -.02, d, 1, 1), limb(part(bar(.1, .09, .27), RUBBER, d * .095, -.855, -.045), -.02, d, 1, 1),
      limb(part(tube(.058, .048, .3).rotateZ(d * .1), cloth, d * .225, .37), .5, d), limb(part(new THREE.SphereGeometry(.068, 7, 5), cloth, d * .205, .5), .5, d), limb(part(tube(.044, .036, .28).rotateX(.22), coat ? cloth : skin, d * .243, .1, -.03), .5, d), limb(part(new THREE.SphereGeometry(.046, 6, 5), skin, d * .245, -.055, -.065), .5, d),
    ]),
    limb(part(new THREE.CapsuleGeometry(.155, .3, 3, 10).scale(1.12, 1, .74), cloth, 0, .27)), limb(part(new THREE.SphereGeometry(.15, 10, 6).scale(1.08, .8, .82), coat ? cloth : legs, 0, .01)),
    ...(coat ? [limb(part(new THREE.CylinderGeometry(.15, .225, .52, 14, 1, true).scale(1.06, 1, .84), cloth, 0, -.2)), limb(part(bar(.1, .24, .3), { colour: '#5a3320', rough: .55 }, .27, -.02)), limb(part(bar(.02, .66, .03).rotateZ(.52), { colour: '#3c2216', rough: .6 }, .1, .32, -.115))] : []),
    limb(part(tube(.05, .056, .12), skin, 0, .565)), limb(part(new THREE.SphereGeometry(.112, 12, 8).scale(.86, 1.12, .96), skin, 0, .71)), limb(part(new THREE.SphereGeometry(.123, 12, 6, 0, Math.PI * 2, 0, Math.PI * .56).scale(.9, 1.1, 1).rotateX(.42), hair, 0, .725, .008)),
    ...(coat ? [limb(part(new THREE.CapsuleGeometry(.085, .16, 4, 10).scale(1.15, 1, .6), hair, 0, .62, .07))] : []),
  ]);
}

const LEAF: Finish = { colour: '#4d6b24', rough: .9 }, WOOD: Finish = { colour: '#6e4a2c', rough: .75 }, IRON: Finish = { colour: '#1c2422', rough: .5, metal: .5 }, WHITE: Finish = { colour: '#e9e4d8', rough: .6 }, RED: Finish = { colour: '#c0170f', rough: .35, metal: .1 };
/** Street furniture. Everything is built around its own middle, because it can be knocked over. */
export function lamp() {
  return join([part(new THREE.CylinderGeometry(.06, .09, 6.6, 10), IRON, 0, -.1), part(new THREE.CylinderGeometry(.14, .18, .9, 10), IRON, 0, -2.95), part(new THREE.CylinderGeometry(.035, .05, 1.7, 8).rotateZ(Math.PI / 2 - .2), IRON, -.78, 3.28), part(box(.8, .12, .3, .05), IRON, -1.7, 3.46), part(box(.62, .04, .2, .02), { colour: '#ffd9a0', glow: 4 }, -1.7, 3.39)]);
}
export function tree() {
  const v = new THREE.Vector3(), ball = (r: number, x: number, y: number, z: number, colour: string) => {
    const g = new THREE.IcosahedronGeometry(r, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + .16 * Math.sin(v.x * 5.1 + x * 9) * Math.sin(v.y * 6.3 + 1) + .11 * Math.sin(v.z * 11 + v.x * 8) + .06 * Math.sin(v.y * 19 + v.z * 17); p.setXYZ(i, v.x * k, v.y * k, v.z * k); }
    return part(g, { ...LEAF, colour }, x, y, z);
  };
  return join([part(new THREE.CylinderGeometry(.08, .15, 2.8, 9), { ...WOOD, colour: '#4b3a2b' }, 0, -1.3), part(new THREE.CylinderGeometry(.03, .07, 1.3, 6).rotateZ(.6), { ...WOOD, colour: '#4b3a2b' }, -.36, .3), ball(1.15, 0, 1.25, 0, '#52702a'), ball(.85, .75, .85, .3, '#476422'), ball(.8, -.72, .95, -.25, '#5d7c30'), ball(.72, .1, 2.05, -.2, '#688636'), ball(.62, -.2, .7, .75, '#3f5a1e')]);
}
export function post() { return join([part(new THREE.CylinderGeometry(.27, .27, 1.3, 20), RED, 0, .02), part(new THREE.CylinderGeometry(.3, .31, .2, 20), BLACK, 0, -.7), part(new THREE.CylinderGeometry(.31, .31, .06, 20), RED, 0, .66), part(new THREE.SphereGeometry(.3, 18, 6, 0, 6.3, 0, 1.5).scale(1, .4, 1), RED, 0, .68), part(box(.3, .05, .06), BLACK, 0, .45, .26), part(box(.24, .3, .04), WHITE, 0, .1, .265)]); }
export function bin() { return join([part(new THREE.CylinderGeometry(.29, .25, .86, 16), IRON, 0, -.06), part(new THREE.CylinderGeometry(.32, .32, .07, 16), GUN, 0, .4), part(new THREE.CylinderGeometry(.2, .2, .02, 16), BLACK, 0, .45)]); }
export function bench() { return join([...[-.2, -.02, .16].map((x) => part(box(.13, .05, 1.76), WOOD, x, .02)), ...[.2, .38].map((y) => part(box(.05, .13, 1.76), WOOD, .27, y)), ...[-.68, .68].flatMap((z) => [part(box(.5, .05, .06), IRON, 0, -.03, z), part(box(.05, .42, .06), IRON, -.2, -.24, z), part(box(.05, .9, .06), IRON, .29, 0, z)])]); }
export function cone() { return join([part(new THREE.CylinderGeometry(.035, .17, .66, 14), { colour: '#ff4e0d', rough: .5, glow: .12 }, 0, .02), part(new THREE.CylinderGeometry(.085, .125, .18, 14), WHITE, 0, .08), part(box(.42, .05, .42), { colour: '#e2430b', rough: .6 }, 0, -.33)]); }
export function barrier() { return join([part(box(2.2, .3, .06), WHITE, 0, .28), part(box(2.2, .22, .06), WHITE, 0, -.12), ...[-.88, -.44, 0, .44, .88].map((x) => part(bar(.24, .3, .07), RED, x, .28)), ...both((d) => [part(box(.06, .96, .06), GUN, d * .9, 0), part(box(.08, .06, .5), BLACK, d * .9, -.47), part(new THREE.SphereGeometry(.07, 10, 8), { colour: '#ffa01c', glow: 4 }, d * .9, .53)])]); }
export function table() { return join([part(new THREE.CylinderGeometry(.42, .42, .04, 20), WOOD, 0, .25), part(new THREE.CylinderGeometry(.03, .03, .7, 8), IRON, 0, -.1), part(new THREE.CylinderGeometry(.22, .24, .04, 16), IRON, 0, -.47), part(new THREE.CylinderGeometry(.04, .03, .09, 10), WHITE, .14, .31, .1), part(new THREE.CylinderGeometry(.04, .03, .09, 10), WHITE, -.16, .31, -.08), ...both((d) => [part(box(.38, .04, .38), { colour: '#ffffff', paint: 1, rough: .7 }, d * .68, -.03), part(box(.04, .46, .36), { colour: '#ffffff', paint: 1, rough: .7 }, d * .87, .22), part(new THREE.CylinderGeometry(.02, .02, .46, 6), IRON, d * .68, -.26)])]); }
const GOODS = ['#d23a22', '#e8a52a', '#2f7fa8', '#e9e0cc', '#5e9a3c', '#8a4a9c', '#e06a2c', '#2c5a7a'];
export function shelf() {
  const goods = [-.62, -.02, .56].flatMap((y, j) => both((d) => Array.from({ length: 9 }, (_, i) => { const h = .26 + ((i * 7 + j * 3) % 5) * .035; return part(bar(.26, h, .24), { colour: GOODS[(i * 3 + j * 5 + (d > 0 ? 2 : 0)) % 8], rough: .6 }, d * .19, y + h / 2, -1.24 + i * .31); })));
  return join([part(box(.06, 1.96, 2.96), WHITE), ...[-.98, -.64, -.04, .54].map((y) => part(box(.82, .04, 2.96), WOOD, 0, y)), ...[-1.47, 1.47].map((z) => part(box(.84, 1.98, .05), WOOD, 0, 0, z)), ...goods]);
}
/** A market stall: a striped cloth over crates of fruit. */
export function stall() {
  const fruit = ['#e0561b', '#c9261c', '#7fa52a', '#e8b423'], heap = (x: number, c: string) => [part(box(.54, .22, .74), WOOD, x, -.28, .3), ...Array.from({ length: 12 }, (_, i) => part(new THREE.SphereGeometry(.09, 5, 3), { colour: c, rough: .5 }, x - .18 + (i % 4) * .12, -.13 + (i % 3) * .02, .06 + Math.floor(i / 4) * .22))];
  return join([part(box(2.4, .1, 1.2), WOOD, 0, -.44, .1), part(box(2.3, .74, .06), { colour: '#ffffff', paint: 1, rough: .85 }, 0, -.84, .62), ...both((d) => [-.75, .75].map((z) => part(bar(.06, 2.4, .06), WOOD, d * 1.17, 0, z))), ...Array.from({ length: 9 }, (_, i) => part(bar(.272, .04, 1.9).rotateX(.2), i % 2 ? WHITE : { colour: '#ffffff', paint: 1, rough: .85 }, -1.09 + i * .272, 1.16)), ...Array.from({ length: 9 }, (_, i) => part(bar(.272, .22, .03), i % 2 ? WHITE : { colour: '#ffffff', paint: 1, rough: .85 }, -1.09 + i * .272, .87, .94)), ...fruit.flatMap((c, i) => heap(-.87 + i * .58, c))]);
}

/** The same things with a tenth of the detail, for when they are too far away to tell. */
export const PLAIN = {
  person(coat: boolean) {
    const cloth: Finish = { colour: '#ffffff', paint: 1, rough: .85 }, skin: Finish = { ...cloth, paint: 3 }, hair: Finish = { ...cloth, paint: 4 }, tube = (a: number, b: number, h: number) => new THREE.CylinderGeometry(a, b, h, 5, 1, true);
    return join([
      ...both((d) => [limb(part(tube(.085, .066, .46), { ...cloth, paint: 2 }, d * .095, -.22), -.02, d, 1), limb(part(tube(.064, .052, .46), { ...cloth, paint: 2 }, d * .095, -.67), -.02, d, 1, 1), limb(part(tube(.058, .044, .52), cloth, d * .23, .26), .5, d)]),
      limb(part(new THREE.CylinderGeometry(.16, coat ? .23 : .15, coat ? 1 : .6, 7).scale(1.1, 1, .78), cloth, 0, coat ? .04 : .25)), limb(part(new THREE.SphereGeometry(.115, 6, 4).scale(.9, 1.12, 1), skin, 0, .7)), limb(part(new THREE.SphereGeometry(.127, 6, 3, 0, Math.PI * 2, 0, Math.PI * .56).scale(.92, 1.12, 1).rotateX(.42), hair, 0, .72, .008)),
    ]);
  },
  tree: () => join([part(new THREE.CylinderGeometry(.08, .15, 2.8, 5, 1, true), { ...WOOD, colour: '#4b3a2b' }, 0, -1.3), ...([[1.2, 0, 1.25, 0, '#52702a'], [.92, .7, .95, .2, '#476422'], [.88, -.7, 1, -.2, '#5d7c30'], [.75, 0, 2.05, -.1, '#688636']] as const).map(([r, x, y, z, colour]) => part(new THREE.IcosahedronGeometry(r, 1), { ...LEAF, colour }, x, y, z))]),
  lamp: () => join([part(new THREE.CylinderGeometry(.06, .1, 6.8, 5, 1, true), IRON), part(bar(1.7, .08, .08), IRON, -.85, 3.36), part(bar(.8, .1, .3), IRON, -1.7, 3.46), part(bar(.62, .04, .2), { colour: '#ffd9a0', glow: 4 }, -1.7, 3.39)]),
  bench: () => join([part(bar(.5, .05, 1.76), WOOD, 0, .02), part(bar(.05, .32, 1.76), WOOD, .27, .29), part(bar(.4, .42, .06), IRON, 0, -.22, -.68), part(bar(.4, .42, .06), IRON, 0, -.22, .68)]),
  table: () => join([part(new THREE.CylinderGeometry(.42, .42, .05, 8), WOOD, 0, .25), part(bar(.06, .7, .06), IRON, 0, -.1), ...both((d) => [part(bar(.38, .5, .38), { colour: '#ffffff', paint: 1, rough: .7 }, d * .68, -.24), part(bar(.04, .46, .36), { colour: '#ffffff', paint: 1, rough: .7 }, d * .87, .22)])]),
  shelf: () => join([part(bar(.84, .1, 2.96), WOOD, 0, -.95), part(bar(.84, 1.98, .05), WOOD, 0, 0, -1.47), part(bar(.84, 1.98, .05), WOOD, 0, 0, 1.47), part(bar(.06, 1.96, 2.96), WHITE), ...[-.45, .15, .75].flatMap((y, j) => [-1.08, -.36, .36, 1.08].map((z, i) => part(bar(.62, .34, .66), { colour: GOODS[(i * 3 + j * 5) % 8], rough: .6 }, 0, y, z)))]),
  stall: () => join([part(bar(2.4, .3, 1.2), WOOD, 0, -.36, .1), part(bar(2.3, .74, .06), { colour: '#ffffff', paint: 1, rough: .85 }, 0, -.84, .62), ...both((d) => [part(bar(.06, 2.4, .06), WOOD, d * 1.17, 0, .75)]), ...Array.from({ length: 9 }, (_, i) => part(bar(.272, .04, 1.9).rotateX(.2), i % 2 ? WHITE : { colour: '#ffffff', paint: 1, rough: .85 }, -1.09 + i * .272, 1.16)), ...['#e0561b', '#c9261c', '#7fa52a', '#e8b423'].map((colour, i) => part(bar(.46, .12, .62), { colour, rough: .5 }, -.87 + i * .58, -.17, .28))]),
};

/** The frame round a shop window, 2.72 m wide and 4.4 m high, and the glass in it. */
export const frame = () => join([...both((d) => [part(bar(.09, 4.4, .13), IRON, d * 1.32)]), part(bar(2.72, .4, .14), IRON, 0, -2), part(bar(2.72, .1, .13), IRON, 0, 2.15), part(bar(2.72, .06, .11), IRON, 0, .95)]);
export const pane = () => new THREE.PlaneGeometry(2.6, 4).translate(0, .1, 0);
/** One metre each way, standing on the ground: a building, a floor, a garden, or a block of plain stone. */
export const block = () => new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0);
/** A pitched roof, one metre each way. The ridge runs along the street. */
export function gable() { return part(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-.5, 0), new THREE.Vector2(.5, 0), new THREE.Vector2(0, 1)]), { depth: 1, bevelEnabled: false }).translate(0, 0, -.5), { colour: '#4a4744', rough: .85 }); }
/** The market hall over the street: iron arches 26 m wide and 34 m long. The glass between them is separate. */
export function hall() {
  const w = 12.7, rise = 6, base = 4.5, bow = (r: number, t: number) => new THREE.TorusGeometry(r, t, 5, 28, Math.PI).scale(1, rise / w, 1), at = (a: number) => [Math.cos(a) * w, Math.sin(a) * rise + base] as const, green: Finish = { colour: '#24463c', rough: .45, metal: .4 }, brick: Finish = { colour: '#8a4f3c', rough: .9 };
  return join([
    ...Array.from({ length: 9 }, (_, i) => part(bow(w, i % 8 ? .11 : .24), green, 0, base, -16.8 + i * 4.2)), ...Array.from({ length: 9 }, (_, i) => both((d) => [part(new THREE.CylinderGeometry(.11, .14, base, 10), green, d * (w - .15), base / 2, -16.8 + i * 4.2)])).flat(),
    ...Array.from({ length: 11 }, (_, i) => { const [x, y] = at((i + 1) / 12 * Math.PI); return part(bar(.09, .09, 33.6), green, x, y); }), ...both((d) => [part(bar(.3, .34, 34), green, d * w, base)]),
    ...both((d) => [part(bar(26, .44, .4), green, 0, base + .1, d * 16.9), part(box(1.1, 6.6, 1), brick, -13, 3.3, d * 16.9), part(box(1.1, 6.6, 1), brick, 13, 3.3, d * 16.9), part(box(1.4, .3, 1.3), WHITE, -13, 6.7, d * 16.9), part(box(1.4, .3, 1.3), WHITE, 13, 6.7, d * 16.9), ...Array.from({ length: 9 }, (_, i) => { const a = (i + 1) / 10 * Math.PI, [x, y] = at(a), h = y - base; return part(bar(.07, h, .1), green, x, base + h / 2, d * 16.9); })]),
    ...[-12.6, -4.2, 4.2, 12.6].flatMap((z) => [-6, 0, 6].flatMap((x) => { const y = base + rise * Math.sqrt(1 - (x / w) ** 2); return [part(bar(.03, y - 5.6, .03), IRON, x, (y + 5.6) / 2, z), part(new THREE.SphereGeometry(.26, 10, 7), { colour: '#ffdba6', glow: 3.2 }, x, 5.5, z)]; })),
  ]);
}
export const vault = () => new THREE.CylinderGeometry(12.7, 12.7, 33.6, 36, 8, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).scale(1, 6 / 12.7, 1).translate(0, 4.5, 0);

/** Broken pieces: a lump, and a bent sheet of bodywork. */
export function chunk() { const g = new THREE.IcosahedronGeometry(.62, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + .32 * Math.sin(p.getX(i) * 9.1 + p.getY(i) * 5.3 + p.getZ(i) * 7.7); p.setXYZ(i, Math.max(-.5, Math.min(.5, p.getX(i) * k)), Math.max(-.5, Math.min(.5, p.getY(i) * k)), Math.max(-.5, Math.min(.5, p.getZ(i) * k))); } g.computeVertexNormals(); return part(g, { ...BODY, rough: .6, metal: .2 }); }
export function sheet() { const g = new THREE.BoxGeometry(1, .06, 1, 4, 1, 4), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + .22 * Math.sin(p.getX(i) * 3 + 1) * Math.cos(p.getZ(i) * 4)); g.computeVertexNormals(); return part(g, BODY); }
/** A splinter of glass. */
export function sliver() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.3, 0, .5, -.2, 0, -.1, .6, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, .5, 1], 2)); g.computeVertexNormals(); return part(g, { colour: '#a8cdcb', rough: .05, metal: .6 }); }
