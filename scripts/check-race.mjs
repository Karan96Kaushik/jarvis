// Drives Wrecklight for a few minutes without a browser.
import assert from 'node:assert/strict';
import { CFG, Race } from '../src/wrecklight/race.ts';

const dice = (seed) => { for (let i = 0; i < 9; i++) seed = (seed * 16807) % 2147483647; return () => (seed = (seed * 16807) % 2147483647) / 2147483647; };
const seen = new Set(); let most = 0, total = 0;
for (const craft of ['car', 'ship']) for (let seed = 1; seed <= 12; seed++) {
  const r = new Race(dice(seed * 977)); r.craft = craft;
  for (let t = 0; t < 90 * 60; t++) {
    r.step(1 / 60, { steer: Math.sin(t / 50), lift: Math.sin(t / 83), boost: t % 900 > 600, hands: true });
    for (const h of r.take()) seen.add(h.type);
    for (const v of [r.x, r.y, r.vx, r.vy, r.speed, r.far]) assert.ok(Number.isFinite(v));
    assert.ok(Math.abs(r.x) <= CFG.half && r.y >= -.01 && r.y < 30 && r.speed >= 0 && r.speed <= CFG.boost + 1, `${craft} ${r.x} ${r.y} ${r.speed}`);
    most = Math.max(most, r.things.length);
  }
  assert.ok(r.smashed > 60, `${craft} with seed ${seed} smashed ${r.smashed}`); total += r.smashed;
}
for (const type of ['smash', 'ram', 'explode', 'scrape', 'boost', 'ring', 'jump', 'land']) assert.ok(seen.has(type), type);
assert.ok(most < 260, `${most} things at once`);

// Hitting things slows the car but never stops it, and a slow display covers the same ground as a fast one.
const go = (fps) => { const r = new Race(dice(5)); for (let i = 0; i < 20 * fps; i++) r.step(1 / fps, { steer: 0, lift: 0, boost: false, hands: true }); return r.far; };
assert.ok(Math.abs(go(60) / go(30) - 1) < .05); assert.ok(go(60) > 500);
// With no hands in view it slows down and drifts to the middle.
const idle = new Race(dice(3)); idle.x = 6; for (let i = 0; i < 1200; i++) idle.step(1 / 60, { steer: 0, lift: 0, boost: false, hands: false });
assert.ok(Math.abs(idle.x) < 3 && idle.speed < CFG.cruise + 1);
console.log({ mostThings: most, smashedPerRun: Math.round(total / 24) });
