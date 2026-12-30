import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CFG, floor } from './fight';

/** Everything solid in the Attack on Titan battlefield, built in code. Vertex colours keep each piece to one draw call. */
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

/** A smooth organic ovoid, one unit in radius. */
function blob(detail: number, rough: number, seed: number) {
  const raw = new THREE.IcosahedronGeometry(1, detail); raw.deleteAttribute('uv'); raw.deleteAttribute('normal'); const g = mergeVertices(raw, 1e-4), p = g.attributes.position; raw.dispose();
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + wave(x * 1.4, y * 1.4, z * 1.4, seed) * rough; p.setXYZ(i, x * k, y * k, z * k); }
  g.computeVertexNormals(); return g;
}

/** Smooth muscular Titan flesh: torsos, limbs, skulls. Takes its skin tint from each instance. */
export const lump = (fine: boolean) => part(blob(fine ? 3 : 2, .048, 3), (_, y) => (y < -.45 ? '#e4d6ce' : '#ffffff'));

/** One muscled length of limb, thick near the top and drawn in at the joint. Runs from y = -1 (top) to y = 1. */
export function sinew(fine: boolean) {
  const n = fine ? 18 : 12, g = new THREE.LatheGeometry([[0, -1], [.52, -.97], [.8, -.8], [.98, -.5], [1, -.22], [.88, .12], [.7, .48], [.6, .78], [.52, .95], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y)), n), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(x, z), k = 1 + Math.cos(a * 2 + y * .9) * .1 * (1 - y * y); p.setXYZ(i, x * k, y, z * k); }
  g.computeVertexNormals(); return part(g, (x, y, z) => (Math.abs(Math.sin(Math.atan2(x, z) + y * .5)) < .12 && y < .5 ? '#d9c6bd' : '#ffffff'));
}
/** A flat slab of muscle, for the chest, stomach and back: domed in front, square at the edges. */
export function slab(fine: boolean) {
  const raw = blob(fine ? 3 : 2, .012, 5), p = raw.attributes.position, sq = (v: number) => Math.sign(v) * Math.abs(v) ** .72;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, sq(p.getX(i)), sq(p.getY(i)), p.getZ(i));
  raw.computeVertexNormals(); return part(raw, (_, y) => (y < -.72 ? '#d8c3ba' : '#ffffff'));
}

/** Sculpted Attack Titan flesh and hardened mineral segments for your own hands. */
export function stone() {
  const g = blob(2, .035, 8).toNonIndexed(); g.computeVertexNormals();
  return part(g, (x, y, z) => (wave(x * 2, y * 2, z * 2, 2) > .75 ? '#e8dfd8' : '#ffffff'));
}

/** Exposed striated Titan muscle fibres (Colossal Titan, Armored Titan under-layer, Attack Titan sinew). */
export function hide(fine: boolean) {
  const raw = blob(fine ? 3 : 2, .06, 11), p = raw.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(x, z);
    const rib = 1 + Math.sin(a * 12 + y * 2.2) * .035 + Math.cos(y * 10) * .02;
    p.setXYZ(i, x * rib, y, z * rib);
  }
  raw.computeVertexNormals();
  return part(raw, (x, y, z) => {
    const a = Math.atan2(x, z), fibre = Math.sin(a * 14 + y * 2.4);
    if (fibre > .74) return '#efe0d2';   // pale tendon striation
    return fibre < -.45 ? '#965454' : '#ffffff';
  });
}

/** Contoured, curved anatomical armour plate (Armored Titan chest/shoulders/jaw & Attack Titan hardened knuckles). */
export function branch() {
  const raw = new THREE.IcosahedronGeometry(1, 2); raw.deleteAttribute('uv'); raw.deleteAttribute('normal');
  const g = mergeVertices(raw, 1e-4), p = g.attributes.position; raw.dispose();
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // Curved shield-like plate: tapers toward edges, arches smoothly around a torso or limb
    z = z * .28 - (x * x * .22 + y * y * .14);
    x *= 1.15 * (1 - Math.abs(y) * .2);
    y *= .92;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return part(g.toNonIndexed(), (_, y, z) => (z > .08 ? '#ffffff' : y < -.35 ? '#c4b8a4' : '#e8decb'));
}

/** Sculpted humanoid hair cap with downward-swept locks (wraps naturally over a Titan's skull, brow, and nape). */
export function kelp() {
  const list: THREE.BufferGeometry[] = [];
  // Upper cranium hair dome (back and top of head, open at the face)
  const cap = new THREE.SphereGeometry(1.06, 14, 10, 0, Math.PI * 2, 0, Math.PI * .62);
  const p = cap.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (z > .3 && y < .45) y += (z - .3) * .55;   // frame the forehead cleanly without covering eyes
    if (z < -.15) y -= (-z) * .35;                 // drape down the back of the head toward the nape
    const r = 1 + Math.sin(Math.atan2(x, z) * 9 + y * 3) * .06;
    p.setXYZ(i, x * r, y, z * r);
  }
  cap.computeVertexNormals();
  list.push(part(cap, (_, y) => (y > .4 ? '#ffffff' : '#c4bab2')));
  // Tousled downward-swept strands around temples and crown
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const front = Math.cos(a) > .5;
    const cone = new THREE.ConeGeometry(.24, front ? .65 : 1.05, 5, 1);
    cone.rotateX(Math.PI);   // tip points DOWNWARD!
    cone.translate(Math.sin(a) * .92, front ? .38 : .08, Math.cos(a) * .88);
    list.push(part(cone, '#d8d0c8'));
  }
  return join(list);
}

/** Massive jagged Trost / Wall Maria limestone boulder. */
export const boulder = (fine: boolean) => {
  const g = blob(fine ? 3 : 2, .11, 21).toNonIndexed(); g.computeVertexNormals();
  return part(g, (x, y, z) => (wave(x * 2.2, y * 2.2, z * 2.2, 9) > .55 ? '#d8d0c2' : y < -.35 ? '#8f887d' : '#b8b0a3'));
};

/** Survey Corps cavalry hay bale. */
export function bale() {
  const g = tube(1, 1, 1.5, 20).rotateZ(Math.PI / 2), list = [part(g, (x, y, z) => (hash(Math.round(x * 9) + Math.round(Math.atan2(y, z) * 14) * 7) > .5 ? '#d9a93f' : '#b88628'))];
  for (const x of [-.4, .4]) list.push(part(new THREE.TorusGeometry(1.01, .035, 5, 22).rotateY(Math.PI / 2), '#5e401d', x)); return join(list);
}

/** Paradis Forest tree (tall stout trunk with layered forest canopy). */
export function tree() {
  const list = [part(tube(.18, .34, 1.9, 7), '#523c2d', 0, -1.55)];
  for (const [x, y, z, r] of [[0, .25, 0, 1.05], [.55, -.15, .3, .76], [-.6, 0, -.2, .8], [.1, .92, -.15, .74], [-.2, -.1, .6, .7]])
    list.push(part(blob(2, .12, x * 9 + 2).scale(r, r * .95, r), (_, h) => (h > .3 ? '#6d8a3b' : h > -.2 ? '#516e2e' : '#3a5323'), x, y, z));
  return join(list);
}

const wheel = (r: number) => [part(new THREE.TorusGeometry(r, r * .13, 6, 16).rotateY(Math.PI / 2), '#332822'), ...[0, 1, 2].map((i) => part(box(r * .1, r * 1.9, r * .13).rotateX(i * 1.05), '#69492f'))];

/** Survey Corps / Garrison supply wagon loaded with wooden crates and silver ODM gas canisters. */
export function cart() {
  const list = [part(box(1.5, .16, 2.3), '#7e5534', 0, -.1), part(box(.12, .52, 2.3), '#94653d', -.75, .2), part(box(.12, .52, 2.3), '#94653d', .75, .2), part(box(1.5, .52, .12), '#885b36', 0, .2, -1.1), part(box(.1, .1, 1.6), '#5e4028', -.4, -.1, 1.8), part(box(.1, .1, 1.6), '#5e4028', .4, -.1, 1.8)];
  for (const x of [-.95, .95]) for (const g of wheel(.72)) list.push(g.translate(x, -.35, 0));
  list.push(part(box(.7, .55, .85), '#a47a4c', -.28, .28, -.45), part(box(.58, .48, .72), '#8c663d', .32, .24, -.52));
  for (let i = 0; i < 4; i++) list.push(part(tube(.11, .11, .95, 8).rotateX(Math.PI / 2), i % 2 ? '#c4cdd4' : '#aeb8c0', -.42 + i * .28, .26, .48));
  return join(list);
}

/** Trost / Shiganshina evacuation canal barge. */
export function boat() {
  const g = new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const z = p.getZ(i); p.setXYZ(i, p.getX(i) * .88 * (1 - z * z * .22), p.getY(i) * .82 + z * z * .46, z * 2.35); } g.computeVertexNormals();
  const inside = g.clone().scale(.92, .9, .95), idx = inside.index!; for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i); idx.setX(i, idx.getX(i + 1)); idx.setX(i + 1, a); } inside.computeVertexNormals();
  return join([
    part(g, (_, y) => (y > -.12 ? '#6c4d35' : y > -.36 ? '#4e3726' : '#35261c')),
    part(inside, '#8a6544', 0, .02),
    part(box(1.45, .08, .34), '#6b4b30', 0, -.08, .75),
    part(box(1.45, .08, .34), '#6b4b30', 0, -.08, -.75),
    part(box(1.1, .65, 1.15), '#dcd0b8', 0, .35, -.1),
    part(tube(.05, .06, 2.8, 7).rotateX(.35), '#5a402a', .5, .5, .3),
  ]);
}

/** Authentic Shiganshina / Trost half-timbered European house with steep terracotta tiled roof. */
export function house() {
  const list = [part(box(2.7, 2.05, 2.1), (_, y) => (y < -.72 ? '#847d75' : '#ffffff'), 0, -.68), part(box(.36, 1.4, .36), '#92857b', .85, 1.15, -.3)];
  const roof = new THREE.BufferGeometry(), w = 1.62, h = 1.45, d = 1.38, pt = [[-w, 0, d], [w, 0, d], [w * .96, h, 0], [-w * .96, h, 0], [-w, 0, -d], [w, 0, -d]], quad = [[0, 1, 2], [0, 2, 3], [5, 4, 3], [5, 3, 2], [1, 5, 2], [4, 0, 3], [0, 4, 5], [0, 5, 1]];
  roof.setAttribute('position', new THREE.BufferAttribute(new Float32Array(quad.flat().flatMap((i) => pt[i])), 3)); roof.computeVertexNormals(); list.push(part(roof, '#9c432e', 0, .28));
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
    const t = (i + .3) / 6;
    for (let k = 0; k < 9; k++) list.push(part(box(.33, .055, .28).rotateX(s * .81), ['#b8533a', '#a1442e', '#c76244', '#8e3b28'][Math.floor(hash(i * 9 + k + s * 40) * 4)], -1.4 + k * .35 + (i % 2) * .06, .36 + h * t, s * d * (1 - t) * 1.01));
  }
  for (const [x, y] of [[-.8, -.48], [.8, -.48], [-.8, .08], [.8, .08]]) for (const s of [-1, 1]) list.push(part(box(.46, .42, .06), '#4a3425', x, y, s * 1.05), part(box(.36, .32, .06), '#ffbe63', x, y, s * 1.07));
  list.push(part(box(.52, .95, .08), '#5e3324', 0, -1.2, 1.05), part(box(2.74, .1, 2.14), '#4a3425', 0, -.2), part(box(2.74, .09, 2.14), '#4a3425', 0, .28));
  for (const x of [-1.33, 0, 1.33]) for (const z of [-1.03, 1.03]) if (x || z < 0) list.push(part(box(.13, 2.05, .13), '#4a3425', x, -.68, z));
  for (const s of [-1, 1]) list.push(part(box(.1, 1.2, .08).rotateZ(s * .65), '#4a3425', s * .65, -.68, 1.04));
  return join(list);
}

/** Garrison black-powder munitions keg with crimson warning band and burning fuse. */
export function barrel() {
  const g = new THREE.LatheGeometry([[0, -1], [.62, -1], [.78, -.5], [.84, 0], [.78, .5], [.62, 1], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 18);
  const list = [part(g, (x, y, z) => (Math.abs(y) < .24 ? '#b83228' : Math.floor(Math.atan2(x, z) * 5) % 2 ? '#5a3a28' : '#6c4732'))];
  for (const y of [-.66, -.28, .28, .66]) list.push(part(new THREE.TorusGeometry(Math.abs(y) > .5 ? .76 : .84, .042, 6, 20).rotateX(Math.PI / 2), '#2e2c30', 0, y));
  list.push(part(tube(.05, .05, .44, 6), '#f2d998', 0, 1.18)); return join(list);
}

/** Garrison watchtower alarm bell. */
export function bell() {
  const g = new THREE.LatheGeometry([[0, .95], [.34, .9], [.52, .55], [.6, .0], [.74, -.5], [1.02, -.85], [.96, -.92], [.66, -.5], [.5, .2], [0, .6]].map(([x, y]) => new THREE.Vector2(x, y)), 26);
  return join([part(g, (_, y) => (y < -.72 || Math.abs(y - .4) < .06 ? '#f2c86e' : '#b88534')), part(new THREE.SphereGeometry(.2, 10, 8), '#4a3520', 0, -.85), part(new THREE.TorusGeometry(.17, .06, 6, 12), '#755322', 0, 1.05)]);
}

/** Survey Corps Thunder Spear: rocket-propelled anti-armour lance aligned along +Z (warhead forward). */
export function spear() {
  const list: THREE.BufferGeometry[] = [];
  // Sleek dark-steel rocket casing
  list.push(part(tube(.16, .18, 2.5, 10).rotateX(Math.PI / 2), (_, __, z) => (z > .45 && z < .8 ? '#c93828' : '#3a4048'), 0, 0, 0));
  // Pointed armour-piercing iron warhead
  list.push(part(new THREE.ConeGeometry(.21, .95, 10).rotateX(Math.PI / 2), (_, __, z) => (z > 1.75 ? '#dfe6ec' : '#58606a'), 0, 0, 1.65));
  // Collar ring & brass propellant booster nozzle at the rear
  list.push(part(new THREE.TorusGeometry(.19, .04, 6, 14), '#d4a648', 0, 0, .95));
  list.push(part(tube(.12, .2, .45, 10).rotateX(Math.PI / 2), '#6e522e', 0, 0, -1.42));
  // Four brass stabiliser fins around the tail
  for (let i = 0; i < 4; i++) {
    const fin = box(.05, .52, .62).rotateZ((i * Math.PI) / 2);
    list.push(part(fin, '#c49840', 0, 0, -1.05));
  }
  return join(list);
}

export const plank = () => part(box(1, .18, .32), '#ffffff');
export function tuft() { const list: THREE.BufferGeometry[] = []; for (let i = 0; i < 5; i++) { const g = new THREE.ConeGeometry(.07, .7 + hash(i) * .5, 3, 1).translate(0, .4, 0).rotateZ((hash(i + 5) - .5) * .9).rotateX((hash(i + 9) - .5) * .9); list.push(part(g, (_, y) => (y > .45 ? '#ffffff' : '#7b8268'), (hash(i + 14) - .5) * .3, 0, (hash(i + 19) - .5) * .3)); } return join(list); }

/** Ground elevation: flat cobbled main avenue, shallow district canal, gentle outer district terraces and distant Paradis hills. */
export function high(x: number, z: number) {
  const side = Math.max(0, Math.abs(x) - 34 + Math.sin(z * .11) * 2.5);
  const terrace = Math.min(14, side * side * .022) * (1 + Math.sin(x * .14 + z * .09) * .16) * THREE.MathUtils.smoothstep(z, -150, -95);
  const outer = z < -150 ? Math.min(22, (-150 - z) * .22) * (.6 + Math.sin(x * .06) * .4) : 0;
  return floor(z) + terrace + outer + (z > CFG.shore ? Math.sin(x * .45) * Math.cos(z * .38) * .05 : 0);
}

/** Cobbled main avenue of Trost / Shiganshina, stone canal bed, and flanking district meadows. */
export function land() {
  const g = new THREE.PlaneGeometry(380, 240, 140, 110).rotateX(-Math.PI / 2).translate(0, 0, -98), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, high(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  const out = part(g, (x, y, z) => {
    const n = wave(x * .12, 0, z * .12, 2) + (hash(Math.round(x) * 7 + Math.round(z)) - .5) * .55;
    const road = Math.abs(x - Math.sin(z * .05) * 2.2);
    if (z <= CFG.shore && z >= CFG.canalEnd && y < -.2) return y < -1.1 ? '#64665c' : '#968f80';
    if (road < 18 && z > -148 && z < -4) {
      if (road > 16.5) return '#aba294';
      const cobble = hash(Math.round(x * 1.4) * 31 + Math.round(z * 1.4) * 17);
      return cobble > .6 ? '#9a9185' : cobble > .25 ? '#888075' : '#7a7268';
    }
    if (y > 8 && n < -.5) return '#88827a';
    return n > .75 ? '#8b9c4a' : n > -.2 ? '#73883e' : '#5e7334';
  });
  const smooth = mergeVertices(out, 1e-3); out.dispose(); smooth.computeVertexNormals(); return smooth;
}

/** What does not move: the monumental Wall Maria / Wall Rose, breached outer gate, Garrison cannons, canal quays and half-timbered district skyline. */
export function fixtures() {
  const wall: THREE.BufferGeometry[] = [], list: THREE.BufferGeometry[] = [];
  const wallZ = -146, wallH = 42, gateHalf = 15, gateH = 24;

  // 1. Monumental Wall spanning the horizon, framed cleanly beneath the Paradis sky & signal flares
  for (const side of [-1, 1]) {
    const segs = [[gateHalf + 32, 64], [gateHalf + 98, 68], [gateHalf + 166, 70]];
    for (const [cx, w] of segs) {
      wall.push(part(box(w, wallH, 11), (x, y) => {
        if (y > wallH - 2.6) return '#a49b8c';
        const course = Math.floor(y / 4.2) + Math.floor(x / 7);
        return hash(course * 13) > .55 ? '#cfc5b2' : hash(course * 7) > .35 ? '#bfb5a2' : '#afa593';
      }, side * cx, wallH / 2, wallZ));
      wall.push(part(box(w, 2.0, 13.2), '#9e9587', side * cx, wallH + .5, wallZ));
      for (let bx = -w / 2 + 3; bx < w / 2 - 2; bx += 5.5) wall.push(part(box(2.8, 1.9, 1.4), '#b6ac99', side * cx + bx, wallH + 2.2, wallZ + 5.7));
    }
    for (const bx of [26, 48, 72, 98, 126, 156]) {
      wall.push(part(box(5.4, wallH + .4, 4.2), (_, y) => (y < 12 ? '#9e9587' : '#c4baa7'), side * bx, wallH / 2, wallZ + 6.3));
    }
    // Mounted Garrison Wall Cannons along the parapet
    for (const cx of [32, 54, 78, 104]) {
      wall.push(part(box(2.4, 1.3, 3.2), '#5e442f', side * cx, wallH + 2.2, wallZ + 3.1));
      wall.push(part(tube(.4, .54, 4.8, 8).rotateX(Math.PI / 2 + .18), '#2d3034', side * cx, wallH + 3.1, wallZ + 5.3));
    }
    // Twin Gatehouse Bastion Towers flanking the breached Gate
    const tx = side * (gateHalf + 5.5);
    wall.push(part(box(11, 50, 14), (_, y) => (y > 42 ? '#9c9385' : '#c8beaa'), tx, 25, wallZ + .8));
    wall.push(part(new THREE.ConeGeometry(8.6, 9.5, 4).rotateY(Math.PI / 4), '#9e442f', tx, 54.6, wallZ + .8));
    // Shattered wall rubble piles at the breach
    for (let i = 0; i < 6; i++) {
      const rx = side * (gateHalf - 1.5 + i * 2.1), rz = wallZ + 5 + hash(i * 11 + side) * 9, s = 1.6 + hash(i * 5 + side) * 2.4;
      wall.push(part(blob(1, .16, i * 3 + side).scale(s, s * .72, s), hash(i + side) > .5 ? '#b5ab98' : '#7a736a', rx, s * .55, rz));
    }
  }
  // Intact upper Wall span directly above the breached Gate
  wall.push(part(box(gateHalf * 2 + 2, wallH - gateH, 11.2), (_, y) => (y < gateH + 2.5 ? '#4a433d' : '#c4baa7'), 0, gateH + (wallH - gateH) / 2, wallZ));
  wall.push(part(box(gateHalf * 2 + 2, 2.0, 13.2), '#9e9587', 0, wallH + .5, wallZ));
  for (let bx = -gateHalf + 3; bx <= gateHalf - 3; bx += 5) wall.push(part(box(2.8, 1.9, 1.4), '#b6ac99', bx, wallH + 2.2, wallZ + 5.7));

  // Garrison Signal Watchtower on the right district ridge
  const lx = 46, lz = -58, ly = high(lx, lz) - 1.5;
  wall.push(part(box(4.6, 17, 4.6), (_, y) => (y < 6 ? '#948c80' : '#cfc5b2'), lx, ly + 8.5, lz));
  wall.push(part(box(5.4, 1.1, 5.4), '#4a3425', lx, ly + 17.3, lz));
  wall.push(part(new THREE.ConeGeometry(4.1, 4.6, 4).rotateY(Math.PI / 4), '#9e432e', lx, ly + 21.6, lz));

  // 2. Low stone district walls, canal quay embankments & half-timbered Shiganshina / Trost houses (hidden in Plains & Forest)
  for (const [x, z, n, turn] of [[-26, -24, 14, .18], [16, -25, 13, -.14], [-18, -11.5, 9, 0], [22, -23, 9, 1.4]])
    for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) { const s = i * .85 + k * .4; list.push(part(blob(1, .1, i * 3 + k).scale(.52, .34, .38), hash(i + k * 9) > .5 ? '#b0a698' : '#948b7e', x + Math.cos(turn) * s, .24 + k * .42, z + Math.sin(turn) * s)); }
  for (const side of [-1, 1]) {
    for (const qz of [CFG.shore + .6, CFG.canalEnd - .6]) {
      list.push(part(box(38, 2.4, 2.4), '#8f877b', side * 40, .2, qz));
    }
  }

  const roofs = ['#b55038', '#9e432e', '#c46042', '#8a3927'];
  const plasters = ['#eee2cc', '#e5d5bc', '#dfd0b8', '#e8d9c4'];
  for (let i = 0; i < 24; i++) {
    const side = i % 2 ? 1 : -1;
    const bx = side * (36 + hash(i * 19) * 34), bz = -18 - hash(i * 23) * 104, by = high(bx, bz) - 1.2;
    const w = 4.2 + hash(i * 7) * 3.0, h = 4.6 + hash(i * 11) * 3.4, d = 3.8 + hash(i * 13) * 2.6;
    list.push(part(box(w + .1, 2.4, d + .1), '#7e776f', bx, by + .2, bz));
    list.push(part(box(w, h, d), plasters[i % plasters.length], bx, by + 1.2 + h / 2, bz));
    list.push(part(box(w + .18, .28, d + .18), '#4a3425', bx, by + 1.2 + h * .52, bz));
    list.push(part(box(w + .18, .28, d + .18), '#4a3425', bx, by + 1.2 + h, bz));
    for (const wx of [-w * .28, w * .28]) list.push(part(box(.75, .9, d + .14), '#4a3425', bx + wx, by + 1.2 + h * .72, bz), part(box(.56, .7, d + .18), '#e6ad55', bx + wx, by + 1.2 + h * .72, bz));
    const rh = 3.0 + hash(i * 5) * 1.6;
    list.push(part(new THREE.ConeGeometry(Math.max(w, d) * .8, rh, 4).rotateY(Math.PI / 4), roofs[i % roofs.length], bx, by + 1.2 + h + rh / 2, bz));
  }

  return { wall: join(wall), district: join(list), lamp: new THREE.Vector3(lx, ly + 18.6, lz) };
}

/** Forest of Giant Trees (57th Exterior Scouting Mission): 80-metre cathedral redwoods framing the forest road. */
export function forestFixtures() {
  const list: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 28; i++) {
    const side = i % 2 ? 1 : -1;
    const tx = side * (25 + hash(i * 17) * 44);
    const tz = -16 - (i / 28) * 136 - hash(i * 29) * 8;
    const ty = high(tx, tz) - 1.5;
    const r = 3.2 + hash(i * 11) * 2.2, h = 68 + hash(i * 7) * 20;
    list.push(part(tube(r * .72, r * 1.28, h, 9), (x, y) => {
      const strip = Math.floor(Math.atan2(x, y * .1) * 6 + y * .15);
      return hash(strip * 13 + i) > .5 ? '#4e3929' : '#3a2a1e';
    }, tx, ty + h / 2, tz));
    for (let k = 0; k < 4; k++) {
      const a = k * 1.57 + hash(i + k) * .6;
      list.push(part(tube(r * .22, r * .62, 11, 6).rotateZ(Math.cos(a) * .35).rotateX(Math.sin(a) * .35), '#3e2d20', tx + Math.cos(a) * r * .9, ty + 4.5, tz + Math.sin(a) * r * .9));
    }
    for (let c = 0; c < 3; c++) {
      const cr = 10 + hash(i * 5 + c) * 6;
      const cx = tx - side * (c === 0 ? 7 : 1) + (hash(i + c * 9) - .5) * 8;
      const cy = ty + h * (.68 + c * .14);
      const cz = tz + (hash(i * 3 + c) - .5) * 8;
      list.push(part(blob(1, .16, i + c * 7).scale(cr * 1.25, cr * .62, cr * 1.15), (_, y) => (y > cy + 2 ? '#597a33' : '#344f24'), cx, cy, cz));
    }
  }
  for (let i = 0; i < 14; i++) {
    const tx = -95 + i * 14.5 + (hash(i * 23) - .5) * 6, tz = -158 - hash(i * 31) * 18, r = 4.2 + hash(i * 7) * 2.0, h = 84;
    list.push(part(tube(r * .75, r * 1.15, h, 7), '#2f241b', tx, h / 2 - 2, tz));
  }
  return join(list);
}
