/**
 * Makes Wrecklight's three model files from the downloads listed in public/credits/wrecklight.txt. Only needed when the models change.
 *
 *   node scripts/make-models.mjs <folder holding the downloads, in any sub-folders>
 *
 * street.bin  cars and street objects: few triangles, no textures, a small table of finishes instead
 * people.bin  six people at three levels of detail, and how twenty of their bones move, worked out in advance for every person
 * people.webp their clothes and faces in one picture. It has to be drawn by a browser, so the script ends by asking you to open a page
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
globalThis.self ??= globalThis; globalThis.window ??= globalThis;
const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js'), { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
await MeshoptSimplifier.ready;

const from = process.argv[2], to = new URL('../src/wrecklight/assets/', import.meta.url).pathname;
if (!from) { console.error('Say which folder the downloads are in.'); process.exit(1); }
const files = Object.fromEntries(fs.readdirSync(from, { recursive: true }).map((f) => [path.basename(f), path.join(from, f)]));
const file = (name) => { if (!files[name]) throw new Error(`${name} is not in ${from}`); return fs.readFileSync(files[name]); };

/** Reads a glTF file without its pictures, which Node cannot open, and hands those back as they are. */
async function read(name) {
  const b = file(name), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
  const pictures = (j.images ?? []).map((i) => { const v = j.bufferViews[i.bufferView], at = v.byteOffset ?? 0; return Buffer.from(bin.subarray(at, at + v.byteLength)); });
  const sources = (j.materials ?? []).map((m) => { const t = m.pbrMetallicRoughness?.baseColorTexture?.index; return t === undefined ? -1 : j.textures[t].extensions?.EXT_texture_webp?.source ?? j.textures[t].source; });
  delete j.images; delete j.textures; for (const m of j.materials ?? []) { delete m.normalTexture; if (m.pbrMetallicRoughness) { delete m.pbrMetallicRoughness.baseColorTexture; delete m.pbrMetallicRoughness.metallicRoughnessTexture; } }
  let text = Buffer.from(JSON.stringify(j)); text = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, 32)]);
  const head = Buffer.alloc(20), mid = Buffer.alloc(8); head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + bin.length, 8); head.writeUInt32LE(text.length, 12); head.write('JSON', 16); mid.writeUInt32LE(bin.length, 0); mid.write('BIN\0', 4);
  const all = Buffer.concat([head, text, mid, bin]), gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(all.buffer.slice(all.byteOffset, all.byteOffset + all.length), '');
  const at = new Map((j.materials ?? []).map((m, i) => [m.name, i])); gltf.scene.updateMatrixWorld(true);
  return { ...gltf, picture: (material) => pictures[sources[at.get(material.name)]] };
}
/** Opens a plain PNG: 8 bits, no interlacing. */
function png(b) {
  let at = 8, w = 0, h = 0, n = 3; const data = [];
  while (at < b.length) { const size = b.readUInt32BE(at), type = b.toString('latin1', at + 4, at + 8), d = b.subarray(at + 8, at + 8 + size); if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); n = { 2: 3, 6: 4 }[d[9]]; if (d[8] !== 8 || !n || d[12]) throw new Error('Not a plain PNG'); } else if (type === 'IDAT') data.push(d); at += size + 12; }
  const raw = zlib.inflateSync(Buffer.concat(data)), out = Buffer.alloc(w * h * n), row = w * n;
  for (let y = 0; y < h; y++) for (let x = 0, f = raw[y * (row + 1)]; x < row; x++) { const l = x >= n ? out[y * row + x - n] : 0, u = y ? out[(y - 1) * row + x] : 0, c = x >= n && y ? out[(y - 1) * row + x - n] : 0, p = l + u - c, [a, q, r] = [Math.abs(p - l), Math.abs(p - u), Math.abs(p - c)]; out[y * row + x] = raw[y * (row + 1) + 1 + x] + [0, l, u, (l + u) >> 1, a <= q && a <= r ? l : q <= r ? u : c][f]; }
  return (u, v) => { const i = (Math.min(h - 1, Math.floor((v - Math.floor(v)) * h)) * w + Math.min(w - 1, Math.floor((u - Math.floor(u)) * w))) * n; return [out[i], out[i + 1], out[i + 2]]; };
}

/** Corners as rows of numbers: place, direction, then anything else. Joins the ones that match, and drops the ones no triangle uses. */
function weld(rows, index) { const seen = new Map(), out = [], map = (i) => { const k = rows[i].map((v) => Math.round(v * 2e4)).join(); if (!seen.has(k)) { seen.set(k, out.length); out.push(rows[i]); } return seen.get(k); }, tris = []; for (let i = 0; i < index.length; i += 3) { const t = [map(index[i]), map(index[i + 1]), map(index[i + 2])]; if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) tris.push(...t); } return { rows: out, index: tris }; }
/** Takes triangles away until about `most` are left, keeping the outline. `weights` says how much each number after the place matters. */
function thin({ rows, index }, most, weights, flags = []) {
  if (index.length / 3 <= most) return { rows, index }; const n = weights.length;
  const [less] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(index), new Float32Array(rows.flatMap((r) => r.slice(0, 3))), 3, new Float32Array(rows.flatMap((r) => r.slice(3, 3 + n))), n, weights, null, Math.floor(most) * 3, 1, flags);
  return weld(rows, [...less]);
}
/** The same for hard-edged things. Their edges stop triangles being joined, so this forgets the directions, thins, then works them out again: smooth, except across a corner sharper than `crease`. */
function carve({ rows, index }, most, slack = .04, crease = .72, always = false) {
  if (index.length / 3 <= most && !always) return { rows, index };
  const bare = weld(rows.map((r) => [r[0], r[1], r[2], 0, 0, 0, r[6]]), index), [less] = MeshoptSimplifier.simplify(new Uint32Array(bare.index), new Float32Array(bare.rows.flatMap((r) => r.slice(0, 3))), 3, Math.min(Math.floor(most) * 3, bare.index.length), slack, ['Prune']);
  const at = (i) => new THREE.Vector3(...bare.rows[i]), key = (i) => bare.rows[i].slice(0, 3).map((v) => Math.round(v * 2e4)).join(), sides = [], near = new Map(), out = [];
  for (let i = 0; i < less.length; i += 3) { const [a, b, c] = [at(less[i]), at(less[i + 1]), at(less[i + 2])], big = b.sub(a).cross(c.sub(a)); sides.push({ big, way: big.clone().normalize() }); for (const k of [0, 1, 2]) { const q = key(less[i + k]); near.set(q, [...(near.get(q) ?? []), i / 3]); } }
  less.forEach((v, i) => { const mine = sides[Math.floor(i / 3)].way, sum = new THREE.Vector3(); for (const s of near.get(key(v))) if (sides[s].way.dot(mine) > crease) sum.add(sides[s].big); sum.normalize(); out.push([...bare.rows[v].slice(0, 3), sum.x, sum.y, sum.z, bare.rows[v][6]]); });
  return weld(out, [...out.keys()]);
}
/** Packs lists of numbers one after another, each with an entry in the table at the start. Saved compressed, so it is small whatever the server does. */
class Pack {
  parts = []; at = 0;
  add(a) { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), at = this.at; this.parts.push(b, Buffer.alloc((4 - b.length % 4) % 4)); this.at += Math.ceil(b.length / 4) * 4; return at; }
  /** Places take 2 bytes each way, spread over the size of the model; directions take 1. */
  mesh({ rows, index }, more = {}) {
    const low = [0, 1, 2].map((k) => Math.min(...rows.map((r) => r[k]))), size = Math.max(...[0, 1, 2].map((k) => Math.max(...rows.map((r) => r[k])) - low[k])), round = (v) => +v.toFixed(5);
    const m = { corners: rows.length, triangles: index.length / 3, low: low.map(round), size: round(size), place: this.add(Uint16Array.from(rows.flatMap((r) => [0, 1, 2].map((k) => Math.round((r[k] - low[k]) / size * 65535))))), way: this.add(Int8Array.from(rows.flatMap((r) => { const l = Math.hypot(r[3], r[4], r[5]) || 1; return [r[3], r[4], r[5]].map((v) => Math.round(v / l * 127)); }))), index: this.add(Uint16Array.from(index)) };
    for (const [k, make] of Object.entries(more)) m[k] = this.add(make(rows)); return m;
  }
  save(name, table) { let text = Buffer.from(JSON.stringify(table)); text = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, 32)]); const n = Buffer.alloc(4); n.writeUInt32LE(text.length); const all = Buffer.concat([n, text, ...this.parts]), small = zlib.gzipSync(all, { level: 9 }); fs.mkdirSync(to, { recursive: true }); fs.writeFileSync(to + name, small); console.log(`${name}  ${(small.length / 1024).toFixed(0)} KB, ${(all.length / 1024).toFixed(0)} KB opened`); }
}

// Cars and street objects
/** How each surface looks: how far it takes the colour of the individual car, how rough, how metallic, and how much light it gives off. */
const BODY = { paint: 1, rough: .24, metal: .45, colour: [1, 1, 1] }, GLASS = { rough: .06, metal: .5, colour: [.002, .003, .004] }, TRIM = { rough: .55, metal: .3, colour: [.006, .007, .009] }, RUBBER = { rough: .85, colour: [.004, .004, .005] }, STEEL = { rough: .3, metal: .9, colour: [.38, .43, .48] }, GUN = { rough: .42, metal: .8, colour: [.04, .054, .072] };
const HEAD = { rough: .3, glow: 5, colour: [.74, .87, 1] }, TAIL = { rough: .4, glow: 5, colour: [1, .014, .006] }, RED = { rough: .3, metal: .15, colour: [.54, .007, .005] }, IRON = { rough: .5, metal: .5, colour: [.012, .018, .016] }, WOOD = { rough: .75, colour: [.156, .068, .025] }, WHITE = { rough: .6, colour: [.81, .77, .68] };
const car = (more = {}) => (name, node) => { const wheel = /Wheel/.test(node); return { Windows: GLASS, Black: wheel ? RUBBER : TRIM, Grey: wheel ? STEEL : GUN, Headlights: HEAD, TailLights: TAIL, ...more }[name] ?? BODY; };
/**
 * `size` is how big it should be in metres, where a gap keeps the proportions; `turn` points it down the street, away from the player; `up` is how far its middle is
 * off the ground. `most` is how many triangles it may have close by and far off, and `crease` smooths corners up to that sharp (as a cosine).
 */
const THINGS = {
  saloon: { file: 'car1.glb', turn: Math.PI, size: [0, 0, 4.3], up: .75, most: [1500, 420], look: car() },
  suv: { file: 'suv.glb', turn: Math.PI, size: [0, 0, 4.4], up: .75, most: [1700, 460], look: car() },
  taxi: { file: 'taxi.glb', turn: Math.PI, size: [0, 0, 4.3], up: .75, most: [1700, 460], look: car({ Yellow: { rough: .26, metal: .3, colour: [.72, .4, .015] } }) },
  hero: { file: 'sports.glb', turn: Math.PI, size: [0, 0, 4.3], up: -.17, most: [2600], crease: .5, look: car(), only: (node) => !/Wheel/.test(node) },
  wheel: { file: 'sports.glb', turn: Math.PI, size: [0, .64, 0], up: .32, most: [300], look: car(), only: (node) => /FrontRight/.test(node), middle: true },
  bus: { file: 'bus.glb', turn: Math.PI, size: [2.7, 0, 10], up: 1.65, most: [1500, 420], tall: 3.3, look: (c) => (c[2] > c[0] + 12 || Math.max(...c) < 90 ? GLASS : Math.max(...c) - Math.min(...c) > 60 ? { rough: .5, colour: c.map((v) => (v / 255) ** 2.2) } : Math.max(...c) > 200 ? RED : GUN) },
  lamp: { file: 'lamp.glb', turn: -Math.PI / 2, size: [0, 6.8, 0], up: 3.4, most: [292, 90], pole: true, look: (n) => (n === 'Light' ? { rough: .4, glow: 4, colour: [1, .69, .35] } : IRON) },
  bin: { file: 'bin.glb', turn: Math.PI / 2, size: [0, 1, 0], up: .5, most: [150], look: (n) => (n === 'Black' ? TRIM : { rough: .5, metal: .4, colour: [.03, .05, .045] }) },
  cone: { file: 'cone.glb', turn: 0, size: [0, .72, 0], up: .36, most: [134], look: (c) => (c[0] > c[2] + 60 ? { rough: .5, glow: .12, colour: [1, .076, .004] } : Math.max(...c) > 170 ? WHITE : TRIM) },
  barrier: { file: 'barrier.glb', turn: 0, size: [2.2, 0, 0], up: .5, most: [364], look: (c) => (c[0] > c[2] + 60 ? { rough: .45, colour: [.6, .03, .01] } : Math.max(...c) > 190 ? WHITE : STEEL) },
  stall: { file: 'stall.glb', turn: 0, size: [2.5, 2.5, 1.8], up: 1.25, most: [1000, 260], look: (n) => (n === 'RoofTiles_Red' ? { paint: 1, rough: .85, colour: [1, 1, 1] } : n === 'Beige' ? WHITE : WOOD) },
  table: { file: 'table.glb', turn: 0, size: [.9, .76, .9], up: .5, most: [260, 60], look: () => WOOD },
  bench: { file: 'bench.glb', turn: 0, size: [0, 0, 1.8], up: .45, most: [288, 60], tall: .98, look: (n) => (n === 'mat20' ? WOOD : IRON) },
  post: { file: 'post.glb', turn: -Math.PI / 2, size: [0, 1.5, 0], up: .8, most: [200], look: (n) => (n === 'mat5' ? { rough: .35, metal: .1, colour: [.53, .008, .005] } : n === 'mat21' ? WHITE : n === 'mat4' ? TRIM : { rough: .35, metal: .1, colour: [.42, .006, .004] }) },
  shelf: { file: 'shelf.glb', turn: 0, size: [.84, 1.98, 2.96], up: 1, most: [160], look: (n) => (/Blue|Black/.test(n) ? null : WOOD) },   // its posts are full of tiny holes, so models.ts gives it plain ones
};
async function street() {
  const pack = new Pack(), looks = [], models = {}, look = (l) => { const full = [...l.colour.map((v) => +v.toFixed(4)), l.paint ?? 0, l.rough ?? .5, l.metal ?? 0, l.glow ?? 0], k = looks.findIndex((o) => o.join() === full.join()); return k >= 0 ? k : looks.push(full) - 1; };
  for (const [name, t] of Object.entries(THINGS)) {
    const g = await read(t.file), rows = [], index = [], v = new THREE.Vector3(), n = new THREE.Vector3(), spin = new THREE.Matrix4().makeRotationY(t.turn);
    g.scene.traverse((o) => {
      if (!o.isMesh) return; const node = [o.name, o.parent?.name].join(' '); if (t.only && !t.only(node)) return;
      const geo = o.geometry.attributes.normal ? o.geometry : (() => { const q = o.geometry.toNonIndexed(); q.computeVertexNormals(); return q; })(), { position: p, normal: d, uv } = geo.attributes, m = spin.clone().multiply(o.matrixWorld), turn = new THREE.Matrix3().getNormalMatrix(m), list = geo.index ? [...geo.index.array] : Array.from({ length: p.count }, (_, i) => i);
      const picture = g.picture(o.material), pick = picture && png(picture), kind = pick ? BODY : t.look(o.material.name, node); if (!kind) return; const plain = look(kind);
      // Where the colour comes from a picture, each triangle takes the one in its middle.
      for (let i = 0; i < list.length; i += 3) { const c = [list[i], list[i + 1], list[i + 2]], l = pick ? look(t.look(pick(c.reduce((s, k) => s + uv.getX(k), 0) / 3, c.reduce((s, k) => s + uv.getY(k), 0) / 3))) : plain; for (const k of c) { v.fromBufferAttribute(p, k).applyMatrix4(m); n.fromBufferAttribute(d, k).applyMatrix3(turn).normalize(); index.push(rows.length); rows.push([v.x, v.y, v.z, n.x, n.y, n.z, l]); } }
    });
    const low = [0, 1, 2].map((k) => Math.min(...rows.map((r) => r[k]))), high = [0, 1, 2].map((k) => Math.max(...rows.map((r) => r[k]))), even = t.size.map((s, k) => s && s / (high[k] - low[k])), one = even.find((s) => s), by = even.map((s) => s || one);
    if (t.tall) by[1] = t.tall / (high[1] - low[1]);
    const foot = t.pole ? rows.filter((r) => r[1] < low[1] + (high[1] - low[1]) * .1) : rows, mid = [0, 2].map((k) => (Math.min(...foot.map((r) => r[k])) + Math.max(...foot.map((r) => r[k]))) / 2);
    for (const r of rows) { r[0] = (r[0] - mid[0]) * by[0]; r[1] = (r[1] - low[1]) * by[1] - t.up; r[2] = (r[2] - mid[1]) * by[2]; for (const k of [0, 1, 2]) r[3 + k] /= by[k]; const l = Math.hypot(r[3], r[4], r[5]) || 1; for (const k of [3, 4, 5]) r[k] /= l; }
    const whole = weld(rows, index), near = carve(whole, t.most[0], .04, t.crease, !!t.crease), all = [near]; if (t.most[1]) all.push(carve(near, t.most[1], .12));
    models[name] = all.map((m) => pack.mesh(m, { look: (r) => Uint8Array.from(r.map((c) => c[6])) }));
    const span = [0, 1, 2].map((k) => { const c = near.rows.map((r) => r[k]); return `${Math.min(...c).toFixed(2)}..${Math.max(...c).toFixed(2)}`; }); console.log(name.padEnd(8), `${whole.index.length / 3} -> ${all.map((m) => m.index.length / 3).join(', ')} triangles`, span.join('  '));
    if (name === 'lamp') { const bulb = near.rows.filter((r) => looks[r[6]][6] > 1); console.log('  light at', [0, 1, 2].map((k) => (bulb.reduce((s, r) => s + r[k], 0) / bulb.length + (k === 1 ? t.up : 0)).toFixed(2)).join(' ')); }
  }
  pack.save('street.bin', { looks, models });
}

// People
const PEOPLE = ['Female_Adult_05', 'Male_Adult_04', 'Business_Female_02', 'Male_Adult_14', 'Female_Adult_07', 'Male_Adult_17'];
const BONES = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', ...['L', 'R'].flatMap((s) => ['Clavicle', 'UpperArm', 'Forearm', 'Hand', 'Thigh', 'Calf', 'Foot'].map((b) => `${s}_${b}`))].map((b) => `Bip01_${b}`);
/** How many moments of each movement to keep. One more is added at the end, the same as the first, so it joins up. */
const MOVES = { idle: 8, walk: 16, run: 12, fall: 8, lie: 1 }, ROWS = Object.values(MOVES).reduce((s, n) => s + n + 1, 0);
/** Where each person's body, head and hair go in the shared picture, in pixels: x, y, size. */
const SHEET = [2048, 1024], tile = (i, part) => (part === 'body' ? [i % 3 * 512, Math.floor(i / 3) * 512, 512] : part === 'head' ? [1536 + i % 2 * 256, Math.floor(i / 2) * 256, 256] : [1536 + i % 4 * 128, 768 + Math.floor(i / 4) * 128, 128]);
const half = (v) => THREE.DataUtils.toHalfFloat(v);

async function people() {
  const pack = new Pack(), table = { bones: BONES.length, rows: ROWS, moves: {}, people: [] }, frames = new Uint16Array(PEOPLE.length * ROWS * BONES.length * 3 * 4), pictures = [];
  let start = 0; for (const [k, n] of Object.entries(MOVES)) { table.moves[k] = [start, n]; start += n + 1; }
  const clips = Object.fromEntries(await Promise.all(['female', 'male'].map(async (s) => {
    const { animations } = await read(`rocketbox-anims-${s}.glb`), b = file(`${s[0]}_run_neutral.max.fbx`), run = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '').animations[0], find = (n) => run.tracks.find((t) => t.name === n);
    // Microsoft's own run keeps its movement on a bone above the hips, in centimetres. Here the hips carry it, in metres.
    const lead = find('Bip01.quaternion'), hips = find('Bip01_Pelvis.quaternion'), place = find('Bip01.position'), a = new THREE.Quaternion(), q = new THREE.Quaternion(), turn = Float32Array.from(lead.values);
    for (let i = 0; i < turn.length; i += 4) a.fromArray(lead.values, i).multiply(q.fromArray(hips.values, i)).toArray(turn, i);
    const far = (t) => Math.hypot(t.values.at(-3) - t.values[0], t.values.at(-1) - t.values[2]), walk = animations.find((c) => c.name === 'walk');
    return [s, { idle: animations.find((c) => c.name === 'idle_breathe'), walk, run: new THREE.AnimationClip('run', run.duration, [new THREE.QuaternionKeyframeTrack('Bip01_Pelvis.quaternion', lead.times, turn), new THREE.VectorKeyframeTrack('Bip01_Pelvis.position', place.times, place.values.map((v) => v / 100)), ...run.tracks.filter((t) => t.name.endsWith('.quaternion') && !/^Bip01\.|Pelvis|Footsteps/.test(t.name))]), stride: { walk: far(walk.tracks.find((t) => t.name === 'Bip01_Pelvis.position')), run: far(place) / 100 } }];
  })));

  for (const [who, id] of PEOPLE.entries()) {
    const g = await read(`${id}.low.glb`), bones = Object.fromEntries(BONES.map((b) => [b, g.scene.getObjectByName(b)])), rest = Object.fromEntries(BONES.map((b) => [b, bones[b].matrixWorld.clone().invert()]));
    /** The nearest bone that is kept: fingers go with the hand, the face with the head. */
    const keep = (b) => { let o = b; while (o && !BONES.includes(o.name)) o = o.parent; return Math.max(0, BONES.indexOf(o?.name)); }, parts = [];
    g.scene.traverse((o) => {
      if (!o.isSkinnedMesh || /glasses/.test(o.material.name)) return; const { position: p, normal: d, uv, skinIndex: s, skinWeight: w } = o.geometry.attributes, part = o.material.name.split('_').pop(), [x, y, size] = tile(who, part === 'opacity' ? 'hair' : part), rows = [], v = new THREE.Vector3(), n = new THREE.Vector3(), map = o.skeleton.bones.map(keep), m = new THREE.Matrix4();
      for (let i = 0; i < p.count; i++) {
        const sum = new Array(BONES.length).fill(0); let most = 0, main = 0; for (let k = 0; k < 4; k++) { const by = w.getComponent(i, k), b = s.getComponent(i, k); sum[map[b]] += by; if (by > most) { most = by; main = b; } }
        o.applyBoneTransform(i, v.fromBufferAttribute(p, i)).applyMatrix4(o.matrixWorld); n.fromBufferAttribute(d, i).transformDirection(m.multiplyMatrices(o.skeleton.bones[main].matrixWorld, o.skeleton.boneInverses[main]));
        const [a, b] = sum.map((by, k) => [by, k]).sort((q, r) => r[0] - q[0]), share = a[0] / (a[0] + b[0]);
        rows.push([v.x, v.y, v.z, n.x, n.y, n.z, (x + THREE.MathUtils.clamp(uv.getX(i), .002, .998) * size) / SHEET[0], (y + THREE.MathUtils.clamp(uv.getY(i), .002, .998) * size) / SHEET[1], a[1], share > .97 ? a[1] : b[1], share > .97 ? 1 : share]);
      }
      const spill = Math.max(...rows.map((_, i) => Math.max(-uv.getX(i), uv.getX(i) - 1, -uv.getY(i), uv.getY(i) - 1))); if (spill > .01) console.log(`  ${id} ${part}: picture repeats by ${spill.toFixed(2)}`);
      parts.push({ part, rows, index: [...o.geometry.index.array] }); pictures.push({ x, y, size, clear: part === 'opacity', data: g.picture(o.material).toString('base64') });
    });
    const level = (most, flags) => { const rows = [], index = []; for (const p of parts) { const t = thin(p, most[p.part], [.25, .25, .25, 1.5, 1.5], flags); index.push(...t.index.map((i) => i + rows.length)); rows.push(...t.rows.map((r) => [...r])); } return { rows, index }; };
    const levels = [level({ body: 1300, head: 620, opacity: 320 }, ['LockBorder']), level({ body: 330, head: 110, opacity: 90 }, []), level({ body: 150, head: 50, opacity: 30 }, ['Permissive'])];

    // Plays every movement on this person's own bones, and writes down how each one has moved from rest.
    const set = clips[/Female/.test(id) ? 'female' : 'male'], mixer = new THREE.AnimationMixer(g.scene), hips = bones.Bip01_Pelvis, body = levels[0].rows, M = new THREE.Matrix4(), V = new THREE.Vector3(), out = new THREE.Vector3(), flip = new THREE.Matrix4().makeRotationY(Math.PI);
    for (const [move, count] of Object.entries(MOVES)) {
      const clip = set[move === 'fall' ? 'run' : move === 'lie' ? 'idle' : move]; mixer.stopAllAction(); mixer.clipAction(clip).reset().play(); const poses = []; let low = 9;
      for (let k = 0; k < count; k++) {
        mixer.setTime(clip.duration * k / count); hips.position.x = hips.position.z = 0; g.scene.updateMatrixWorld(true);
        const swing = (bone, x, z) => { const b = bones[`Bip01_${bone}`], over = b.parent.getWorldQuaternion(new THREE.Quaternion()); b.quaternion.premultiply(over).premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, 0, z))).premultiply(over.clone().invert()); g.scene.updateMatrixWorld(true); }, turn = k / count * Math.PI * 2;
        if (move === 'fall') for (const [s, d] of [['L', 1], ['R', -1]]) swing(`${s}_UpperArm`, -.5 + .4 * Math.sin(turn + d), d * (1.5 + .35 * Math.cos(turn + d)));   // knocked off their feet: arms flung up and out
        if (move === 'lie') { swing('L_UpperArm', 0, 1.7); swing('R_UpperArm', 0, -.7); swing('L_Thigh', 0, .22); swing('R_Thigh', 0, -.3); swing('R_Calf', 0, .45); }
        const pose = BONES.map((b) => new THREE.Matrix4().multiplyMatrices(bones[b].matrixWorld, rest[b])); poses.push(pose);
        for (const r of body) { V.set(r[0], r[1], r[2]); let y = 0; for (const [b, by] of [[r[8], r[10]], [r[9], 1 - r[10]]]) if (by) y += out.copy(V).applyMatrix4(pose[b]).y * by; low = Math.min(low, y); }
      }
      // Feet on the ground, facing away, and measured from the middle, because people get knocked over.
      const move0 = new THREE.Matrix4().makeTranslation(0, -(move === 'fall' || move === 'lie' ? .02 : low) - .9, 0).multiply(flip), home = new THREE.Matrix4().makeTranslation(0, -.9, 0).multiply(flip).invert();
      for (let k = 0; k <= count; k++) poses[k % count].forEach((pose, b) => { const e = M.copy(move0).multiply(pose).multiply(home).elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) frames[((who * ROWS + table.moves[move][0] + k) * BONES.length * 3 + b * 3 + r) * 4 + c] = half(e[c * 4 + r]); });
    }
    for (const l of levels) for (const r of l.rows) { V.set(r[0], r[1], r[2]).applyMatrix4(flip); r[0] = V.x; r[1] = V.y - .9; r[2] = V.z; r[3] *= -1; r[5] *= -1; }
    table.people.push({ stride: { walk: +set.stride.walk.toFixed(3), run: +set.stride.run.toFixed(3) }, levels: levels.map((l) => pack.mesh(l, { uv: (rows) => Uint16Array.from(rows.flatMap((r) => [r[6] * 65535, r[7] * 65535])), bone: (rows) => Uint8Array.from(rows.flatMap((r) => [r[8], r[9], Math.round(r[10] * 255), 0])) })) });
    console.log(id.padEnd(20), `${parts.reduce((s, p) => s + p.index.length / 3, 0)} -> ${levels.map((l) => l.index.length / 3).join(', ')} triangles, ${levels[0].rows.length} corners, walks ${set.stride.walk.toFixed(2)} m and runs ${set.stride.run.toFixed(2)} m a stride`);
  }
  table.frames = pack.add(frames); pack.save('people.bin', table); return pictures;
}

/** Browsers can draw WebP pictures and Node cannot, so a page puts the clothes and faces together and sends them back. */
function draw(pictures) {
  const page = `<!doctype html><meta charset="utf-8"><title>Drawing...</title><canvas id="c" width="${SHEET[0]}" height="${SHEET[1]}" style="max-width:100%;background:#567"></canvas><script type="module">
    const g = c.getContext('2d'); for (const p of await (await fetch('/pictures')).json()) { const i = await createImageBitmap(await (await fetch('data:image/webp;base64,' + p.data)).blob()); if (!p.clear) { g.fillStyle = '#000'; g.fillRect(p.x, p.y, p.size, p.size); } g.imageSmoothingQuality = 'high'; g.drawImage(i, p.x, p.y, p.size, p.size); }
    c.toBlob(async (b) => { await fetch('/done', { method: 'POST', body: b }); document.title = 'Done'; }, 'image/webp', .8);</script>`;
  const server = http.createServer((q, r) => {
    if (q.url === '/pictures') return r.end(JSON.stringify(pictures)); if (q.method !== 'POST') { r.setHeader('content-type', 'text/html'); return r.end(page); }
    const parts = []; q.on('data', (d) => parts.push(d)); q.on('end', () => { const all = Buffer.concat(parts); fs.writeFileSync(to + 'people.webp', all); console.log(`people.webp  ${(all.length / 1024).toFixed(0)} KB`); r.end(); server.close(); setTimeout(() => process.exit(), 200); });
  }).listen(5299, '127.0.0.1', () => console.log('Now open http://127.0.0.1:5299 in a browser to draw people.webp'));
}

await street();
draw(await people());
