// Drives Wrecklight through its city for a few minutes without a browser.
import assert from 'node:assert/strict';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
const { CFG, HOUSES, MAP, Plan, Race, SIGNS } = await import('../src/wrecklight/race.ts');

const dice = (seed) => { for (let i = 0; i < 9; i++) seed = (seed * 16807) % 2147483647; return () => (seed = (seed * 16807) % 2147483647) / 2147483647; };
const within = (b, x, z, more = 0) => Math.abs(b.x - x) < b.hx + more && Math.abs(b.z - z) < b.hz + more, held = (more = {}) => ({ steer: 0, drive: 1, lift: 0, boost: false, hands: true, ...more });

// Drives about in every way, for a few minutes in all. The car and the ship each get a thread, to save time.
const seen = new Set(), signs = new Set(), all = { smashed: 0, people: 0, through: 0 }; let peak = 0, slowest = 0;
const WAYS = { straight: () => ({}), weaving: (t) => ({ steer: Math.sin(t / 60) }), wide: (t) => ({ steer: Math.sin(t / 170) * 1.2 }), backwards: (t) => ({ drive: t % 700 > 420 ? -1 : 1, steer: Math.sin(t / 90) }) };
const trip = (craft, way) => { const how = WAYS[way]; for (let seed = 1; seed <= 3; seed++) {
  const r = new Race(dice(seed * 977)); r.craft = craft; const reaches = [], half = craft === 'car' ? 1 : 1.35, arm = (craft === 'car' ? 2.1 : 2) - half; let wait = 0, still = 0, out = -1;
  for (let t = 0; t < 50 * 60; t++) {
    // Backs out when it is stuck, as a player would.
    const plan = how(t); if (r.stuck > .8) { out = wait > 0 ? -out : -(plan.drive ?? 1); wait = 70; r.stuck = 0; } const from = performance.now(); r.step(1 / 60, held({ lift: Math.sin(t / 83), boost: t % 1200 > 900, ...(wait-- > 0 ? { drive: out, steer: .8 } : plan) })); slowest = Math.max(slowest, performance.now() - from);
    for (const h of r.take()) { seen.add(h.type); if (h.type === 'through') signs.add(SIGNS[h.word]); }
    for (const v of [r.x, r.y, r.z, r.vx, r.vz, r.heading, r.speed, r.reach]) assert.ok(Number.isFinite(v)); still = Math.abs(r.speed) < .5 ? still + 1 : 0; assert.ok(still < 60 * 8, `${craft} ${way} cannot get away`);
    assert.ok(r.speed <= CFG.boost + 1 && r.speed >= -CFG.boost && r.y >= -.01 && r.y < 4); peak = Math.max(peak, r.things.length); reaches.push(r.reach);
    if (t % 5 === 0) for (const k of [1, 0, -1]) for (const b of r.buildings) assert.ok(b.open || !within(b, r.x - Math.sin(r.heading) * arm * k, r.z - Math.cos(r.heading) * arm * k, half * .5), `${craft} ${way} in a wall`);
    // There is always city on every side, as far as it is meant to reach.
    if (t % 300 === 299) for (let a = 0; a < 6.3; a += .4) { const x = r.x + Math.cos(a) * r.reach * .85, z = r.z + Math.sin(a) * r.reach * .85; assert.ok(r.blocks.has(`${r.plan.left(x)},${r.plan.above(z)}`), 'a hole in the city'); }
  }
  assert.ok(r.far > 200, `${craft} ${way} went ${r.far}`); assert.ok(r.blocks.size < 45, `${r.blocks.size} blocks`); for (const k of Object.keys(all)) all[k] += r[k]; if (way === 'straight') assert.ok(Math.max(...reaches) > 185, 'grows with speed');
} };
if (!isMainThread) { for (const way of Object.keys(WAYS)) trip(workerData, way); parentPort.postMessage({ seen, signs, all, peak, slowest }); process.exit(); }
const trips = Promise.all(['car', 'ship'].map((craft) => new Promise((done, fail) => { const w = new Worker(new URL(import.meta.url), { workerData: craft }); w.once('message', done); w.once('error', fail); })));

// The map: the same place always comes back the same, every sort of block turns up, and nothing is stretched, overlaps or stands in the road.
const sorts = new Set(); let closed = 0, most = 0, blocks = 0;
for (let seed = 1; seed <= 6; seed++) {
  const plan = new Plan(seed * 7919); assert.notDeepEqual(plan.block(0, 0), new Plan(seed * 7919 + 1).block(0, 0));
  for (let i = -5; i < 5; i++) for (let j = -5; j < 5; j++) {
    const b = plan.block(i, j); blocks++; sorts.add(b.sort); most = Math.max(most, b.things.length); if (blocks % 10 === 0) assert.deepEqual(plan.block(i, j), b);
    for (const h of b.buildings) {
      assert.ok(h.x - h.hx > b.x0 - .01 && h.x + h.hx < b.x1 + .01 && h.z - h.hz > b.z0 - .01 && h.z + h.hz < b.z1 + .01, `${h.place} outside block ${b.key}`);
      if (h.place === 'house') { const k = (h.side % 2 ? h.hz : h.hx) * 2 / HOUSES[h.style].long; assert.ok(k > .72 && k < 1.4, `${HOUSES[h.style].name} stretched by ${k.toFixed(2)}`); }
      for (const o of b.buildings) if (o !== h) assert.ok(Math.abs(o.x - h.x) > o.hx + h.hx - .01 || Math.abs(o.z - h.z) > o.hz + h.hz - .01, `${h.place} and ${o.place} overlap in ${b.sort} ${b.key}`);
    }
    for (const t of b.things) { assert.ok([t.x, t.z, t.face].every(Number.isFinite)); if (t.kind !== 'glass') assert.ok(!b.buildings.some((h) => !h.open && within(h, t.x, t.z)), `${t.kind} inside a building`); }
    if (b.sort === 'court') assert.ok(b.buildings.filter((h) => h.open).length > 1, 'a courtyard needs a way out');
    const ways = [0, 1, 2, 3].filter((d) => plan.open(i, j, d)).length; assert.ok(ways > 1); if (ways < 4) closed++;
    assert.ok(plan.x(i + 1) - plan.x(i) > 80 && plan.left(plan.x(i) + 1) === i && plan.above(plan.z(j) + 1) === j);
  }
}
assert.equal(sorts.size, 4); assert.ok(closed > blocks * .1, `${closed} junctions with a closed street`);

// Handling on open ground.
const road = (craft = 'car') => { const r = new Race(dice(5)); r.craft = craft; r.grow = () => false; r.shrink = r.around = r.traffic = () => {}; r.things = []; r.buildings = []; r.solids = []; r.open = []; r.x = r.z = 0; return r; };
const drive = (r, seconds, more = {}, fps = 120) => { for (let i = 0; i < seconds * fps; i++) r.step(1 / fps, held(more)); return r; };
const go = (fps) => drive(road(), 10, {}, fps).far; assert.ok(Math.abs(go(60) / go(30) - 1) < .03, 'a slow display covers the same ground');
const calm = drive(road(), 8); assert.ok(calm.speed * 3.6 > 48 && calm.speed * 3.6 < 56 && calm.z < -80 && Math.abs(calm.x) < .1);
// Stopping: from full speed within three car lengths, and it stays put.
const from = calm.z; drive(calm, 1.5, { drive: 0 }); assert.equal(calm.speed, 0); assert.ok(from - calm.z < 13, `took ${from - calm.z} m to stop`); const rest = calm.z; drive(calm, 2, { drive: 0, steer: 1 }); assert.ok(Math.abs(calm.z - rest) < .01 && Math.abs(calm.x) < .1);
// Reversing goes back the way it came, no faster than it should. Going forward to reverse passes through a stop.
drive(calm, 4, { drive: -1 }); assert.ok(calm.z > rest + 15 && calm.speed < -5 && calm.speed >= -CFG.back - .01);
// Turning: right is right, a corner fits in a street, and full circles come round again. In reverse the tail goes the way you steer.
const right = drive(road(), 3); let turned = right.heading, took = 0; while (right.heading > turned - Math.PI / 2) { drive(right, .05, { steer: 1 }); took += .05; } assert.ok(right.vx > 10 && took < 2.4, `a corner took ${took.toFixed(2)} s`);
const tail = drive(road(), 3, { drive: -1, steer: 1 }); assert.ok(tail.heading > .5 && tail.x > 1, `reversed to ${tail.x}`);
const spin = drive(road('ship'), 3, { drive: 0, steer: 1 }); assert.ok(spin.heading < -3 && Math.hypot(spin.x, spin.z) < .1, 'the ship turns on the spot');
// Nobody driving: it rolls to a stop, and the city draws in.
const big = drive(new Race(dice(3)), 1); big.reach = CFG.far; for (let i = 0; i < 900; i++) big.step(1 / 60, held({ hands: false })); assert.equal(big.speed, 0); assert.ok(big.reach < CFG.near + 3 && [...big.blocks.values()].every((b) => big.distance(b) <= big.reach + 46), 'contracts');
// What was broken stays broken after driving away and back, and the rest of the block is as it was.
const back = new Race(dice(8)), home = [...back.blocks.values()][0], was = home.things.length, lost = back.things.filter((t) => t.home === home && t.kind !== 'person').slice(0, 5); lost.forEach((t) => back.smash(t, [0, 0], 1)); back.step(1 / 60, held({ drive: 0 }));
const spot = [back.x, back.z]; back.x += 3000; for (let i = 0; i < 400; i++) back.step(1 / 60, held({ drive: 0 })); assert.ok(!back.blocks.has(home.key)); [back.x, back.z] = spot; for (let i = 0; i < 400; i++) back.step(1 / 60, held({ drive: 0 })); assert.equal(back.blocks.get(home.key).things.length, was - 5);

const { thing } = await import('../src/wrecklight/blocks.ts'), body = (x, z, nerve) => thing('person', x, z, 1, { nerve });
// Someone in front of the car is hit, and only once. Someone behind it is hit in reverse. Someone who sees it coming gets out of the way.
const one = drive(road(), 3); one.things = [body(one.x, one.z - 12, 0)]; drive(one, 2); assert.equal(one.people, 1); assert.ok(one.things[0].loose > 0 && one.things[0].z < one.z + 12);
const rear = drive(road(), 2, { drive: -1 }); rear.things = [body(rear.x, rear.z + 8, 0)]; drive(rear, 2, { drive: -1 }); assert.equal(rear.people, 1);
const quick = drive(road(), 3); quick.things = [body(quick.x + .9, quick.z - 14, 14)]; drive(quick, 2); assert.equal(quick.people, 0);
// Traffic keeps to open streets, stays on the left, keeps moving, and stops for a player in the way.
const watch = new Race(dice(21)); let moved = 0, count = 0; for (let t = 0; t < 60 * 60; t++) { watch.step(1 / 60, held({ drive: 0 })); if (t % 60) continue; for (const c of watch.things) if (c.path) { count++; moved += Math.hypot(c.vx, c.vz) > 1 ? 1 : 0; assert.ok(Math.hypot(c.x - watch.x, c.z - watch.z) > 3, 'a car drove through the player'); const dx = Math.abs(c.x - watch.plan.x(watch.plan.left(c.x + 52))), dz = Math.abs(c.z - watch.plan.z(watch.plan.above(c.z + 52))); assert.ok(Math.min(dx, dz) < 7, 'a car off the road'); } }
assert.ok(count > 300 && moved / count > .6, `${count} cars seen, ${(moved / count * 100).toFixed(0)}% moving`);

for (const r of await trips) { r.seen.forEach((x) => seen.add(x)); r.signs.forEach((x) => signs.add(x)); for (const k of Object.keys(all)) all[k] += r.all[k]; peak = Math.max(peak, r.peak); slowest = Math.max(slowest, r.slowest); }
for (const type of ['smash', 'knock', 'ram', 'bowl', 'crash', 'scrape', 'boost', 'through']) assert.ok(seen.has(type), type);
assert.ok(all.people > 40 && all.through > 8 && signs.size > 3, JSON.stringify(all)); assert.ok(peak < 6500, `${peak} things at once`);

console.log({ blocks, thingsPerBlock: most, mostThings: peak, slowestStep: `${slowest.toFixed(1)} ms`, ...all, signs: signs.size, movingCars: `${(moved / count * 100).toFixed(0)}%` });
