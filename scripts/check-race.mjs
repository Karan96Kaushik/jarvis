// Drives Wrecklight through its city for a few minutes without a browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
globalThis.self ??= globalThis;   // the model reader expects a browser
const { CFG, HOUSES, Race, SIGNS } = await import('../src/wrecklight/race.ts'), { house, tree } = await import('../src/wrecklight/town.ts');

const dice = (seed) => { for (let i = 0; i < 9; i++) seed = (seed * 16807) % 2147483647; return () => (seed = (seed * 16807) % 2147483647) / 2147483647; };
const seen = new Set(), signs = new Set(); let most = 0, smashed = 0, people = 0, through = 0;
const WAYS = { straight: () => 0, weaving: (t) => Math.sin(t / 60), wide: (t) => Math.sin(t / 200) * 1.4 };
for (const craft of ['car', 'ship']) for (const [way, steer] of Object.entries(WAYS)) for (let seed = 1; seed <= 3; seed++) {
  const r = new Race(dice(seed * 977)); r.craft = craft; let stuck = 0, longest = 0;
  for (let t = 0; t < 75 * 60; t++) {
    r.step(1 / 60, { steer: steer(t), lift: Math.sin(t / 83), boost: t % 1200 > 900, hands: true });
    for (const h of r.take()) { seen.add(h.type); if (h.type === 'through') signs.add(SIGNS[h.word]); }
    for (const v of [r.x, r.y, r.vx, r.vy, r.speed, r.far]) assert.ok(Number.isFinite(v));
    const [half, long] = craft === 'car' ? [1, 2.1] : [1.35, 2]; stuck = r.stuck ? stuck + 1 : 0; longest = Math.max(longest, stuck); most = Math.max(most, r.things.length);
    assert.ok(Math.abs(r.x) <= CFG.deep + .01 && r.y >= -.01 && r.y < 4 && r.speed >= 0 && r.speed <= CFG.boost + 1, `${craft} ${r.x} ${r.y} ${r.speed}`);
    // Never inside a solid building, and no building stretched out of shape to fill its plot.
    if (t % 600 === 0) for (const b of r.buildings) if (b.place === 'house') { const k = b.hz * 2 / HOUSES[b.style].long; assert.ok(k > .75 && k < 1.35, `${HOUSES[b.style].name} stretched by ${k.toFixed(2)}`); }
    for (const b of r.buildings) assert.ok(b.open || Math.abs(b.x - r.x) > b.hx + half - .1 || Math.abs(b.z) > b.hz + long - .3, `${craft} ${way} in a wall at ${r.x.toFixed(1)}, ${b.z.toFixed(1)}`);
  }
  // A wall always lets go of the car again, and driving straight on never meets one.
  assert.ok(longest < 60 * 4, `${craft} ${way} stuck for ${longest / 60} s`); if (way === 'straight') assert.equal(longest, 0);
  assert.ok(r.far > 700 && r.smashed > 12, `${craft} ${way} went ${r.far} and smashed ${r.smashed}`); smashed += r.smashed; people += r.people; through += r.through;
}
for (const type of ['smash', 'knock', 'ram', 'bowl', 'crash', 'scrape', 'boost', 'through']) assert.ok(seen.has(type), type);
assert.ok(people > 60 && through > 40 && signs.has('MARKET') && signs.size > 3, `${people} people, ${through} buildings`); assert.ok(most < 760, `${most} things at once`);

// A slow display covers the same ground as a fast one.
const go = (fps) => { const r = new Race(dice(5)); for (let i = 0; i < 20 * fps; i++) r.step(1 / fps, { steer: 0, lift: 0, boost: false, hands: true }); return r.far; };
assert.ok(Math.abs(go(60) / go(30) - 1) < .08); assert.ok(go(60) > 200);
// Handling on an empty street: gentle speeds, straightens up at once, changes direction quickly.
const road = () => { const r = new Race(() => .5); r.fill = () => {}; r.traffic = () => {}; r.things = []; r.buildings = []; return r; };
const drive = (r, seconds, steer, boost = false) => { for (let i = 0; i < seconds * 120; i++) r.step(1 / 120, { steer, lift: 0, boost, hands: true }); };
const calm = road(); drive(calm, 8, 0); assert.ok(calm.speed * 3.6 > 45 && calm.speed * 3.6 < 60, `${calm.speed * 3.6} km/h`);
const slide = road(); drive(slide, 3, 0); slide.x = 0; slide.vx = 9; drive(slide, 1, 0); assert.ok(slide.x < 1, `slid ${slide.x}`);
const turn = road(); drive(turn, 3, 0); turn.x = 5; turn.vx = 9; drive(turn, .15, -1); assert.ok(turn.vx < 0, `still going ${turn.vx}`);
// Someone in front of the car is hit, and only once.
const one = road(); drive(one, 3, 0); one.person(one.x, -12); one.things[0].nerve = 0; drive(one, 2, 0); assert.equal(one.people, 1); assert.ok(one.things.length === 0 || one.things[0].loose > 0);
// Someone who sees it coming gets out of the way.
const quick = road(); drive(quick, 3, 0); quick.person(quick.x + .9, -14); quick.things[0].nerve = 14; drive(quick, 2, 0); assert.equal(quick.people, 0);
// With no hands in view it slows down and drifts back to its lane.
const idle = new Race(dice(3)); idle.x = 6; for (let i = 0; i < 1200; i++) idle.step(1 / 60, { steer: 0, lift: 0, boost: false, hands: false });
assert.ok(Math.abs(idle.x - CFG.home) < 3 && idle.speed < CFG.cruise);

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
console.log({ mostThings: most, smashedPerRun: Math.round(smashed / 18), peoplePerRun: Math.round(people / 18), buildingsPerRun: +(through / 18).toFixed(1), signs: signs.size });
