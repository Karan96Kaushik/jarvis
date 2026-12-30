// Plays Galehook without a browser: a simple pilot has to win every hunt, and doing nothing has to lose.
import assert from 'node:assert/strict';
import { CFG, Flight, stacks } from '../src/galehook/flight.ts';
import { BREEDS, WALK, away } from '../src/galehook/beasts.ts';
import { HUNTS, lights, wave } from '../src/galehook/hunts.ts';

const dice = (seed) => { for (let i = 0; i < 9; i++) seed = (seed * 16807) % 2147483647; return () => (seed = (seed * 16807) % 2147483647) / 2147483647; };
const eye = (f) => ({ x: f.p.x - Math.sin(f.yaw) * 11, y: f.p.y + 4, z: f.p.z - Math.cos(f.yaw) * 11 });
const aim = (from, at) => { const d = away(from, at) || 1; return { x: (at.x - from.x) / d, y: (at.y - from.y) / d, z: (at.z - from.z) / d }; };

// The rock never stands where the beasts walk, and there is always something to swing from.
for (const p of stacks()) { const r = Math.hypot(p.x, p.z); assert.ok(r + p.r < WALK.lane - WALK.sway - 14 || r - p.r > WALK.lane + WALK.sway + 14, `stack at ${r}`); }
assert.ok(stacks().length >= 32);

/** Whether something is on the screen, side to side. A player cannot hook what they cannot see, so neither can the pilot. */
const inView = (f, from, o) => { const a = Math.atan2(o.x - from.x, o.z - from.z) - f.yaw; return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < .72; };
let unseen = 0, watched = 0;
/** Hooks what is ahead, swings, lets go on the way up; goes for a bolt when one is in reach. `sharp` is 0 to 1. */
function fly(f, random, sharp, limit) {
  const seen = new Set(); let held = 0, wait = .3, until = 0, clock = 0, react = 0, i = 0;
  for (; i < limit * 60 && !f.over && !f.won; i++) {
    f.step(1 / 60); clock += 1 / 60; held += 1 / 60; wait -= 1 / 60; for (const e of f.take()) seen.add(e.type); if (f.begun && f.quarry) { watched++; if (!inView(f, eye(f), f.quarry.heart)) unseen++; }
    for (const n of [f.p.x, f.p.y, f.p.z, f.vel.x, f.vel.y, f.vel.z, f.yaw]) assert.ok(Number.isFinite(n));
    assert.ok(f.p.y > 0 && Math.hypot(f.p.x, f.p.z) < 260 && f.speed < 95, `out of bounds at ${JSON.stringify(f.p)}, ${f.speed}`);
    const l = f.lines.get('a');
    if (l) {
      if (l.to.kind === 'bolt') { if (l.load >= 1) { react += 1 / 60; if (react > until) { f.letGo('a'); wait = .25; } } else if (held > 5) { f.letGo('a'); wait = .2; } }
      else if (l.to.kind === 'post' && ((held > .7 && f.vel.y > 7) || held > 2.6)) { f.letGo('a'); wait = .12 + random() * .3; }
      continue;
    }
    if (wait > 0) continue; const from = eye(f), wobble = (1 - sharp) * .1; let at = null; react = 0; until = .1 + (1 - sharp) * random() * 1.1;
    for (const b of f.beasts) { if (b.state === 'bare' && away(b.lamp, f.p) < CFG.reach && inView(f, from, b.lamp)) at = b.lamp; else if (b.up) for (const o of b.bolts) if (o.open && !o.out && away(o.at, f.p) < CFG.close && inView(f, from, o.at) && (!at || away(o.at, f.p) < away(at, f.p))) at = o.at; }
    if (!at) { const off = f.yaw + (random() - .5) * 1.1; at = { x: from.x + Math.sin(off) * 50, y: from.y + 14, z: from.z + Math.cos(off) * 50 }; }
    const d = aim(from, at); d.x += (random() - .5) * wobble; d.y += (random() - .5) * wobble; f.hook('a', from, d); held = 0; if (!f.lines.size) wait = .2;
  }
  return { seen, time: clock };
}

const seen = new Set(), report = {};
for (const [n, hunt] of HUNTS.entries()) {
  const tally = { sharp: 0, plain: 0 }, times = [];
  for (let s = 1; s <= 12; s++) for (const [who, sharp] of [['sharp', .95], ['plain', .45]]) {
    const random = dice(s * 389 + n * 17 + (who === 'sharp' ? 1 : 2)), f = new Flight(); f.play(n); const r = fly(f, random, sharp, 420); for (const t of r.seen) seen.add(t);
    if (f.won) { tally[who]++; times.push(r.time); const { hearts } = f; for (let i = 0; i < 600; i++) f.step(1 / 60); assert.ok(f.won && !f.over && f.hearts === hearts, `${hunt.name} stays won`); }
  }
  times.sort((a, b) => a - b); report[hunt.name] = `sharp ${tally.sharp}/12, plain ${tally.plain}/12, ${Math.round(times[0])} to ${Math.round(times.at(-1))} s, middle ${Math.round(times[times.length >> 1])}`;
  if (!process.env.LOOSE) { assert.ok(tally.sharp >= 8, `${hunt.name}: ${report[hunt.name]}`); assert.ok(tally.plain >= 2, `${hunt.name}: ${report[hunt.name]}`); }
  const idle = new Flight(); idle.play(n); for (let i = 0; i < 600; i++) idle.step(1 / 30); assert.equal(idle.time, 0, 'nothing happens before the first line');
}
assert.ok(unseen / watched < .14, `beast out of view ${unseen / watched}`); console.log({ outOfView: `${Math.round(unseen / watched * 100)}%` });
console.log(report, [...seen].sort().join(' '));
if (process.env.LOOSE) process.exit(0);

// Letting go early leaves the bolt in but loosened. Gold pulls it. Holding on too long gets you thrown.
const latch = () => { const f = new Flight(); f.play(0); const b = f.beasts[0], o = b.bolts[2]; f.begun = true; f.rest = 0; Object.assign(f.p, { x: o.at.x + o.face.x * 13, y: o.at.y + 2, z: o.at.z + o.face.z * 13 }); f.vel = { x: 12, y: 0, z: 0 }; const from = { x: f.p.x + o.face.x * 5, y: f.p.y + 1, z: f.p.z + o.face.z * 5 }; assert.ok(f.hook('a', from, aim(from, o.at))); assert.equal(f.lines.get('a').to.bolt, o); return { f, b, o }; };
{ const { f, o } = latch(); for (let i = 0; i < 12; i++) f.step(1 / 60); f.letGo('a'); assert.ok(!o.out && o.loose > 0); }
{ const { f, o } = latch(); for (let i = 0; i < 400 && !(f.lines.get('a')?.load >= 1); i++) f.step(1 / 60); f.letGo('a'); assert.ok(o.out && f.vel.y >= 15 && f.bolts === 1); }
{ const { f, o } = latch(); for (let i = 0; i < 500 && f.lines.size; i++) f.step(1 / 60); assert.ok(!o.out && f.hearts === CFG.hearts - 1 && f.take().some((e) => e.type === 'buck')); }
// Two lines on one bolt are no use on their own, but either one can pull it, and both let go together.
{ const { f, o } = latch(); const from = eye(f); f.lines.set('b', { ...f.lines.get('a'), id: 'b' }); f.lines.get('a').load = 1; f.letGo('a'); assert.ok(o.out && f.lines.size === 0); void from; }

// The bell throws you unless you are holding a line.
for (const on of [true, false]) { const f = new Flight(); f.play(3); f.begun = true; const b = f.beasts[0]; Object.assign(f.p, { x: b.p.x + 25, y: b.p.y + 20, z: b.p.z }); if (on) f.lines.set('a', { id: 'a', to: { kind: 'post', post: f.posts[0], y: 40 }, len: 90, age: 0, load: 0, gold: 0 }); b.state = 'toll'; b.t = 9; f.step(1 / 60); const t = f.take().map((e) => e.type); assert.equal(t.includes('held'), on); assert.equal(f.hearts, CFG.hearts - (on ? 0 : 1)); }
// A kite always lets go of you in the end, however you came at it.
for (let s = 1; s <= 20; s++) { const r = dice(s * 53), f = new Flight(); f.play(0); f.begun = true; f.beasts = []; const k = f.kites[s % f.kites.length], a = r() * 6.3, d = 15 + r() * 60; Object.assign(f.p, { x: k.x + Math.cos(a) * d, y: 20 + r() * 40, z: k.z + Math.sin(a) * d }); f.vel = { x: (r() - .5) * 80, y: (r() - .5) * 30, z: (r() - .5) * 80 }; f.lines.set('a', { id: 'a', to: { kind: 'kite', kite: k }, len: away(k, f.p), age: 0, load: 0, gold: 0 }); for (let i = 0; i < 360 && f.lines.size; i++) f.step(1 / 60); assert.equal(f.lines.size, 0, `kite ${s} let go`); }
// Shutters keep a harbour light's bolts out of reach until it shines, close again before the next beam, and cannot close on a line.
{ const f = new Flight(); f.play(1); const b = f.beasts[0], o = b.bolts[0]; let shuts = 0, jammed = 0; for (let i = 0; i < 60 * 40; i++) { o.jam = i > 60 * 20; b.step(1 / 60, f.p, f.vel, (t) => { if (t === 'shut') shuts++; }); if (o.jam && b.shutters <= 0 && o.open) { jammed++; assert.ok(!b.bolts[1].open); } } assert.ok(shuts >= 3, `shut ${shuts} times`); assert.ok(jammed > 0); }
{ const f = new Flight(); f.play(1); const b = f.beasts[0]; assert.ok(b.bolts.every((o) => !o.open)); b.state = 'aim'; b.t = 9; b.step(1 / 60, f.p, f.vel, () => {}); assert.ok(b.state === 'burn' && b.bolts.every((o) => o.open)); }
// The clouds always give you back, and nobody is lost off the edge.
{ const f = new Flight(); f.play(null); f.begun = true; f.beasts = []; Object.assign(f.p, { x: 200, y: 20, z: 0 }); f.vel = { x: 60, y: -40, z: 0 }; for (let i = 0; i < 900; i++) { f.step(1 / 60); f.beasts = []; assert.ok(f.p.y >= 1.4 && Math.hypot(f.p.x, f.p.z) < 260); } assert.ok(Math.hypot(f.p.x, f.p.z) < 190); }
// The all-night watch keeps coming, and a lamp there mends you.
{ let most = 0; for (let s = 1; s <= 6; s++) { const random = dice(s * 71), f = new Flight(); f.play(null); fly(f, random, .95, 300); most = Math.max(most, f.lamps); } assert.ok(most >= 3, `best watch ${most}`); for (let n = 1; n < 30; n++) assert.ok(wave(n).every((b) => BREEDS[b])); console.log({ bestWatch: most }); }
assert.deepEqual([lights(HUNTS[0], 10), lights(HUNTS[0], HUNTS[0].par[1]), lights(HUNTS[0], 999)], [3, 2, 1]);
for (const t of ['hook', 'fling', 'gold', 'pull', 'hurt', 'cloud', 'aim', 'burn', 'step', 'flare', 'shut', 'open', 'stage', 'bare', 'free', 'won']) assert.ok(seen.has(t), t);
