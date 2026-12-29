// Checks what Palmstead remembers about the island, without a browser.
import assert from 'node:assert/strict';
import { City, GROUND, N, TALLEST, at, sides } from '../src/palmstead/city.ts';

const mid = 12, row = (x) => at(x, mid), count = (c, use) => c.cells.filter((x) => x.use === use).length;
const dice = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// The island is one piece of land and river, with room to build a city.
const seen = new Set([GROUND.indexOf('land')]);
for (const i of seen) sides(i).filter((n) => GROUND[n] !== 'none').forEach((n) => seen.add(n));
assert.equal(seen.size, GROUND.filter((g) => g !== 'none').length);
assert.ok(GROUND.filter((g) => g === 'land').length > 300);

// Roads bridge the river; buildings and trees do not.
const wet = GROUND.indexOf('water'), c = new City();
assert.ok(c.put(wet, 'road')); assert.ok(!new City().put(wet, 'town', 1)); assert.ok(!new City().put(wet, 'tree'));
assert.ok(!c.put(GROUND.indexOf('none'), 'road')); assert.ok(!c.put(-1, null));

// One stroke is one undo, and undo puts everything back.
c.begin(); for (let x = 4; x < 22; x++) c.put(row(x), 'road'); c.commit();
const before = c.save(), plot = at(5, mid - 1);
c.begin(); c.put(plot, 'tower', 1); c.put(plot, 'tower', 3); c.commit();
assert.deepEqual(c.undo(), { mended: [] }); assert.equal(c.save(), before);
c.begin(); c.put(plot, 'town', 2); c.revert(); assert.equal(c.save(), before);

// Height is limited, roads do not flatten buildings, buildings do not cover roads, and growing keeps the look.
c.put(plot, 'tower', 99, .5); assert.equal(c.cells[plot].level, TALLEST);
c.put(plot, 'tower', 4, .9); assert.equal(c.cells[plot].look, .5);
assert.ok(!c.put(plot, 'road')); assert.ok(!c.put(row(5), 'town', 1));

// Fill makes a varied city, leaves what was there alone, and then has nothing left to do but odd gaps.
for (let seed = 1; seed < 30; seed++) {
  const f = new City(); f.put(plot, 'tower', 7, .5);
  assert.ok(f.fill(dice(seed)) > 300); assert.deepEqual(f.cells[plot], { use: 'tower', level: 7, look: .5 });
  for (const use of ['road', 'town', 'tower', 'tree']) assert.ok(count(f, use) > 12, `${use} with seed ${seed}`);
}

// Everything broken in one go comes back in one go, exactly as it was. Building in between does not get in the way.
const b = new City(); b.fill(dice(7));
const whole = b.save(), all = b.cells.flatMap((x, i) => (x.use ? [i] : []));
all.forEach((i) => b.crumble(i, 1));
assert.equal(b.cells.filter((x) => x.use).length, 0); assert.equal(b.crumble(all[0], 1), null);
assert.equal(b.undo().mended.length, all.length); assert.equal(b.save(), whole);
b.crumble(all[0], 2); b.crumble(all[1], 3); b.undo(); assert.equal(b.cells[all[0]].use, null); b.undo(); assert.equal(b.save(), whole);
assert.equal(new City().undo(), null);

// Saving and loading give the same city; a damaged or older save is ignored.
const copy = new City(); assert.ok(copy.load(b.save())); assert.equal(copy.save(), b.save());
for (const bad of ['', 'x', '{}', '{"v":1,"cells":[[5,"home",2]]}', '{"v":2,"cells":[[9999,"town",2],[5,"castle",1],[null],7]}']) {
  const d = new City(); d.load(bad); assert.equal(d.cells.filter((x) => x.use).length, 0);
}
console.log({ plots: N * N, land: GROUND.filter((x) => x === 'land').length, cityUses: all.length });
