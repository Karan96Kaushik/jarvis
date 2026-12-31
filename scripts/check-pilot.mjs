// Checks how Wrecklight reads hands, keys and fingers, without a browser or a camera.
import assert from 'node:assert/strict';
Object.assign(globalThis, { innerWidth: 1280, innerHeight: 720 });
const { Pilot } = await import('../src/wrecklight/pilot.ts');

/** A made-up hand: the wrist below, the knuckles above it, and each finger either straight or curled in. `up` lists the straight ones, from index to little finger. */
function hand(id, x, y, up, size = 90) {
  const pts = Array.from({ length: 21 }, () => ({ x, y })), put = (i, dx, dy) => { pts[i] = { x: x + dx * size, y: y + dy * size }; };
  put(0, 0, .5); put(1, .2, .3); put(2, .3, .1); put(3, .35, -.05); put(4, up.length === 4 ? .7 : .2, up.length === 4 ? -.2 : -.2);
  for (let f = 0; f < 4; f++) { const a = (f - 1.5) * .2, k = 5 + f * 4, straight = up.includes(f); put(k, a, -.5); put(k + 1, a, -.85); put(k + 2, a, straight ? -1.15 : -.5); put(k + 3, a, straight ? -1.4 : -.3); }
  return { id, pts, cursor: { x, y }, closeness: 0, pinched: false, size };
}
const FIST = [], PALM = [0, 1, 2, 3], TWO = [0, 1];
let now = 1000; const show = (p, ms, make) => { for (const end = now + ms; now < end; now += 16) { p.hands(make(), now); p.read(.016, null); } return p.input; };
const pair = (l, r, tilt = 0, size = 90) => () => [hand(0, 440, 360 - tilt, l, size), hand(1, 840, 360 + tilt, r, size)];

const p = new Pilot(); assert.ok(!p.read(.016, null).hands && p.showing === null, 'nobody is driving at first');
let i = show(p, 400, pair(FIST, FIST)); assert.ok(i.hands && i.drive === 1 && Math.abs(i.steer) < .05); assert.equal(p.showing, 'drive');
// Turning, both ways, while driving on.
i = show(p, 400, pair(FIST, FIST, 90)); assert.ok(i.steer > .6 && i.drive === 1, `right ${i.steer}`); i = show(p, 400, pair(FIST, FIST, -90)); assert.ok(i.steer < -.6 && i.drive === 1);
// Both hands open: stops, quickly. One open: reverses, still turning. Closing them drives on.
i = show(p, 160, pair(PALM, PALM)); assert.equal(i.drive, 0); assert.ok(i.hands); i = show(p, 400, pair(PALM, FIST, 90)); assert.ok(i.drive === -1 && i.steer > .6); assert.equal(p.showing, 'reverse'); i = show(p, 400, pair(FIST, PALM, -90)); assert.ok(i.drive === -1 && i.steer < -.6);
i = show(p, 200, pair(FIST, FIST)); assert.equal(i.drive, 1);
// One hand opening just before the other never puts it in reverse, and nor does a single bad frame.
show(p, 150, pair(PALM, FIST)); assert.equal(p.input.drive, 1); i = show(p, 160, pair(PALM, PALM)); assert.equal(i.drive, 0); show(p, 150, pair(FIST, PALM)); assert.equal(p.input.drive, 0); i = show(p, 200, pair(FIST, FIST)); assert.equal(i.drive, 1);
show(p, 16, pair(PALM, PALM)); i = show(p, 32, pair(FIST, FIST)); assert.equal(i.drive, 1);
// Loosely held hands, with a finger or two out, still drive. A finger that wavers in an open palm does not let go of the brake.
i = show(p, 300, pair([0], TWO)); assert.equal(i.drive, 1); show(p, 200, pair(PALM, PALM)); i = show(p, 300, pair([0, 1, 2], [1, 2, 3])); assert.equal(i.drive, 0);
// Pushing forward boosts, but never while stopping or reversing.
show(p, 3000, pair(FIST, FIST)); i = show(p, 200, pair(FIST, FIST, 0, 125)); assert.ok(i.boost); i = show(p, 400, pair(PALM, FIST, 0, 125)); assert.ok(!i.boost && i.drive === -1);
// Losing a hand for a moment changes nothing. Losing both for longer leaves nobody driving.
show(p, 400, pair(FIST, FIST, 90)); i = show(p, 200, () => [hand(0, 440, 270, FIST)]); assert.ok(i.steer > .5 && i.drive === 1); i = show(p, 600, () => []); assert.ok(!i.hands && p.wheel === null);
// A single hand: steers by its place, stops when open, and reverses on two fingers.
const one = new Pilot(); i = show(one, 400, () => [hand(1, 1000, 360, FIST)]); assert.ok(i.drive === 1 && i.steer > .3); i = show(one, 200, () => [hand(1, 640, 360, PALM)]); assert.equal(i.drive, 0); i = show(one, 400, () => [hand(1, 300, 360, TWO)]); assert.ok(i.drive === -1 && i.steer < -.3);
assert.ok(p.refuse('hand0') === false); show(p, 100, pair(FIST, FIST)); assert.ok(p.refuse('hand0') && p.refuse('hand1'), 'fists are not presses');

// Keys win over hands, and let go cleanly.
const k = new Pilot(), read = (n = 30) => { for (let a = 0; a < n; a++) k.read(.016, null); return k.input; };
k.key('w', true); assert.equal(read().drive, 1); k.key('d', true); assert.ok(read().steer > .9); k.key('w', false); k.key('s', true); assert.equal(read().drive, -1); k.key(' ', true); assert.ok(!read().boost, 'no boost in reverse'); k.release(); i = read(); assert.ok(!i.hands && !i.drive && Math.abs(i.steer) < .01);
k.back = true; assert.equal(read().drive, -1); k.back = false; k.pressed = true; i = read(); assert.ok(i.drive === 1 && i.boost); k.release();
// A finger drives while it is down, and slides to steer. The mouse drives towards where it points, and backwards below the car.
const view = { closest: () => ({}) }; k.grab('touch0', { x: 600, y: 400 }, view); k.drag('touch0', { x: 700, y: 400 }); i = read(); assert.ok(i.drive === 1 && i.steer > .9); k.drop('touch0'); assert.ok(!read().hands);
k.grab('mouse', { x: 0, y: 0 }, view); for (let a = 0; a < 30; a++) k.read(.016, { x: 200, y: 300 }); assert.ok(k.input.drive === 1 && k.input.steer < -.6); k.read(.016, { x: 640, y: 700 }); assert.equal(k.input.drive, -1);
console.log({ signs: 'drive, turn, stop, reverse, boost', other: 'keys, touch, mouse' });
