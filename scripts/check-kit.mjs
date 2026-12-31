// Checks Wrecklight's downloaded models, without a browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
globalThis.self ??= globalThis;   // the model reader expects a browser
const { HOUSES } = await import('../src/wrecklight/blocks.ts'), { house, tree } = await import('../src/wrecklight/town.ts');

// The downloaded models: everything is there, light enough, and nobody has a hand or a face pulled out of place in any movement.
const pack = (name) => { const b = zlib.gunzipSync(fs.readFileSync(new URL(`../src/wrecklight/assets/${name}`, import.meta.url))), n = b.readUInt32LE(0); return { table: JSON.parse(b.subarray(4, 4 + n)), at: 4 + n, data: b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; };
const half = (v) => { const e = v >> 10 & 31, f = v & 1023; return (v >> 15 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + f / 1024) : f * 2 ** -24); };
const { table: { models } } = pack('street.bin'); for (const [name, levels] of Object.entries(models)) for (const m of levels) assert.ok(m.triangles > 20 && m.triangles < 1800, `${name} has ${m.triangles} triangles`);
const { table: crowd, at, data } = pack('people.bin'), wide = crowd.bones * 3, moves = new Uint16Array(data, at + crowd.frames, wide * crowd.rows * crowd.people.length * 4), limits = [2500, 1000, 260];
crowd.people.forEach((p, who) => p.levels.forEach((m, level) => {
  assert.ok(m.triangles > 150 && m.triangles < limits[level], `person ${who} has ${m.triangles} triangles at level ${level}`); const place = new Uint16Array(data, at + m.place, m.corners * 3), bone = new Uint8Array(data, at + m.bone, m.corners * 4);
  for (const [name, [first, rows]] of Object.entries(crowd.moves)) for (let row = first; row < first + rows; row += 3) for (let i = 0; i < m.corners; i++) {
    const from = [0, 1, 2].map((k) => place[i * 3 + k] / 65535 * m.size + m.low[k]), to = [0, 0, 0], much = bone[i * 4 + 2] / 255;
    for (const [b, by] of [[bone[i * 4], much], [bone[i * 4 + 1], 1 - much]]) for (let r = 0; r < 3; r++) { const q = ((who * crowd.rows + row) * wide + b * 3 + r) * 4; to[r] += by * (half(moves[q]) * from[0] + half(moves[q + 1]) * from[1] + half(moves[q + 2]) * from[2] + half(moves[q + 3])); }
    assert.ok(Math.hypot(...to) < 1.25, `person ${who}, level ${level}, ${name}: a corner is ${Math.hypot(...to).toFixed(2)} m from their middle`);
  }
}));
// The buildings and trees: the size the city expects, light enough on phones and computers, with windows, and nothing sticking out of the plot.
const unzip = (name) => { const b = zlib.gunzipSync(fs.readFileSync(new URL(`../src/wrecklight/assets/town/${name}.bin`, import.meta.url))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, count = (g) => g.attributes.position.count / 3;
for (const light of [false, true]) {
  const limits = light ? [2300, 950] : [3400, 1250];
  for (const h of HOUSES) {
    const { whole, above } = await house(h.name, unzip(h.name), light); assert.equal(!!above, 'upper' in h, h.name);
    for (const [b, tall] of [[whole, h.tall], ...(above ? [[above, h.upper]] : [])]) {
      assert.ok(Math.abs(b.long / h.long - 1) < .03 && Math.abs(b.tall / tall - 1) < .03, `${h.name} is ${b.long.toFixed(1)} by ${b.tall.toFixed(1)} m`); assert.ok(b.windows > 3, `${h.name} has ${b.windows} windows`);
      b.levels.forEach((g, i) => { g.computeBoundingBox(); const { min, max } = g.boundingBox; assert.ok(count(g) > 200 && count(g) < limits[i], `${h.name} has ${count(g)} triangles at level ${i}`); assert.ok(g.attributes.position.array.every(Number.isFinite) && max.z < 9 && min.z > -7.7 && max.x - min.x < h.long * 1.06, `${h.name} does not fit its plot`); });
    }
  }
  for (const name of ['tree1', 'tree2']) (await tree(unzip(name), light)).forEach((g, i) => { const n = count(g); assert.ok(n > 90 && n < (i ? 260 : 1100), `${name} has ${n} triangles at level ${i}`); });
}
console.log({ models: Object.keys(models).length, people: crowd.people.length, buildings: HOUSES.length });
