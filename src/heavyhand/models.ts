import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { floor } from './fight';

/** Everything solid in Heavyhand, built in code. Colours sit on the corners, so each thing is one shape and one draw call. */
type Paint = string | ((x: number, y: number, z: number) => string);
const C = new THREE.Color();
export const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const wave = (x: number, y: number, z: number, s: number) => Math.sin(x * 2.1 + s) * Math.cos(y * 1.7 + s * 2.3) + Math.sin(z * 2.6 + s * .7 + y) * .7 + Math.sin(x * 5.3 + z * 4.1 + s * 3) * .35 + Math.cos(y * 6.1 - x * 3.2 + s) * .3;
function part(g: THREE.BufferGeometry, paint: Paint, x = 0, y = 0, z = 0) {
  g = g.index ? g.toNonIndexed() : g; g.translate(x, y, z);
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal'].includes(name)) g.deleteAttribute(name);
  const at = g.attributes.position, c = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) { C.set(typeof paint === 'string' ? paint : paint(at.getX(i), at.getY(i), at.getZ(i))); c.set([C.r, C.g, C.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
const join = (list: THREE.BufferGeometry[]) => { const g = mergeGeometries(list); list.forEach((x) => x.dispose()); return g; };
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d), tube = (a: number, b: number, h: number, n = 10) => new THREE.CylinderGeometry(a, b, h, n);
/** A smooth, uneven ball, one unit in radius. */
function blob(detail: number, rough: number, seed: number) {
  const raw = new THREE.IcosahedronGeometry(1, detail); raw.deleteAttribute('uv'); raw.deleteAttribute('normal'); const g = mergeVertices(raw, 1e-4), p = g.attributes.position; raw.dispose();
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + wave(x * 1.4, y * 1.4, z * 1.4, seed) * rough; p.setXYZ(i, x * k, y * k, z * k); }
  g.computeVertexNormals(); return g;
}

/** Plain lump: rock, flesh of coral, clods. Takes its colour from each copy. */
export const lump = (fine: boolean) => part(blob(fine ? 4 : 2, .07, 3), '#ffffff');
/** Faceted stone, for your own hands. */
export function stone() { const g = blob(2, .05, 8).toNonIndexed(); g.computeVertexNormals(); return part(g, (x, y, z) => (wave(x, y, z, 2) > .9 ? '#d5dcd0' : '#ffffff')); }
/** A sea giant's hide: a lump crusted with barnacles and knobs of coral. */
export function hide(fine: boolean) {
  const list = [part(blob(fine ? 4 : 3, .09, 11), (x, y, z) => (wave(x * 1.6, y * 1.6, z * 1.6, 5) > .7 ? '#8d6a72' : '#ffffff'))], at = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  for (let i = 0; i < (fine ? 46 : 20); i++) {
    const y = 1 - 2 * hash(i), a = hash(i + 50) * 6.3, r = Math.sqrt(1 - y * y), s = .05 + hash(i + 90) ** 2 * .11; at.set(Math.cos(a) * r, y, Math.sin(a) * r); q.setFromUnitVectors(up, at);
    const shell = i % 3 ? new THREE.CylinderGeometry(s * .45, s, s * .9, 7, 1, true) : new THREE.SphereGeometry(s * .9, 6, 5); shell.applyQuaternion(q); at.multiplyScalar(1.02);
    list.push(part(shell, i % 3 ? '#f2e6d2' : '#ffd9c4', at.x, at.y, at.z)); if (i % 3) { const hole = new THREE.CircleGeometry(s * .42, 6).rotateX(-Math.PI / 2).applyQuaternion(q); at.multiplyScalar(1 + s * .42); list.push(part(hole, '#2b2430', at.x, at.y, at.z)); }
  }
  return join(list);
}
/** Branching coral, growing upwards from the origin, about one unit tall. */
export function branch() {
  const list: THREE.BufferGeometry[] = [], up = new THREE.Vector3(0, 1, 0);
  const grow = (from: THREE.Vector3, dir: THREE.Vector3, long: number, thick: number, deep: number, seed: number) => {
    const g = tube(thick * .68, thick, long, 6); g.translate(0, long / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir)); list.push(part(g, (_, y) => (y > .82 ? '#fff2df' : '#ffffff'), from.x, from.y, from.z));
    const end = from.clone().addScaledVector(dir, long * .96); if (!deep) { list.push(part(new THREE.SphereGeometry(thick * .8, 6, 5), '#fff2df', end.x, end.y, end.z)); return; }
    for (let i = 0; i < 2 + +(hash(seed) > .6); i++) grow(end, dir.clone().add(new THREE.Vector3(hash(seed + i * 3) - .5, .25, hash(seed + i * 7 + 1) - .5).multiplyScalar(1.5)).normalize(), long * .74, thick * .66, deep - 1, seed * 2 + i + 5);
  };
  grow(new THREE.Vector3(), up.clone(), .36, .085, 3, 4); return join(list);
}
/** A strand of kelp, hanging down one unit. */
export function kelp() {
  const g = new THREE.PlaneGeometry(.2, 1, 2, 9).translate(0, -.5, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setXYZ(i, p.getX(i) * (1.1 + y * .6) + Math.sin(y * 9) * .05, y, Math.cos(y * 7) * .07 + Math.abs(p.getX(i)) * .3); }
  const b = g.clone(); b.rotateY(2); g.computeVertexNormals(); b.computeVertexNormals(); return join([part(g, '#ffffff'), part(b, '#c9d8a0')]);
}

export const boulder = (fine: boolean) => { const g = blob(fine ? 4 : 2, .1, 21); return part(g, (x, y, z) => (y > .35 && wave(x, y, z, 1) > -.3 ? '#7f9a4c' : wave(x * 2, y * 2, z * 2, 9) > .6 ? '#d6d2cb' : '#a9a6a6')); };
export function bale() {
  const g = tube(1, 1, 1.5, 22).rotateZ(Math.PI / 2), list = [part(g, (x, y, z) => (hash(Math.round(x * 9) + Math.round(Math.atan2(y, z) * 14) * 7) > .5 ? '#d9a93f' : '#b98527'))];
  for (const x of [-.4, .4]) list.push(part(new THREE.TorusGeometry(1.01, .035, 5, 24).rotateY(Math.PI / 2), '#6a4a22', x)); return join(list);
}
export function tree() {
  const list = [part(tube(.16, .3, 1.7, 7), '#5b4436', 0, -1.5)];
  for (const [x, y, z, r] of [[0, .2, 0, 1.05], [.55, -.15, .3, .75], [-.6, 0, -.2, .8], [.1, .85, -.15, .75], [-.2, -.1, .6, .7]]) list.push(part(blob(3, .12, x * 9 + 2).scale(r, r * .9, r), (_, h) => (h > .3 ? '#8fae45' : h > -.2 ? '#6b8f37' : '#4b6c2c'), x, y, z));
  return join(list);
}
const wheel = (r: number) => [part(new THREE.TorusGeometry(r, r * .13, 6, 16).rotateY(Math.PI / 2), '#3d2c22'), ...[0, 1, 2].map((i) => part(box(r * .1, r * 1.9, r * .13).rotateX(i * 1.05), '#6e4d33'))];
export function cart() {
  const list = [part(box(1.5, .16, 2.3), '#8a5d38', 0, -.1), part(box(.12, .5, 2.3), '#a06d42', -.75, .2), part(box(.12, .5, 2.3), '#a06d42', .75, .2), part(box(1.5, .5, .12), '#92623a', 0, .2, -1.1), part(box(.1, .1, 1.6), '#6e4d33', -.4, -.1, 1.8), part(box(.1, .1, 1.6), '#6e4d33', .4, -.1, 1.8)];
  for (const x of [-.95, .95]) for (const g of wheel(.72)) list.push(g.translate(x, -.35, 0)); 
  for (let i = 0; i < 16; i++) list.push(part(new THREE.SphereGeometry(.24, 8, 6), i % 3 ? '#c7d06a' : '#d8743a', (hash(i) - .5) * 1.1, .16 + hash(i + 20) * .32, (hash(i + 40) - .5) * 1.8)); return join(list);
}
export function boat() {
  const g = new THREE.SphereGeometry(1, 22, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const z = p.getZ(i); p.setXYZ(i, p.getX(i) * .85 * (1 - z * z * .25), p.getY(i) * .85 + z * z * .5, z * 2.3); } g.computeVertexNormals();
  const inside = g.clone().scale(.92, .9, .95), idx = inside.index!; for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i); idx.setX(i, idx.getX(i + 1)); idx.setX(i + 1, a); } inside.computeVertexNormals();
  const sail = new THREE.PlaneGeometry(1.5, 1.7, 6, 6), s = sail.attributes.position; for (let i = 0; i < s.count; i++) s.setZ(i, Math.cos(s.getX(i) * 1.6) * Math.cos(s.getY(i) * 1.3) * .35); sail.computeVertexNormals(); const back = sail.clone().rotateY(Math.PI); back.computeVertexNormals();
  return join([part(g, (_, y) => (y > -.1 ? '#e9dcc3' : y > -.32 ? '#2f7f86' : '#294f60')), part(inside, '#a57448', 0, .02), part(box(1.4, .07, .3), '#7b5433', 0, -.1, .6), part(box(1.4, .07, .3), '#7b5433', 0, -.1, -.8), part(tube(.05, .07, 2.9, 7), '#6e4d33', 0, .9), part(sail.rotateY(Math.PI / 2), '#e2b04a', .02, 1.35, 0), part(back.rotateY(Math.PI / 2), '#cf9c3c', -.02, 1.35, 0)]);
}
export function house() {
  const list = [part(box(2.7, 2, 2.1), (_, y) => (y < -.7 ? '#8d8a88' : '#ffffff'), 0, -.7), part(box(.34, 1.3, .34), '#9b8f88', .85, 1.1, -.3)];
  const roof = new THREE.BufferGeometry(), w = 1.6, h = 1.35, d = 1.35, pt = [[-w, 0, d], [w, 0, d], [w * .96, h, 0], [-w * .96, h, 0], [-w, 0, -d], [w, 0, -d]], quad = [[0, 1, 2], [0, 2, 3], [5, 4, 3], [5, 3, 2], [1, 5, 2], [4, 0, 3], [0, 4, 5], [0, 5, 1]];
  roof.setAttribute('position', new THREE.BufferAttribute(new Float32Array(quad.flat().flatMap((i) => pt[i])), 3)); roof.computeVertexNormals(); list.push(part(roof, '#4d5a6b', 0, .26));
  // Courses of slates, so the roof is not a plain slope.
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const t = (i + .3) / 6; for (let k = 0; k < 9; k++) list.push(part(box(.33, .05, .28).rotateX(s * .785), ['#56657a', '#475364', '#64748a', '#4f5d66'][Math.floor(hash(i * 9 + k + s * 40) * 4)], -1.4 + k * .35 + (i % 2) * .06, .34 + h * t, s * d * (1 - t) * 1.01)); }
  for (const [x, y] of [[-.8, -.5], [.8, -.5], [-.8, .05], [.8, .05]]) for (const s of [-1, 1]) list.push(part(box(.46, .42, .06), '#5a4334', x, y, s * 1.05), part(box(.36, .32, .06), '#ffc46b', x, y, s * 1.07));
  list.push(part(box(.52, .95, .08), '#7a3f34', 0, -1.2, 1.05), part(box(2.74, .09, 2.14), '#5a4334', 0, -.22)); for (const x of [-1.33, 1.33]) for (const z of [-1.03, 1.03]) list.push(part(box(.13, 2, .13), '#5a4334', x, -.7, z)); return join(list);
}
export function barrel() {
  const g = new THREE.LatheGeometry([[0, -1], [.62, -1], [.78, -.5], [.84, 0], [.78, .5], [.62, 1], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 18), list = [part(g, (x, _, z) => (Math.floor(Math.atan2(x, z) * 5) % 2 ? '#8c3b2b' : '#a34832'))];
  for (const y of [-.66, 0, .66]) list.push(part(new THREE.TorusGeometry(y ? .76 : .85, .045, 6, 20).rotateX(Math.PI / 2), '#38343a', 0, y)); list.push(part(tube(.05, .05, .4, 6), '#e8d8b0', 0, 1.15)); return join(list);
}
export function bell() {
  const g = new THREE.LatheGeometry([[0, .95], [.34, .9], [.52, .55], [.6, .0], [.74, -.5], [1.02, -.85], [.96, -.92], [.66, -.5], [.5, .2], [0, .6]].map(([x, y]) => new THREE.Vector2(x, y)), 26);
  return join([part(g, (_, y) => (y < -.72 || Math.abs(y - .4) < .06 ? '#ffd277' : '#c98f38')), part(new THREE.SphereGeometry(.2, 10, 8), '#5b4326', 0, -.85), part(new THREE.TorusGeometry(.17, .06, 6, 12), '#8a6228', 0, 1.05)]);
}
export const plank = () => part(box(1, .18, .32), '#ffffff');
export function tuft() { const list: THREE.BufferGeometry[] = []; for (let i = 0; i < 5; i++) { const g = new THREE.ConeGeometry(.07, .7 + hash(i) * .5, 3, 1).translate(0, .4, 0).rotateZ((hash(i + 5) - .5) * .9).rotateX((hash(i + 9) - .5) * .9); list.push(part(g, (_, y) => (y > .45 ? '#ffffff' : '#8b8f7c'), (hash(i + 14) - .5) * .3, 0, (hash(i + 19) - .5) * .3)); } return join(list); }

/** How high the land is. Flat where the fighting happens, hills either side, then beach and seabed. */
export function high(x: number, z: number) {
  const side = Math.max(0, Math.abs(x) - 31 + Math.sin(z * .13) * 3), hills = Math.min(26, side * side * .045) * (1 + Math.sin(x * .16 + z * .11) * .22) * THREE.MathUtils.smoothstep(z, -84 - Math.abs(x) * .12, -44);
  return floor(z) + hills + (z > -47 ? Math.sin(x * .5) * Math.cos(z * .4) * .08 : 0);
}
export function land() {
  const g = new THREE.PlaneGeometry(230, 150, 130, 100).rotateX(-Math.PI / 2).translate(0, 0, -58), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, high(p.getX(i), p.getZ(i)));
  g.computeVertexNormals(); const out = part(g, (x, y, z) => {
    const n = wave(x * .11, 0, z * .11, 2) + (hash(Math.round(x) * 7 + Math.round(z)) - .5) * .6, path = Math.abs(x - Math.sin(z * .16) * 3.4) + (z > -46 ? 0 : 9); if (z < -44.5 && y < 1.5) return z < -52 ? '#8b8a72' : '#d9c79a';
    if (path < 1.9 && z > -45) return '#b59a72'; if (y > 5 && n > .5) return '#9a78a8'; if (y > 9 && n < -.7) return '#8b8688'; return n > .8 ? '#93a84a' : n > -.2 ? '#7b9640' : '#66853a'; });
  // Joins the corners again so the light rolls smoothly over the hills.
  const smooth = mergeVertices(out, 1e-3); out.dispose(); smooth.computeVertexNormals(); return smooth;
}
/** What does not move: walls, a jetty and a lighthouse on the headland. */
export function fixtures() {
  const list: THREE.BufferGeometry[] = [];
  for (const [x, z, n, turn] of [[-24, -25, 13, .2], [13, -26, 12, -.15], [-16, -11.5, 9, 0], [20, -23, 9, 1.4]]) for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) { const s = i * .85 + k * .4; list.push(part(blob(1, .12, i * 3 + k).scale(.5, .32, .36), hash(i + k * 9) > .5 ? '#a9a49c' : '#8f8b88', x + Math.cos(turn) * s, .24 + k * .42, z + Math.sin(turn) * s)); }
  for (let i = 0; i < 26; i++) list.push(part(box(2.6, .16, .74), hash(i) > .5 ? '#8a6a4b' : '#775a40', -10, .35, -45 - i * .8)); for (let i = 0; i < 6; i++) for (const x of [-11.2, -8.8]) list.push(part(tube(.17, .2, 5, 7), '#5b4636', x, -1.4, -46 - i * 3.9));
  const lx = 47, lz = -57, ly = high(lx, lz) - .5; for (let i = 0; i < 5; i++) list.push(part(tube(1.9 - i * .2, 2.1 - i * .2, 3, 20), i % 2 ? '#4a6f86' : '#efe6d6', lx, ly + 1.5 + i * 3, lz));
  list.push(part(tube(1.7, 1.7, .3, 20), '#38424c', lx, ly + 15.1, lz), part(new THREE.ConeGeometry(1.5, 1.4, 20), '#38424c', lx, ly + 17.6, lz)); return { shape: join(list), lamp: new THREE.Vector3(lx, ly + 16, lz) };
}
