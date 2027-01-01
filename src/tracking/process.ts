import { PointFilter } from './filter';
import { dot, loadModel, medianFeatures, predict, type Model } from './gaze';
import {
  clamp, dist, mid, type Eye, type Face, type Features, type Frame, type Hand, type Pt, type RawEye, type RawFace, type RawFrame,
} from './types';

/** Values worth tuning. */
const CFG = {
  pinchOn: 0.27,      // thumb-index gap, relative to hand size, that counts as a pinch
  pinchOff: 0.42,     // the gap must open past this to let go
  lostGrace: 250,     // ms a hand may vanish before it is dropped
  predict: 0.7,       // how far to run ahead of the last result, 0 (never) to 1 (fully make up the delay)
  predictMax: 130,    // ms, the furthest ahead to guess
  glide: 28,          // ms, how quickly the drawn hand catches up with the estimate
  centreFrames: 10,   // face results averaged when recentring
};

type Slot = {
  hand: Hand; seen: number; t: number; raw: Pt[]; vel: Pt[]; shown: Pt[]; shownCursor: Pt; cursorVel: Pt; rawCursor: Pt;
  filters: PointFilter[]; cursor: PointFilter;
};

/** Turns raw landmarks into smoothed, mirrored screen-space hands, head and gaze. */
export class Processor {
  model: Model = loadModel();
  private slots: (Slot | null)[] = [null, null];
  private faceNow: Face | null = null;
  private gazeFilter = new PointFilter(0.6, 1.1);
  private recent: Features[] = [];
  private lastGaze: Pt = { x: .5, y: .5 };
  private centring: Features[] | null = [];
  private lastFace = 0;
  private lastView = 0;

  /** Treat wherever the person looks next as the centre of the screen. */
  recentre() { this.centring = []; }
  skipCentring() { this.centring = null; }

  /** Take in new tracking results. */
  update(raw: RawFrame, now: number, src: { w: number; h: number }) {
    // Same maths as object-fit: cover, plus the mirror flip.
    const k = Math.max(innerWidth / src.w, innerHeight / src.h);
    const ox = (innerWidth - src.w * k) / 2, oy = (innerHeight - src.h * k) / 2;
    const map = (p: Pt): Pt => ({ x: ox + (1 - p.x) * src.w * k, y: oy + p.y * src.h * k });
    if (raw.hands) this.hands(raw.hands.list.slice(0, 2).map((h) => h.map(map)), raw.hands.t, now, raw.hands.fingers);
    if (raw.face) {
      const dt = this.lastFace ? clamp((raw.face.t - this.lastFace) / 1000, .001, .5) : .1;
      this.lastFace = raw.face.t;
      this.faceNow = raw.face.data && this.face(raw.face.data, map, dt);
    }
  }

  /** The picture to draw right now. Call every display frame: hands keep moving between tracking results. */
  view(now: number): Frame {
    const dt = clamp(now - this.lastView, 1, 100), catchUp = 1 - Math.exp(-dt / CFG.glide);
    this.lastView = now;
    const hands = this.slots.flatMap((s) => {
      if (!s) return [];
      const ahead = Math.min(now - s.t, CFG.predictMax) / 1000 * CFG.predict;
      const step = (shown: Pt, p: Pt, v: Pt): Pt => {
        // A still hand is not extrapolated, or its jitter would be amplified.
        const lead = ahead * clamp((Math.hypot(v.x, v.y) - 60) / 240, 0, 1);
        return { x: shown.x + (p.x + v.x * lead - shown.x) * catchUp, y: shown.y + (p.y + v.y * lead - shown.y) * catchUp };
      };
      s.shown = s.shown.map((p, i) => step(p, s.hand.pts[i], s.vel[i]));
      s.shownCursor = step(s.shownCursor, s.hand.cursor, s.cursorVel);
      return [{ ...s.hand, pts: s.shown, cursor: s.shownCursor }];
    });
    return { hands, face: this.faceNow, centring: !!this.centring && !!this.faceNow };
  }

  private hands(found: Pt[][], t: number, now: number, fingers?: number[][]) {
    // Keep each hand in the slot it was in last time; new hands go to the slot on their side.
    const cost = (h: Pt[], i: number) => {
      const s = this.slots[i];
      return s ? dist(h[0], s.hand.pts[0]) : Math.abs(h[0].x - innerWidth * (i ? .75 : .25)) + innerWidth * .2;
    };
    const order: (Pt[] | null)[] = [null, null];
    if (found.length === 2) {
      const straight = cost(found[0], 0) + cost(found[1], 1) <= cost(found[0], 1) + cost(found[1], 0);
      order[0] = found[straight ? 0 : 1]; order[1] = found[straight ? 1 : 0];
    } else if (found.length === 1) order[cost(found[0], 0) <= cost(found[0], 1) ? 0 : 1] = found[0];

    order.forEach((raw, i) => {
      let s = this.slots[i];
      if (!raw) {
        if (s && now - s.seen > CFG.lostGrace) this.slots[i] = null;
        return;
      }
      const grip = mid(raw[4], raw[8]);
      const fresh = !s;
      s ??= this.slots[i] = {
        seen: now, t, raw, vel: raw.map(() => ({ x: 0, y: 0 })), shown: raw, shownCursor: grip, cursorVel: { x: 0, y: 0 }, rawCursor: grip,
        filters: raw.map(() => new PointFilter(3, .02)), cursor: new PointFilter(2, .015),
        hand: { id: i as 0 | 1, pts: raw, cursor: grip, closeness: 0, pinched: false, size: 1 },
      };
      const dt = clamp((t - s.t) / 1000, .001, .3);
      const speed = (v: Pt, p: Pt, old: Pt): Pt => fresh ? v : ({
        x: v.x + ((p.x - old.x) / dt - v.x) * .6, y: v.y + ((p.y - old.y) / dt - v.y) * .6,
      });
      s.vel = raw.map((p, n) => speed(s.vel[n], p, s.raw[n]));
      s.cursorVel = speed(s.cursorVel, grip, s.rawCursor);
      const size = Math.max(dist(raw[0], raw[9]), dist(raw[5], raw[17]) * 1.3, 1), gap = dist(raw[4], raw[8]) / size;
      s.hand = {
        id: i as 0 | 1, size,
        pts: raw.map((p, n) => s.filters[n].next(p, dt)), cursor: s.cursor.next(grip, dt),
        closeness: clamp(1 - (gap - CFG.pinchOn) / .7, 0, 1),
        pinched: gap < (s.hand.pinched ? CFG.pinchOff : CFG.pinchOn), fingers: fingers?.[found.indexOf(raw)],
      };
      s.seen = now; s.t = t; s.raw = raw; s.rawCursor = grip;
    });
  }

  private face(f: RawFace, map: (p: Pt) => Pt, dt: number): Face {
    const pts = f.points.map(map);
    const eyes: Eye[] = f.eyes.map((e) => {
      const a = map(e.a), b = map(e.b), iris = map(e.iris);
      return { c: mid(a, b), iris, r: dist(iris, map(e.rim)), width: dist(a, b), open: e.open };
    });
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    const box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };

    const features = this.features(f, f.eyes.map((e) => ({ ...e, a: map(e.a), b: map(e.b), iris: map(e.iris) })), box);
    // A blink throws the iris estimate off, so hold the last gaze point through it.
    if (eyes.every((e) => e.open > .45)) {
      this.recent = [...this.recent.slice(-2), features];
      const steady = medianFeatures(this.recent);
      if (this.centring) {
        this.centring.push(features);
        const m = medianFeatures(this.centring);
        this.model = { ...this.model, bias: { x: .5 - dot(this.model.x, m.x), y: .5 - dot(this.model.y, m.y) } };
        if (this.centring.length >= CFG.centreFrames) this.centring = null;
      }
      const p = predict(this.model, steady);
      this.lastGaze = this.gazeFilter.next({ x: clamp(p.x, .01, .99), y: clamp(p.y, .01, .99) }, dt);
    }
    const deg = 180 / Math.PI;
    return {
      pts, mesh: f.mesh, contour: f.contour, eyes, features, box,
      gaze: { x: this.lastGaze.x * innerWidth, y: this.lastGaze.y * innerHeight },
      yaw: f.yaw * deg, pitch: f.pitch * deg, roll: f.roll * deg, smile: f.smile, jaw: f.jaw,
    };
  }

  /** Where each iris sits within its eye, measured along the eye's own axis so that a tilted head does not matter. */
  private features(f: RawFace, eyes: RawEye[], box: Face['box']): Features {
    let across = 0, down = 0, open = 0;
    for (const e of eyes) {
      const [l, r] = e.a.x < e.b.x ? [e.a, e.b] : [e.b, e.a], c = mid(l, r), w = Math.max(dist(l, r), 1);
      const ux = (r.x - l.x) / w, uy = (r.y - l.y) / w, dx = e.iris.x - c.x, dy = e.iris.y - c.y;
      across += (dx * ux + dy * uy) / w / eyes.length;
      down += (dy * ux - dx * uy) / w / eyes.length;
      open += e.open / eyes.length;
    }
    const hx = (box.x + box.w / 2) / innerWidth - .5, hy = (box.y + box.h / 2) / innerHeight - .5;
    return { x: [f.yaw, across, hx, f.roll], y: [f.pitch, f.lookUp, down, open, hy] };
  }
}
