// Checks the parts of Wrecklight's hand detection that need no model: where it looks, and how it follows a fist the model has lost.
import assert from 'node:assert/strict';
import { middle, Patch, settle, Side, sizeOf } from '../src/tracking/fists.ts';
const W = 960, H = 540, SW = 256, SH = 144;
let seed = 3; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const wall = Float32Array.from({ length: SW * SH }, (_, i) => 110 + 25 * Math.sin(i % SW / 9) + 15 * Math.cos((i / SW | 0) / 7)), skin = Float32Array.from({ length: 400 }, (_, i) => 150 + 45 * Math.sin(i % 20 / 2.1) * Math.cos((i / 20 | 0) / 3.3) + 20 * r());
/** A camera picture with speckle and, where asked, something with the texture of a fist. */
function picture(fists, light = 1) { const data = Uint8Array.from(wall, (v) => (v + (r() - .5) * 14) * light); for (const { x, y } of fists) for (let j = 0; j < 20; j++) for (let i = 0; i < 20; i++) { const u = Math.round(x * SW / W) - 10 + i, v = Math.round(y * SW / W) - 10 + j; if (Math.hypot(i - 10, j - 10) < 10 && u >= 0 && v >= 0 && u < SW && v < SH) data[v * SW + u] = (skin[j * 20 + i] + (r() - .5) * 14) * light; } return { w: SW, h: SH, data }; }
/** Landmarks round a fist: wrist 0, knuckles 5 to 17, whose middle is where the fist is. */
const hand = (x, y, s = 55) => { const pts = Array.from({ length: 21 }, () => ({ x, y })); pts[0] = { x, y: y + s * .8 }; [5, 9, 13, 17].forEach((k, i) => { pts[k] = { x: x + (i - 1.5) * s * .25, y: y - s * .2 }; }); return { pts, fingers: [.3, .3, .3, .3] }; };
const core = (pts) => { const ids = [0, 5, 9, 13, 17]; return { x: ids.reduce((s, i) => s + pts[i].x, 0) / 5, y: ids.reduce((s, i) => s + pts[i].y, 0) / 5 }; };

// A fist the model loses is followed while it moves, through changing light, and given up in the end.
const side = new Side(0); side.width = W; let x = 300, y = 300, t = 0; side.saw(hand(x, y), t, picture([{ x, y }])); let worst = 0;
for (let n = 1; n <= 20; n++) { t += 50; x += 7; y -= 4; side.missedIt(t, picture([{ x, y }], 1 - n * .015)); assert.ok(side.now && !side.real, `lost at ${n}`); const c = core(side.now.pts); worst = Math.max(worst, Math.hypot(c.x - x, c.y - y)); }
assert.ok(worst < 14, `followed within ${worst} px`); t += 300; side.missedIt(t, picture([{ x, y }])); assert.equal(side.now, null);
// A hand taken away is let go within a few pictures, and nothing is followed on a blank picture.
side.saw(hand(400, 300), t, picture([{ x: 400, y: 300 }])); for (let n = 0; n < 3; n++) side.missedIt(t += 50, picture([])); assert.equal(side.now, null, 'let go of an absent hand');
const blank = new Patch(); blank.learn({ w: SW, h: SH, data: new Uint8Array(SW * SH).fill(90) }, { x: 50, y: 50 }, 9); assert.equal(blank.find(picture([]), { x: 50, y: 50 }), null);

// Looks at its own half, and every other time close to where the hand was. Every view is a square inside the picture.
for (const [w, h] of [[960, 540], [960, 720], [540, 960]]) for (const which of [0, 1]) {
  const s = new Side(which); s.width = w; const seen = []; for (let n = 0; n < 8; n++) { const v = s.look(n * 50, w, h); seen.push(v); assert.ok(v.x >= 0 && v.y >= 0 && v.x + v.s <= w + .01 && v.y + v.s <= h + .01); }
  if (w > h) assert.ok(seen.every((v) => v.x === (which ? w - h : 0) && v.s === h)); else assert.equal(new Set(seen.map((v) => v.y)).size, 2, 'both ends of an upright picture');
  s.saw(hand(w / 2, h / 2, 50), 1000, picture([])); s.lose(); const near = [0, 1].map(() => s.look(1100, w, h)); assert.ok(Math.min(...near.map((v) => v.s)) < 320 && Math.max(...near.map((v) => v.s)) === Math.min(w, h));
}
// The view holds still while the hand is well inside it, and moves before the hand leaves it.
const m = new Side(0); m.width = W; const v0 = m.look(0, W, H); m.saw(hand(300, 300), 0, picture([])); assert.deepEqual(m.look(1, W, H), v0); m.saw(hand(520, 300), 2, picture([])); const v1 = m.look(3, W, H); assert.ok(v1.x > v0.x && v1.x + v1.s > 520 + 100);
// Two sides on one hand: the first keeps it. Two hands side by side are left alone.
const [a, b] = [new Side(0), new Side(1)]; a.width = b.width = W; a.saw(hand(480, 300), 0, picture([])); b.saw(hand(484, 302), 50, picture([])); settle([a, b]); assert.ok(a.now && !b.now); b.saw(hand(560, 300), 60, picture([])); settle([a, b]); assert.ok(a.now && b.now);
// Speed, as the median of many tries, so that other work on the computer does not count against it.
const g = picture([{ x: 480, y: 300 }]), took = []; a.saw(hand(480, 300), 0, g); for (let n = 0; n < 60; n++) { const from = performance.now(); a.missedIt(10, g); took.push(performance.now() - from); } const ms = took.sort((p, q) => p - q)[30]; assert.ok(ms < 8, `${ms} ms`);
console.log({ followed: `within ${worst.toFixed(1)} px`, msToFollow: +ms.toFixed(2), size: Math.round(sizeOf(hand(0, 0).pts)), middle: middle(hand(5, 5).pts).x });
