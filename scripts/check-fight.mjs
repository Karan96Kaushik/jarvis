// Plays the Attack on Titan campaign and endless defence without a browser.
import assert from 'node:assert/strict';
import { CFG, Fight, KINDS, floor } from '../src/heavyhand/fight.ts';
import { LEVELS } from '../src/heavyhand/levels.ts';

const dice = (seed) => { for (let i = 0; i < 9; i++) seed = (seed * 16807) % 2147483647; return () => (seed = (seed * 16807) % 2147483647) / 2147483647; };
const aim = (at) => { const x = at.x - CFG.eye.x, y = at.y - CFG.eye.y, z = at.z - CFG.eye.z, d = Math.hypot(x, y, z); return { x: x / d, y: y / d, z: z / d }; };
const HOLD = { x: 2, y: 9, z: -10 }, seen = new Set(); let waves = 0, most = 0;

// Half the players are quick and accurate. The other half are slow and miss a lot, so Titans reach them.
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
for (const type of ['grab', 'catch', 'throw', 'break', 'land', 'hit', 'arm', 'fell', 'blast', 'punch', 'struck', 'block', 'step', 'splash', 'sling', 'growl', 'wave', 'crack', 'bolt', 'transform', 'sprint', 'fury', 'far', 'ready']) assert.ok(seen.has(type), type);
assert.ok(most < 60, `${most} things at once`);

// Nobody breaches before the first grab; doing nothing afterwards loses; starting again puts everything back.
const idle = new Fight(dice(4)); idle.step(.2); for (let i = 0; i < 1200; i++) idle.step(1 / 30); assert.equal(idle.giants.length, 0);
idle.grab('a', aim(idle.things[0])); idle.letGo('a'); for (let i = 0; i < 6000 && !idle.over; i++) idle.step(1 / 30); assert.ok(idle.over);
idle.reset(); assert.ok(!idle.over && idle.hearts === CFG.hearts && !idle.giants.length);

// A 4m Abnormal that gets past you costs stamina, and counts towards neither the score nor the best.
const late = new Fight(dice(3)); late.begun = true; late.calm = 1e9; late.put('abnormal', 0, -9).state = 'walk'; for (let i = 0; i < 60; i++) late.step(1 / 60); assert.deepEqual([late.hearts, late.felled, late.best], [CFG.hearts - 1, 0, 0]);
// On an upright phone everything is within view, and widening the window puts it back.
const slim = new Fight(dice(3)), wide = slim.things.map((t) => t.x); slim.fit(.42); for (const t of slim.things) assert.ok(Math.abs(t.x / t.z) < .46, t.kind); slim.fit(1.2); slim.things.forEach((t, i) => assert.ok(Math.abs(t.x - wide[i]) < .001));

// A throw at a Titan gets there at any distance and strength. A nape strike counts double, but past the canal a throw has lost its force.
const target = (z, kind = 'boulder') => { const f = new Fight(dice(7)); f.things = f.things.filter((t) => t.kind === kind).slice(0, 1); f.grab('a', aim(f.things[0])); f.move('a', HOLD); for (let i = 0; i < 40; i++) f.step(1 / 60);
  f.giants.push({ id: 999, breed: 'pure', x: 5, z, to: 5, h: 14, hp: 40, stride: 0, push: 0, left: true, right: true, colour: 0, age: 0, flash: 0, hurtAt: 0, armAt: 0, state: 'rest', t: -99, plate: 0 }); return f; };
for (const z of [-20, -45, -80, -110]) for (const power of [0, .5, 1]) for (const kind of ['boulder', 'house', 'tree']) for (const part of [.6, .9]) {
  const f = target(z, kind), g = f.giants[0]; f.throwIt('a', [aim({ x: 5, y: floor(z) + 14 * part, z })], power); for (let i = 0; i < 260 && g.hp === 40; i++) f.step(1 / 60);
  assert.equal(40 - g.hp, KINDS[kind].hurt * (z < CFG.far ? .5 : part > .78 ? 2 : 1), `${kind} at ${z}, power ${power}, part ${part}`);
}
// The Armored Titan's hardened plates absorb body blows until broken; its nape is exposed; a Thunder Spear shatters all plates at once.
const plated = (part) => { const f = target(-45), g = f.giants[0]; Object.assign(g, { breed: 'armored', plate: 3 }); f.throwIt('a', [aim({ x: 5, y: 14 * part, z: -45 })], .7); for (let i = 0; i < 200; i++) f.step(1 / 60); return [g.hp, g.plate]; };
assert.deepEqual(plated(.6), [40, 1]); assert.deepEqual(plated(.9), [36, 3]);
{ const f = target(-45), g = f.giants[0]; Object.assign(g, { breed: 'armored', plate: 3, hp: 3 }); f.wound(g, 4, g, 'nape', 0); assert.ok(g.state === 'fall' && f.plates === 1, 'an armoured Titan felled through the nape counts'); f.wound(g, 4, g, 'nape', 0); assert.equal(f.plates, 1); }
const spearTest = target(-45, 'spear'); Object.assign(spearTest.giants[0], { breed: 'armored', plate: 3, hp: 10 });
spearTest.throwIt('a', [aim({ x: 5, y: 14 * .6, z: -45 })], .8); for (let i = 0; i < 200; i++) spearTest.step(1 / 60);
assert.equal(spearTest.giants[0].plate, 0, 'Thunder Spear shatters all Armored Titan plates');
assert.ok(spearTest.giants[0].hp < 10, 'Thunder Spear also wounds after shattering plates');

// Canonical Titan regeneration: wounded Titans heal and regrow severed arms if left alone.
const reg = new Fight(dice(9)); reg.begun = true; reg.calm = 1e9;
reg.giants.push({ id: 888, breed: 'armored', x: 0, z: -60, to: 0, h: 15.5, hp: 2, stride: 0, push: 0, left: false, right: true, colour: 0, age: 0, flash: 0, hurtAt: 0, armAt: 0, state: 'rest', t: -99, plate: 0 });
for (let i = 0; i < 9 * 60; i++) reg.step(1 / 60);
assert.ok(reg.giants[0].hp > 2 && reg.giants[0].left, 'Titan regenerates wounds and severed arm over time');

// Punching in the last moment of a wind-up counters: twice the damage, and it is left reeling for longer. Too early is only a punch.
const met = (t) => { const f = target(-17, 'boulder'), g = f.giants[0]; f.letGo('a'); Object.assign(g, { state: 'windup', t }); const dir = aim({ x: 5, y: 14 * .62, z: -17 }), can = f.canCounter(dir); f.punch(dir); return [40 - g.hp, can, f.take().some((e) => e.type === 'counter')]; };
assert.deepEqual(met(CFG.windup - .2), [4, true, true]); assert.deepEqual(met(.2), [2, false, false]);
// With a camera both the warning and the moment to counter are longer.
{ const f = new Fight(dice(2)); f.gentle = 1.3; assert.ok(f.windup > CFG.windup); assert.ok(f.exposed({ state: 'windup', t: f.windup - CFG.counter * 1.2 }) && !f.exposed({ state: 'windup', t: f.windup - CFG.counter * 1.4 })); }
// Hits fill the Fury meter. Fury doubles damage, runs out, and a chain ends after a lull.
{ const f = target(-45), g = f.giants[0]; g.hp = 4000; for (let i = 0; i < 60 && !f.raging; i++) f.wound(g, 2, g, 'body', 0); assert.ok(f.raging > 0 && f.chain > 3 && f.take().some((e) => e.type === 'fury'));
  const hp = g.hp; f.wound(g, 2, g, 'body', 0); assert.equal(hp - g.hp, 4); for (let i = 0; i < (CFG.fury + .1) * 60; i++) f.step(1 / 60); assert.deepEqual([f.raging, f.fury, f.chain], [0, 0, 0]); }
// A sprinting giant can still be hit at any strength, and a hit breaks its stride.
for (const power of [0, .5, 1]) { const f = target(-45), g = f.giants[0]; Object.assign(g, { state: 'walk', t: 0, run: true }); f.throwIt('a', [aim({ x: 5, y: floor(-45) + 14 * .6, z: -45 })], power); for (let i = 0; i < 200 && g.hp === 40; i++) f.step(1 / 60); assert.ok(g.hp < 40 && !g.run, `sprinter, power ${power}`); }

// A severed Titan arm knocked off at any distance lands within reach, and hurts when thrown back.
for (const z of [-20, -34, -45]) {
  const f = target(z, 'house'), g = f.giants[0]; f.giants[0].x = g.to = 5; const t = f.held('a'); Object.assign(t, { state: 'fly', by: '', x: 5 + 14 * .24, y: floor(z) + 14 * .6, z: z + 4, vx: 0, vy: 0, vz: -40, hit: [] });
  for (let i = 0; i < 400; i++) f.step(1 / 60); const limb = f.things.find((o) => o.kind === 'limb'); assert.ok(!g.right && limb?.state === 'rest', `limb from ${z}`);
  assert.equal(f.grab('b', aim(limb))?.kind, 'limb', `reach limb from ${z}`); f.move('b', HOLD);
  Object.assign(g, { x: 5, z, state: 'rest', t: -99, push: 0 }); f.take(); for (let i = 0; i < 40; i++) f.step(1 / 60); assert.ok(!f.take().some((e) => e.type === 'block'));
  const hp = g.hp; f.throwIt('b', [aim({ x: g.x, y: floor(g.z) + g.h * .6, z: g.z })], .8); for (let i = 0; i < 200 && g.hp === hp; i++) f.step(1 / 60); assert.equal(hp - g.hp, 3);
}

// Every canonical battle can be won by a fair player, is lost by doing nothing, and stays won.
// The fighting has to happen near you, not at the far gate, and the street is never empty for long.
// (Beast Titans stand off at 62 m to throw, so that is as far as most of the falling may be.)
const report = {};
for (const [n, level] of LEVELS.entries()) {
  let won = 0, time = 0, roars = 0, empty = 0, all = 0; const falls = [];
  for (let seed = 1; seed <= 12; seed++) {
    const random = dice(seed * 313 + n), f = new Fight(random); f.play(n); let cool = 0, i = 0;
    for (; i < 420 * 60 && !f.over && !f.won; i++) {
      f.step(1 / 60); cool -= 1 / 60; for (const e of f.take()) { if (e.type === 'roar') roars++; if (e.type === 'fell') falls.push(e.z); } if (f.begun) { all++; if (!f.giants.some((g) => g.state !== 'fall') && !f.things.some((t) => t.state === 'walk')) empty++; }
      if (cool > 0) continue; const foe = f.things.find((t) => t.state === 'foe' && t.z > -35), near = f.giants.filter((g) => g.state !== 'fall').sort((a, b) => b.z - a.z)[0];
      if (f.held('a')) { if (near || !f.begun) { const wild = random() < .25 ? 9 : 0; f.throwIt('a', [aim(near ? { x: near.x + wild, y: floor(near.z) + near.h * (.35 + random() * .55), z: near.z } : { x: 0, y: 0, z: -40 })], .7); cool = .6; } }
      else { const t = foe ?? f.things.find((o) => o.state === 'walk' && o.z > -35) ?? f.things.filter((o) => o.state === 'rest')[Math.floor(random() * 9)]; if (t && f.grab('a', aim(t))) f.move('a', HOLD); cool = .6; }
    }
    if (!f.won) continue; won++; time += i / 60; const left = f.hearts; for (let k = 0; k < 900; k++) f.step(1 / 60);
    assert.ok(f.won && !f.over && f.hearts === left && !f.giants.length, `${level.name} stays won`);
  }
  falls.sort((a, b) => a - b); const middle = falls[falls.length >> 1]; assert.ok(middle > -60, `${level.name}: Titans fall at ${middle}`); assert.ok(empty / all < .15, `${level.name}: empty ${empty / all}`);
  assert.ok(won >= 4, `${level.name} won ${won} of 12`); if (level.goal.kind === 'boss') assert.ok(roars >= won * 2, `${roars} roars`);
  const lazy = new Fight(dice(5)); lazy.play(n); lazy.begun = true; for (let i = 0; i < 9000 && !lazy.over && !lazy.won; i++) lazy.step(1 / 30); assert.ok(lazy.over, `${level.name} is lost by doing nothing`);
  report[level.name] = `${won}/12 won, ${Math.round(time / won)} s, Titans fall ${Math.round(-middle)} m away, street empty ${Math.round(empty / all * 100)}%`;
}
console.log(report);
console.log({ mostThings: most, wavesPerRun: +(waves / 16).toFixed(1) });
