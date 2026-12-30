import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Breed, Spec } from './beasts';
import type { Post } from './flight';

/** Everything solid in Galehook, built in code. Vertex colours keep each piece to one draw call. */
type Paint = string | ((x: number, y: number, z: number) => string);
const C = new THREE.Color();
const hash = (n: number) => { const s = Math.sin(n * 91.7 + 47.3) * 24634.6345; return s - Math.floor(s); };
function part(g: THREE.BufferGeometry, paint: Paint, x = 0, y = 0, z = 0) {
  g = g.index ? g.toNonIndexed() : g; g.translate(x, y, z); g.computeVertexNormals();
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal'].includes(name)) g.deleteAttribute(name);
  const at = g.attributes.position, c = new Float32Array(at.count * 3);
  // One colour for each triangle, for crisp painted facets.
  for (let i = 0; i < at.count; i += 3) { const m = (f: 'getX' | 'getY' | 'getZ') => (at[f](i) + at[f](i + 1) + at[f](i + 2)) / 3; C.set(typeof paint === 'string' ? paint : paint(m('getX'), m('getY'), m('getZ'))); for (let k = 0; k < 3; k++) c.set([C.r, C.g, C.b], (i + k) * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
/** Smooth shading for round things. */
function round(g: THREE.BufferGeometry, paint: Paint, x = 0, y = 0, z = 0) { const n = (g.index ? g.toNonIndexed() : g).attributes.normal.clone(), out = part(g, paint, x, y, z); out.setAttribute('normal', n); return out; }
export const join = (list: THREE.BufferGeometry[]) => { const g = mergeGeometries(list); list.forEach((x) => x.dispose()); return g; };
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d), tube = (a: number, b: number, h: number, n = 12, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open), ball = (r: number, a = 14, b = 10) => new THREE.SphereGeometry(r, a, b);

/** Every rock stack in one piece: leaning strata, a turf cap, ledges, and a mooring post with a lantern. */
export function stacks(posts: Post[]) {
  const all: THREE.BufferGeometry[] = [], rock = ['#8d6f6a', '#a5857a', '#74605f', '#b89a86', '#675558'], turf = ['#7f9a4e', '#93ab58', '#6b8745'];
  for (const p of posts) {
    const sides = 9, rows = Math.round(p.h / 5), g = new THREE.CylinderGeometry(1, 1, p.h + 16, sides, rows, true), at = g.attributes.position, s = p.look * 60;
    for (let i = 0; i < at.count; i++) {
      const y = at.getY(i) + (p.h + 16) / 2, up = y / (p.h + 16), a = Math.atan2(at.getZ(i), at.getX(i)), k = Math.round(a / (Math.PI * 2 / sides)), ring = Math.round(up * rows);
      const ledge = hash(ring + s) > .72 ? .5 : 0, foot = (1 - up) ** 3 * 5, r = p.r * (.9 + .16 * hash(k * 3.1 + ring * 1.7 + s)) + ledge + foot - up * .4; at.setXYZ(i, Math.cos(a) * r, y - 16, Math.sin(a) * r);
    }
    all.push(part(g, (_x, y, z) => rock[Math.floor(hash(Math.floor((y + z * .18) / 3.4) + s) * rock.length)], p.x, 0, p.z));
    all.push(part(tube(p.r * .92, p.r * 1.06, 1.5, sides), (x, _y, z) => turf[Math.floor(hash(x * 3 + z * 5) * 3)], p.x, p.h - .45, p.z));
    if (p !== posts[0]) for (let i = 0; i < 7; i++) { const a = hash(i + s) * 6.28, d = p.r * (.35 + hash(i + s + 9) * .5), h = .9 + hash(i * 3 + s) * 1.5; all.push(part(new THREE.ConeGeometry(.45, h, 4), turf[i % 3], p.x + Math.cos(a) * d, p.h + h / 2 + .2, p.z + Math.sin(a) * d)); }
    for (let i = 0; i < 5; i++) { const a = hash(i * 7 + s) * 6.28, y = p.h * (.35 + hash(i + s) * .6), long = 2 + hash(i + s + 4) * 5; for (let j = 0; j < 3; j++) { const b = a + (j - 1) * .1, down = long * (.45 + hash(i * 5 + j + s) * .55); all.push(part(new THREE.ConeGeometry(.34, down, 4).rotateX(Math.PI), turf[(i + j) % 3], p.x + Math.cos(b) * p.r * .94, y - down / 2, p.z + Math.sin(b) * p.r * .94)); } }   // ivy, in tapering strands
    const lean = hash(s + 2) * 6.28, mx = p.x + Math.cos(lean) * p.r * .45, mz = p.z + Math.sin(lean) * p.r * .45;
    if (p !== posts[0]) all.push(part(tube(.16, .24, 4.4, 6), '#5b4438', mx, p.h + 2.2, mz), part(box(1.7, .16, .16), '#5b4438', mx + .6, p.h + 4.1, mz));
    if (hash(s + 5) > .55) { const r = p.r + .55, y = p.h * .62; all.push(part(new THREE.TorusGeometry(r, .34, 5, 14).rotateX(Math.PI / 2), '#c9a15a', p.x, y, p.z)); }
  }
  return join(all);
}
/** Where each stack's lantern hangs. */
export function lantern(p: Post) { const lean = hash(p.look * 60 + 2) * 6.28; return new THREE.Vector3(p.x + Math.cos(lean) * p.r * .45 + 1.3, p.h + 3.5, p.z + Math.sin(lean) * p.r * .45); }

const COATS: Record<Breed, { wall: string; band: string; roof: string; rock: string }> = {
  stilt: { wall: '#f4e9d6', band: '#e2624a', roof: '#3f4f63', rock: '#7d6a66' }, scuttle: { wall: '#eef0e2', band: '#2f8f8a', roof: '#d8963c', rock: '#6c6f6a' },
  string: { wall: '#e8503a', band: '#f6efe0', roof: '#2d3a4d', rock: '#6c6f6a' }, toller: { wall: '#c9b48a', band: '#4a4e55', roof: '#5f9a86', rock: '#5e5552' },
};
/** One tower, its foot at y = 0: banded wall, door, windows, gallery, and the posts round the lamp. The roof is left off so the lamp shows. */
function tower(h: number, r: number, k: (typeof COATS)['stilt'], bands: number, x = 0, z = 0) {
  const n = 18, body = h - r * .9, taper = .66, list: THREE.BufferGeometry[] = [];
  for (let i = 0; i < bands; i++) { const a = i / bands, b = (i + 1) / bands, ra = r * (1 - (1 - taper) * a), rb = r * (1 - (1 - taper) * b); list.push(round(tube(rb, ra, body / bands, n, true), i % 2 ? k.band : k.wall, x, body * (a + b) / 2, z)); }
  const top = r * taper; list.push(part(tube(top * 1.5, top * 1.1, r * .16, n), k.roof, x, body, z), part(new THREE.TorusGeometry(top * 1.42, r * .028, 5, 24).rotateX(Math.PI / 2), '#f0d9a0', x, body + r * .42, z));
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; list.push(part(tube(r * .02, r * .02, r * .38, 4), '#f0d9a0', x + Math.cos(a) * top * 1.42, body + r * .24, z + Math.sin(a) * top * 1.42)); }
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; list.push(part(tube(r * .035, r * .035, r * 1.25, 4), k.roof, x + Math.cos(a) * top * .84, body + r * .68, z + Math.sin(a) * top * .84)); }
  list.push(round(new THREE.ConeGeometry(top * 1.2, r * .95, n), k.roof, x, body + r * 1.75, z), part(ball(r * .13, 8, 6), '#f0c55e', x, body + r * 2.3, z), part(tube(r * .02, r * .02, r * .8, 4), '#f0c55e', x, body + r * 2.7, z));
  for (let i = 0; i < 4; i++) { const up = .18 + i * .2, a = i * 2.1, rr = r * (1 - (1 - taper) * up); list.push(part(box(r * .24, r * .36, r * .12), '#38424f', x + Math.sin(a) * rr, body * up, z + Math.cos(a) * rr).applyMatrix4(new THREE.Matrix4())); }
  return list;
}
/** The body: a slab of the headland it was built on, with whatever stood there still on it. */
export function body(breed: Breed, s: Spec) {
  const k = COATS[breed], w = s.wide, list: THREE.BufferGeometry[] = [];
  if (breed === 'string') return join([round(ball(w * .8, 16, 12), (_x, y) => (Math.abs(y) < w * .2 ? k.band : k.wall)), part(tube(w * .3, w * .62, w * .7, 8), k.roof, 0, w * .85, 0), part(new THREE.TorusGeometry(w * .82, w * .1, 6, 18).rotateX(Math.PI / 2), k.roof), part(new THREE.ConeGeometry(w * .3, w * .9, 6).rotateX(Math.PI), k.roof, 0, -w * 1.05, 0)]);
  const under = new THREE.ConeGeometry(w * 1.12, w * 1.15, 10, 3).rotateX(Math.PI), at = under.attributes.position; for (let i = 0; i < at.count; i++) { const j = .84 + hash(Math.round(Math.atan2(at.getZ(i), at.getX(i)) * 5) + Math.round(at.getY(i) * 3)) * .3; at.setX(i, at.getX(i) * j); at.setZ(i, at.getZ(i) * j); }
  list.push(part(under, (_x, y) => (hash(Math.floor(y * 1.6)) > .5 ? k.rock : '#8c7a72'), 0, -w * .57, 0), part(tube(w * 1.1, w * 1.14, w * .2, 12), (x, _y, z) => (hash(x + z * 3) > .5 ? '#84a052' : '#728f49'), 0, 0, 0));
  if (breed === 'scuttle') { list.push(...tower(s.tower, w * .5, k, 5)); for (const sx of [-1, 1]) list.push(part(box(w * .5, w * .34, w * .44), k.wall, sx * w * .68, w * .27, 0), part(new THREE.ConeGeometry(w * .42, w * .26, 4).rotateY(Math.PI / 4), k.roof, sx * w * .68, w * .57, 0)); }
  else {
    list.push(...tower(s.tower, breed === 'toller' ? w * .72 : w * .66, k, breed === 'toller' ? 9 : 7));
    list.push(part(box(w * .42, w * .34, w * .4), k.wall, w * .72, w * .26, -w * .15), part(new THREE.ConeGeometry(w * .36, w * .26, 4).rotateY(Math.PI / 4), k.band, w * .72, w * .55, -w * .15));
    if (breed === 'toller') { for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28, h = w * (.3 + hash(i) * .5); list.push(part(new THREE.ConeGeometry(w * .16, h, 5), '#77706a', Math.cos(a) * w, h / 2, Math.sin(a) * w)); } list.push(part(new THREE.TorusGeometry(w * .62, w * .07, 6, 24).rotateX(Math.PI / 2), '#c79a45', 0, s.tower * .52, 0)); }
  }
  return join(list);
}
/** The bell Old Toller swings, hung under its gallery. */
export const bell = () => join([round(new THREE.LatheGeometry([[0, 1], [.35, .96], [.52, .7], [.6, .2], [.78, -.35], [1, -.62], [.92, -.62]].map(([x, y]) => new THREE.Vector2(x, y)), 20), '#c79a45'), round(ball(.24, 10, 8), '#6b4d23', 0, -.72, 0)]);
export const lampSize = (breed: Breed, s: Spec) => (breed === 'string' ? s.wide * .55 : breed === 'scuttle' ? s.wide * .22 : breed === 'toller' ? s.wide * .34 : s.wide * .32);

/** A length of leg, one unit long from y = 0 to y = 1: a timber mast bound with iron. */
export function bone(breed: Breed) {
  const wood = breed === 'toller' ? '#4c4743' : breed === 'scuttle' ? '#4f6a68' : '#6b4a3a', iron = breed === 'toller' ? '#8f6e36' : '#c9a15a';
  return join([part(tube(.72, 1, 1, 8), wood, 0, .5, 0), ...[.12, .36, .62, .88].map((y) => part(tube(1.05, 1.1, .035, 8), iron, 0, y, 0))]);
}
export const knee = () => join([round(ball(1, 12, 9), '#8a6a3c'), part(new THREE.TorusGeometry(1.02, .16, 6, 14), '#3d3a3c')]);
export const foot = () => join([part(tube(.7, 1.3, .8, 8), '#6f625e', 0, .4, 0), ...[0, 1, 2].map((i) => part(new THREE.ConeGeometry(.42, 1.5, 5).rotateX(Math.PI / 2).translate(0, .25, 1.35).rotateY(i / 3 * 6.28), '#857672'))]);
/** A brass bolt facing +z: a big hexagonal head on a threaded shank. */
export const bolt = () => join([part(tube(1, 1, .7, 6).rotateX(Math.PI / 2), '#ffcf6a', 0, 0, .35), part(tube(1.35, 1.45, .25, 16).rotateX(Math.PI / 2), '#8a5f27', 0, 0, -.05), part(tube(.45, .45, 1.6, 8).rotateX(Math.PI / 2), '#b98a3e', 0, 0, -.8)]);
export const shutter = () => join([part(new THREE.SphereGeometry(1.7, 10, 5, 0, 6.29, 0, 1.5).rotateX(Math.PI / 2), '#48535c', 0, 0, -.1), part(new THREE.TorusGeometry(1.62, .14, 5, 16), '#2f373e')]);

export const kite = () => join([
  part(new THREE.ConeGeometry(1.5, 1.7, 4, 1, true), (x, _y, z) => (x * z > 0 ? '#ffffff' : '#d9d2c4'), 0, .85, 0), part(new THREE.ConeGeometry(1.5, 2.9, 4, 1, true).rotateX(Math.PI), (x, _y, z) => (x * z > 0 ? '#efe6d6' : '#ffffff'), 0, -1.45, 0),
  ...[0, 1, 2, 3].map((i) => part(new THREE.ConeGeometry(.3, .7, 3).rotateZ(i % 2 ? 1.57 : -1.57), '#ffffff', i % 2 ? .3 : -.3, -3.4 - i * .8, 0)), part(tube(.03, .03, 3.4, 3), '#6b5a4a', 0, -4.4, 0)]);
export const gull = (up: number) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .5, 0, 0, -.4, 1.5, up, -.1, 0, 0, -.4, 0, 0, .5, -1.5, up, -.1], 3)); g.computeVertexNormals(); return part(g, '#ffffff'); };

/** The keeper: an oilskin coat, a wide hat, boots, and a lamp on their back. Arms and legs are posed by the scene. */
export function keeper() {
  const coat = '#e9a727', dark = '#b97a18', boot = '#2c3440';
  const cloth = new THREE.LatheGeometry([[.12, .62], [.27, .56], [.33, .3], [.35, 0], [.44, -.38], [.56, -.62], [.5, -.6]].map(([x, y]) => new THREE.Vector2(x, y)), 14);
  return {
    trunk: join([round(cloth, (_x, y) => (y < -.5 ? dark : coat)), part(box(.44, .5, .26), '#4b5a52', 0, .16, -.38), part(tube(.13, .13, .3, 8), '#7a5a2c', 0, .3, -.6), part(new THREE.TorusGeometry(.35, .045, 5, 16).rotateX(Math.PI / 2), '#3a3230', 0, .02, 0)]),
    head: join([round(ball(.2, 12, 10), '#8d5f45'), round(new THREE.LatheGeometry([[0, .3], [.17, .27], [.23, .1], [.42, -.02], [.44, -.05], [.2, .02]].map(([x, y]) => new THREE.Vector2(x, y)), 14), coat, 0, .05, 0), part(box(.3, .1, .1), '#efe3cc', 0, -.14, .15)]),
    arm: join([round(new THREE.CapsuleGeometry(.1, .5, 4, 8), coat, 0, .32, 0), round(ball(.12, 8, 6), boot, 0, .68, 0), part(tube(.09, .09, .3, 8).rotateZ(1.57), '#c9a15a', 0, .5, .08)]),
    leg: join([round(new THREE.CapsuleGeometry(.11, .42, 4, 8), '#3f4a57', 0, -.28, 0), part(box(.2, .22, .34), boot, 0, -.62, .06)]),
  };
}
