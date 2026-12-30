// Plays Heavyhand for a few minutes without a browser.
import assert from 'node:assert/strict';
import { CFG, Fight, KINDS, floor } from '../src/heavyhand/fight.ts';

const dice = (seed) => { for (let i = 0; i < 9; i++) seed = (seed * 16807) % 2147483647; return () => (seed = (seed * 16807) % 2147483647) / 2147483647; };
const aim = (at) => { const x = at.x - CFG.eye.x, y = at.y - CFG.eye.y, z = at.z - CFG.eye.z, d = Math.hypot(x, y, z); return { x: x / d, y: y / d, z: z / d }; };
const HOLD = { x: 2, y: 9, z: -10 }, seen = new Set(); let waves = 0, most = 0;

// Half the players are quick and accurate. The other half are slow and miss a lot, so giants reach them.
for (let seed = 1; seed <= 16; seed++) {
  const random = dice(seed * 977), f = new Fight(random), slow = seed > 8; let cool = 0;
  for (let i = 0; i < 150 * 60 && !f.over; i++) {
    f.step(1 / 60); cool -= 1 / 60;
    for (const e of f.take()) seen.add(e.type);
    if (cool < 0 || (slow && !f.held('a') && f.things.some((t) => t.state === 'foe' && t.z > -40))) {
      const foe = f.things.find((t) => t.state === 'foe' && t.z > -40), near = f.giants.filter((g) => g.state !== 'fall').sort((a, b) => b.z - a.z)[0];
      if (f.held('a')) { if ((near && (!slow || near.z > -62)) || !f.begun) { f.throwIt('a', [aim(near && !(slow && random() < .45) ? { x: near.x, y: floor(near.z) + near.h * (.3 + random() * .6), z: near.z } : { x: 0, y: 0, z: -40 })], .7); cool = slow ? 1 : .25; } }
      else if (near && near.z > -28 && random() < .3) { f.punch(aim({ x: near.x, y: near.h * .6, z: near.z })); cool = .5; }
      else { const t = foe ?? f.things.find((o) => o.state === 'walk' && o.z > -40) ?? f.things.filter((o) => o.state === 'rest')[Math.floor(random() * 9)]; if (t && f.grab('a', aim(t))) f.move('a', HOLD); cool = slow && !foe ? 1.3 : .45; }
    }
    for (const t of f.things) for (const v of [t.x, t.y, t.z, t.vx, t.vy, t.vz]) assert.ok(Number.isFinite(v), t.kind);
    for (const g of f.giants) assert.ok(Number.isFinite(g.z) && g.z < -4 && Math.abs(g.x) < 60, `${g.breed} at ${g.x}, ${g.z}`);
    assert.ok(f.hearts >= 0 && f.hearts <= CFG.hearts); most = Math.max(most, f.things.length);
  }
  waves += f.wave; assert.ok(f.felled > 3, `seed ${seed} felled ${f.felled}`);
}
for (const type of ['grab', 'catch', 'throw', 'break', 'land', 'hit', 'arm', 'fell', 'blast', 'punch', 'struck', 'block', 'step', 'splash', 'sling', 'growl', 'wave']) assert.ok(seen.has(type), type);
assert.ok(most < 60, `${most} things at once`);

// Nobody comes before the first grab; doing nothing afterwards loses; starting again puts everything back.
const idle = new Fight(dice(4)); idle.step(.2); for (let i = 0; i < 1200; i++) idle.step(1 / 30); assert.equal(idle.giants.length, 0);
idle.grab('a', aim(idle.things[0])); idle.letGo('a'); for (let i = 0; i < 6000 && !idle.over; i++) idle.step(1 / 30); assert.ok(idle.over);
idle.reset(); assert.ok(!idle.over && idle.hearts === CFG.hearts && !idle.giants.length);

// A small giant that gets past you costs a stone, and counts towards neither the score nor the best.
const late = new Fight(dice(3)); late.begun = true; late.calm = 1e9; late.put('pup', 0, -9).state = 'walk'; for (let i = 0; i < 60; i++) late.step(1 / 60); assert.deepEqual([late.hearts, late.felled, late.best], [CFG.hearts - 1, 0, 0]);
// On an upright phone everything is within view, and widening the window puts it back.
const slim = new Fight(dice(3)), wide = slim.things.map((t) => t.x); slim.fit(.42); for (const t of slim.things) assert.ok(Math.abs(t.x / t.z) < .46, t.kind); slim.fit(1.2); slim.things.forEach((t, i) => assert.ok(Math.abs(t.x - wide[i]) < .001));

// A throw at a giant gets there at any distance and strength, and a head hit counts double.
const target = (z, kind = 'boulder') => { const f = new Fight(dice(7)); f.things = f.things.filter((t) => t.kind === kind).slice(0, 1); f.grab('a', aim(f.things[0])); f.move('a', HOLD); for (let i = 0; i < 40; i++) f.step(1 / 60);
  f.giants.push({ id: 999, breed: 'wader', x: 5, z, to: 5, h: 14, hp: 40, stride: 0, push: 0, left: true, right: true, colour: 0, age: 0, flash: 0, state: 'rest', t: -99 }); return f; };
for (const z of [-20, -45, -80, -110]) for (const power of [0, .5, 1]) for (const kind of ['boulder', 'house', 'tree']) for (const part of [.6, .9]) {
  const f = target(z, kind), g = f.giants[0]; f.throwIt('a', [aim({ x: 5, y: floor(z) + 14 * part, z })], power); for (let i = 0; i < 260 && g.hp === 40; i++) f.step(1 / 60);
  assert.equal(40 - g.hp, KINDS[kind].hurt * (part > .8 ? 2 : 1), `${kind} at ${z}, power ${power}, part ${part}`);
}
console.log({ mostThings: most, wavesPerRun: +(waves / 16).toFixed(1) });
