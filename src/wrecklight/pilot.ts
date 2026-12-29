import type { Handler } from '../interaction';
import { folded } from '../palmstead/poses';
import { clamp, dist, type Hand, type Pt } from '../tracking/types';
import type { Input } from './race';

/** Values worth tuning. */
const CFG = {
  lock: .62,         // radians the hands tilt for full steering
  dead: .05,         // tilt, as a share of full lock, that still counts as straight
  push: 1.2,         // how much bigger the hands get, moving towards the camera, before that means boost
  ease: 1.09,        // and how far they must come back before it stops
  settle: 9,         // seconds over which "how big the hands usually are" is learnt
  thumb: 95,         // px a finger slides for full steering
  smooth: 45,        // ms of smoothing on hand steering
};
export type Wheel = { x: number; y: number; size: number; turn: number };

/** Turns hands, fingers, keys and the mouse into steering. */
export class Pilot implements Handler {
  readonly input: Input = { steer: 0, lift: 0, boost: false, hands: false };
  /** The wheel being held, for drawing. Null when hands are not steering. */
  wheel: Wheel | null = null;
  frame?: (now: number) => void;
  /** The on-screen boost button. */
  pressed = false;
  private keys = new Set<string>(); private hand: Input | null = null; private closed = new Set<string>();
  private usual = 0; private pushed = false; private last = 0; private driven = false;
  private held = new Map<string, { from: Pt; at: Pt }>(); private lift = 0;
  /** With a camera, the hands drive; otherwise keys, mouse or touch do. */
  constructor(private camera: boolean) {}

  grab(id: string, at: Pt, el: Element | null) { if (!el?.closest('.wrecklight-view') || id.startsWith('hand')) return false; this.held.set(id, { from: at, at }); this.driven = true; return true; }
  drag(id: string, at: Pt) { const h = this.held.get(id); if (h) h.at = at; }
  drop(id: string) { this.held.delete(id); if (!this.held.size) this.lift = this.input.lift; }
  hover() {}
  /** Fists on the wheel are not presses. */
  refuse(id: string) { return this.closed.has(id); }
  key(name: string, down: boolean) { if (down) { this.keys.add(name); this.driven = true; } else this.keys.delete(name); }
  release() { this.keys.clear(); this.held.clear(); this.pressed = false; }

  hands(hands: Hand[], now: number) {
    this.closed = new Set(hands.filter(folded).map((h) => `hand${h.id}`));
    const dt = clamp(now - this.last, 1, 200); this.last = now;
    if (!hands.length) { this.hand = this.wheel = null; this.pushed = false; return; }
    const palm = (h: Hand): Pt => ({ x: (h.pts[0].x + h.pts[9].x) / 2, y: (h.pts[0].y + h.pts[9].y) / 2 }), size = hands.reduce((s, h) => s + dist(h.pts[0], h.pts[9]), 0) / hands.length;
    let steer: number, y: number;
    if (hands.length > 1) {
      const [a, b] = hands.map(palm).sort((p, q) => p.x - q.x), turn = Math.atan2(b.y - a.y, Math.max(b.x - a.x, 1));
      steer = turn / CFG.lock; y = (a.y + b.y) / 2;
      this.wheel = { x: (a.x + b.x) / 2, y, size: Math.max(dist(a, b), 90), turn };
    } else { const p = palm(hands[0]); steer = (p.x / innerWidth - .5) * 2.6; y = p.y; this.wheel = null; }   // one hand simply points the way
    steer = Math.abs(steer) < CFG.dead ? 0 : clamp(steer - Math.sign(steer) * CFG.dead, -1, 1);
    if (!this.usual) this.usual = size;
    this.pushed = size > this.usual * (this.pushed ? CFG.ease : CFG.push);
    // Learns slowly, and hardly at all during a boost, so holding the boost does not wear it out.
    this.usual += (size - this.usual) * (1 - Math.exp(-dt / 1000 / (this.pushed ? CFG.settle * 4 : size < this.usual ? CFG.settle / 4 : CFG.settle)));
    const old = this.hand ?? { steer: 0, lift: 0 }, k = 1 - Math.exp(-dt / CFG.smooth), lift = clamp((.56 - y / innerHeight) * 3.4, -1, 1);
    this.hand = { steer: old.steer + (steer - old.steer) * k, lift: old.lift + (lift - old.lift) * k, boost: this.pushed, hands: true };
  }

  /** Works out this frame's steering. Keys win over fingers, and fingers over hands. */
  read(dt: number, mouse: Pt | null, x: number): Input {
    const on = (...names: string[]) => +names.some((n) => this.keys.has(n)), { input } = this;
    const side = on('arrowright', 'd') - on('arrowleft', 'a'), up = on('arrowup', 'w') - on('arrowdown', 's'), finger = [...this.held].find(([id]) => id.startsWith('touch'))?.[1];
    if (this.hand && !side && !finger) Object.assign(input, this.hand);
    else {
      let want = side, lift = up || (this.hand?.lift ?? 0);
      if (!side && finger) { want = clamp((finger.at.x - finger.from.x) / CFG.thumb, -1, 1); lift = clamp(this.lift + (finger.from.y - finger.at.y) / CFG.thumb, -1, 1); }
      else if (!side && mouse && this.held.has('mouse')) { want = clamp(((mouse.x / innerWidth - .5) * 22 - x) * .22, -1, 1); lift = clamp((.5 - mouse.y / innerHeight) * 2.6, -1, 1); }
      input.steer += (want - input.steer) * (1 - Math.exp(-dt * 14)); input.lift += (lift - input.lift) * (1 - Math.exp(-dt * 6));
      input.hands = !this.camera || !!this.hand || this.driven;
    }
    input.boost = !!this.hand?.boost || this.pressed || !!on(' ', 'shift') || this.held.has('touch1');
    return input;
  }
}
