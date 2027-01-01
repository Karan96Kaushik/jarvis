import type { Pt } from './types.ts';

/**
 * The parts of Wrecklight's hand detection that need no model: where to look for each hand, and how to follow a fist by its looks
 * while the model has lost it. Positions are in pixels of the camera picture, not mirrored.
 */
/** Values worth tuning. */
export const LOOK = {
  close: 6,          // a search near where a hand was last seen covers this many hand sizes
  recall: 2500,      // ms that place is worth searching
  follow: 1200,      // ms a lost hand is followed by its looks alone
  alike: .6,         // how much it must still look like the hand, 0 to 1
  misses: 2,         // pictures in a row it may fail to
  edge: .9,          // hand sizes from the edge of the view at which the view moves
};
export type Found = { pts: Pt[]; fingers: number[] };
export type View = { x: number; y: number; s: number };
export type Grey = { w: number; h: number; data: Uint8Array | Uint8ClampedArray };

const gap = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y), between = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
export const middle = (pts: Pt[]): Pt => ({ x: (pts[0].x + pts[9].x) / 2, y: (pts[0].y + pts[9].y) / 2 });
export const sizeOf = (pts: Pt[]) => Math.max(gap(pts[0], pts[9]), gap(pts[5], pts[17]) * 1.3, 1);
/** A square view of the picture, kept inside it. */
const square = (x: number, y: number, s: number, w: number, h: number): View => { s = Math.min(s, w, h); return { s, x: between(x - s / 2, 0, w - s), y: between(y - s / 2, 0, h - s) }; };

const N = 16;
/** Remembers what a hand looks like, and finds that again nearby. A fist changes little from one picture to the next, so this holds where the model fails. */
export class Patch {
  private patch: Float32Array | null = null; private half = 0;
  /** Reads a square of the picture, evened out so that light and shade do not matter. Null when there is nothing to see in it. */
  private read(g: Grey, x: number, y: number, into = new Float32Array(N * N)) {
    let sum = 0, power = 0; const step = this.half * 2 / N;
    for (let j = 0, i = 0; j < N; j++) for (let k = 0; k < N; k++, i++) { const u = between(Math.floor(x - this.half + (k + .5) * step), 0, g.w - 1), v = between(Math.floor(y - this.half + (j + .5) * step), 0, g.h - 1); sum += into[i] = g.data[v * g.w + u]; }
    const mean = sum / into.length; for (let i = 0; i < into.length; i++) { into[i] -= mean; power += into[i] ** 2; }
    if (power < into.length * 9) return null; const k = 1 / Math.sqrt(power); for (let i = 0; i < into.length; i++) into[i] *= k; return into;
  }
  learn(g: Grey, at: Pt, half: number) { this.half = Math.max(half, 3); this.patch = this.read(g, at.x, at.y); }
  forget() { this.patch = null; }
  find(g: Grey, near: Pt): (Pt & { like: number }) | null {
    const { patch, half } = this; if (!patch) return null;
    const into = new Float32Array(N * N); let best = { x: near.x, y: near.y, like: -1 };
    const search = (c: Pt, reach: number, step: number) => { for (let dy = -reach; dy <= reach; dy += step) for (let dx = -reach; dx <= reach; dx += step) {
      const x = c.x + dx, y = c.y + dy; if (x < 0 || y < 0 || x >= g.w || y >= g.h) continue; const p = this.read(g, x, y, into); if (!p) continue;
      let like = 0; for (let i = 0; i < p.length; i++) like += p[i] * patch[i]; like -= Math.hypot(dx, dy) / half * .015; if (like > best.like) best = { x, y, like }; } };
    const wide = Math.max(1, half / 5); search(near, half * 1.8, wide); search({ x: best.x, y: best.y }, wide, Math.max(.5, wide / 3)); return best;
  }
}

/** One of the two hands. */
export class Side {
  /** The hand as last seen by the model. While it is followed by its looks, `pts` moves along and `real` is false. */
  now: Found | null = null; real = false; since = 0;
  view: View = { x: 0, y: 0, s: 1 };
  private seen = -Infinity; private last: Pt[] | null = null; private patch = new Patch(); private turn = 0; private missed = 0;
  readonly which: 0 | 1;
  constructor(which: 0 | 1) { this.which = which; }

  /** Where to look in the next picture. A hand in sight keeps its view, because the model carries on from the last picture. */
  look(t: number, w: number, h: number) {
    if (this.real && this.now) {
      const c = middle(this.now.pts), room = sizeOf(this.now.pts) * LOOK.edge, { x, y, s } = this.view;
      if ((c.x - x < room && x > 1) || (x + s - c.x < room && x + s < w - 1) || (c.y - y < room && y > 1) || (y + s - c.y < room && y + s < h - 1)) this.view = square(c.x, c.y, Math.min(w, h), w, h);
      return this.view;
    }
    const n = this.turn++, far = (n >> 1) % 2 !== this.which ? 1 : 0;
    // Every other try is close to where the hand was, which makes a small fist look large.
    if (n % 2 === 0 && this.last && t - this.seen < LOOK.recall) { const c = middle(this.last); return this.view = square(c.x, c.y, Math.max(sizeOf(this.last) * LOOK.close, Math.min(w, h) * .3), w, h); }
    // Otherwise its own half. An upright picture has a top and a bottom half, and each hand looks through both.
    return this.view = w >= h ? square(this.which ? w : 0, 0, h, w, h) : square(0, far ? h : 0, w, w, h);
  }
  saw(found: Found, t: number, g: Grey) {
    if (!this.now) this.since = t;
    this.now = found; this.last = found.pts; this.real = true; this.seen = t; this.missed = 0;
    const k = g.w / this.width; const c = this.core(found.pts); this.patch.learn(g, { x: c.x * k, y: c.y * k }, c.r * k);
  }
  /** Width of the camera picture. */
  width = 1;
  /** The solid part of the hand: the palm and, in a fist, the fingers folded over it. */
  private core(pts: Pt[]) { const ids = [0, 5, 9, 13, 17]; let x = 0, y = 0; for (const i of ids) { x += pts[i].x / ids.length; y += pts[i].y / ids.length; } return { x, y, r: sizeOf(pts) * .62 }; }
  /** The model saw nothing. Follows the hand by its looks for a while. */
  missedIt(t: number, g: Grey) {
    this.real = false; if (!this.now) return;
    if (t - this.seen > LOOK.follow) return this.lose();
    const k = g.w / this.width, c = this.core(this.now.pts), hit = this.patch.find(g, { x: c.x * k, y: c.y * k });
    if (!hit || hit.like < LOOK.alike) { if (++this.missed > LOOK.misses) this.lose(); return; }
    this.missed = 0; const dx = hit.x / k - c.x, dy = hit.y / k - c.y; this.now = { ...this.now, pts: this.now.pts.map((p) => ({ x: p.x + dx, y: p.y + dy })) }; this.last = this.now.pts;
  }
  lose() { this.now = null; this.real = false; this.missed = 0; this.patch.forget(); }
}

/** Both sides sometimes land on one hand. The one that had it first keeps it, and a hand really seen beats one that is only followed. */
export function settle([a, b]: Side[]) {
  if (!a.now || !b.now) return;
  const apart = gap(middle(a.now.pts), middle(b.now.pts)); if (apart > Math.max(sizeOf(a.now.pts), sizeOf(b.now.pts)) * .7) return;
  (a.real !== b.real ? (a.real ? b : a) : a.since <= b.since ? b : a).lose();
}
