// Checks Palmstead's rules without a browser.
import assert from 'node:assert/strict';
import { City, GROUND, N, TIERS, at, sides } from '../src/palmstead/city.ts';

const land = (i) => GROUND[i] === 'land', live = (c, s = 120) => { for (let i = 0; i < s * 10; i++) c.step(.1); };
const mid = 12, row = (x) => at(x, mid);
const c = new City();
assert.match(c.stats().advice, /road/);

// The island is one piece of land and river, with room to build a city.
const seen = new Set([GROUND.indexOf('land')]);
for (const i of seen) sides(i).filter((n) => GROUND[n] !== 'none').forEach((n) => seen.add(n));
assert.equal(seen.size, GROUND.filter((g) => g !== 'none').length);
assert.ok(GROUND.filter((g) => g === 'land').length > 300);

// Roads bridge the river; buildings and trees do not.
const wet = GROUND.indexOf('water');
assert.ok(c.put(wet, 'road')); assert.ok(!new City().put(wet, 'home', 1)); assert.ok(!new City().put(wet, 'park'));
assert.ok(!c.put(GROUND.indexOf('none'), 'road'));

// One stroke is one undo, and undo puts everything back.
c.clear(); c.begin(); for (let x = 4; x < 22; x++) c.put(row(x), 'road'); c.commit();
const before = c.save();
c.begin(); c.put(at(5, mid - 1), 'home', 1); c.put(at(5, mid - 1), 'home', 3); c.commit();
assert.ok(c.undo()); assert.equal(c.save(), before);
c.begin(); c.put(at(5, mid - 1), 'home', 2); c.revert(); assert.equal(c.save(), before);

// Height is limited, roads do not flatten buildings, and buildings do not cover roads.
c.put(at(5, mid - 1), 'home', 99); assert.equal(c.cells[at(5, mid - 1)].level, TIERS[0].cap);
assert.ok(!c.put(at(5, mid - 1), 'road')); assert.ok(!c.put(row(5), 'home', 1));

// Nobody lives where no road goes. Work and trees bring people in.
const far = new City(); far.put(at(8, 8), 'home', 3); live(far); assert.equal(far.stats().people, 0); assert.equal(far.stats().cutOff, 1);
live(c); const alone = c.stats().people;
c.put(at(6, mid - 1), 'shop', 3); live(c); const work = c.stats().people;
c.put(at(4, mid - 1), 'park'); c.put(at(4, mid - 2), 'park'); c.put(at(5, mid - 2), 'park'); live(c); const trees = c.stats().people;
assert.ok(alone > 0 && work > alone && trees > work, `${alone}, ${work}, ${trees}`);

// A player who follows the advice reaches every stage.
const g = new City(); let rounds = 0;
for (let x = 0; x < N; x++) for (let z = 3; z < N; z += 4) g.put(at(x, z), 'road');
for (; g.tier < TIERS.length - 1 && rounds < 40; rounds++) {
  for (let i = 0; i < N * N; i++) {
    const z = Math.floor(i / N) % 4;
    if (!land(i) || z === 3) continue;
    if (z === 1) g.put(i, 'park'); else g.put(i, i % 5 < 3 ? 'home' : 'shop', g.cap);
  }
  live(g, 60);
}
assert.equal(TIERS[g.tier].name, 'City');

// Saving and loading give the same city; a damaged save is ignored.
const copy = new City(); copy.load(g.save()); assert.equal(copy.save(), g.save());
for (const bad of ['', 'x', '{}', '{"v":1,"cells":[[9999,"home",2],[5,"castle",1],[null]]}', '{"v":1,"cells":[7]}']) { const b = new City(); b.load(bad); assert.equal(b.cells.filter((x) => x.use).length, 0); }
console.log({ land: GROUND.filter((x) => x === 'land').length, fullCity: g.stats().people, stagesInRounds: rounds });
