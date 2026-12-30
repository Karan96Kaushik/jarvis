import type { Handler } from '../interaction';
import { folded } from '../palmstead/poses';
import { clamp, dist, type Hand, type Pt } from '../tracking/types';
import { CFG as ROAD, type Input } from './race';

/** Values worth tuning. */
const CFG = {
  lock: .56,         // radians the hands tilt for full steering
  dead: .06,         // tilt, as a share of full lock, that still counts as straight
  curve: 1.3,        // above 1, small tilts steer gently and large ones still steer fully
  level: .12,        // radians: the most a naturally crooked hold is corrected by
  gap: 320,          // ms a hand can vanish from view before the steering changes
  push: 1.2,         // how much bigger the hands get, moving towards the camera, before that means boost
  ease: 1.09,        // and how far they must come back before it stops
  settle: 9,         // seconds over which "how big the hands usually are" is learnt
  thumb: 80,         // px a finger slides for full steering
  calm: 95, quick: 14, // ms of smoothing on hand steering: more while the hands are steady, hardly any while they turn
};
/** Where pointing goes, in metres from the middle: the road takes up most of the reach, and the shops on either side the rest. */
const reach = (p: number) => { const a = Math.abs(p), road = ROAD.half - 1; return Math.sign(p) * (a < .62 ? a / .62 * road : road + (a - .62) / .38 * (ROAD.deep - 5 - road)); };
/** Nothing in the middle, then gentle, then full. */
const shape = (v: number, dead: number, curve: number) => (Math.abs(v) <= dead ? 0 : Math.sign(v) * ((Math.abs(v) - dead) / (1 - dead)) ** curve);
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
  private usual = 0; private pushed = false; private last = 0; private seen = 0; private crooked = 0; private aim: number | null = null; private driven = false;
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
    const { hand, wheel } = this;
    // A hand often drops out of view for a frame or two. Keep the last steering instead of twitching.
    if (hands.length < 2 && wheel && hand && now - this.seen < CFG.gap) { if (!hands.length) { hand.steer *= Math.exp(-dt / 400); wheel.turn *= Math.exp(-dt / 400); } return; }
    if (!hands.length) { this.hand = this.wheel = null; this.aim = null; this.pushed = false; return; }
    const palm = (h: Hand): Pt => ({ x: (h.pts[0].x + h.pts[9].x) / 2, y: (h.pts[0].y + h.pts[9].y) / 2 }), size = hands.reduce((s, h) => s + dist(h.pts[0], h.pts[9]), 0) / hands.length;
    let steer: number, y: number;
    if (hands.length > 1) {
      const [a, b] = hands.map(palm).sort((p, q) => p.x - q.x), turn = Math.atan2(b.y - a.y, Math.max(b.x - a.x, 1));
      this.seen = now; this.aim = null;
      // Nobody holds their hands perfectly level, so a small steady tilt is slowly taken as straight ahead.
      if (Math.abs(turn) < CFG.level * 1.5) this.crooked = clamp(this.crooked + (turn - this.crooked) * (1 - Math.exp(-dt / 6000)), -CFG.level, CFG.level);
      steer = (turn - this.crooked) / CFG.lock; y = (a.y + b.y) / 2;
      this.wheel = { x: (a.x + b.x) / 2, y, size: Math.max(dist(a, b), 90), turn };
    } else { const p = palm(hands[0]); steer = 0; this.aim = clamp((p.x / innerWidth - .5) * 1.7, -1, 1); y = p.y; this.wheel = null; }   // one hand points at a place on the street
    steer = shape(clamp(steer, -1, 1), CFG.dead, CFG.curve);
    if (!this.usual) this.usual = size;
    this.pushed = size > this.usual * (this.pushed ? CFG.ease : CFG.push);
    // Learns slowly, and hardly at all during a boost, so holding the boost does not wear it out.
    this.usual += (size - this.usual) * (1 - Math.exp(-dt / 1000 / (this.pushed ? CFG.settle * 4 : size < this.usual ? CFG.settle / 4 : CFG.settle)));
    const old = this.hand ?? { steer: 0, lift: 0 }, turning = clamp(Math.abs(steer - old.steer) * 4, 0, 1), k = 1 - Math.exp(-dt / (CFG.calm + (CFG.quick - CFG.calm) * turning)), lift = clamp((.56 - y / innerHeight) * 3.4, -1, 1);
    this.hand = { steer: old.steer + (steer - old.steer) * k, lift: old.lift + (lift - old.lift) * (1 - Math.exp(-dt / 60)), boost: this.pushed, hands: true };
  }

  /** Works out this frame's steering. Keys win over fingers, and fingers over hands. */
  read(dt: number, mouse: Pt | null, x: number, vx: number): Input {
    const on = (...names: string[]) => +names.some((n) => this.keys.has(n)), { input } = this;
    const side = on('arrowright', 'd') - on('arrowleft', 'a'), up = on('arrowup', 'w') - on('arrowdown', 's'), finger = [...this.held].find(([id]) => id.startsWith('touch'))?.[1];
    // Heads for a place on the street and stops there, without swinging past it.
    const towards = (place: number) => clamp((reach(place) - x) * .34 - vx * .028, -1, 1);
    if (this.hand && !side && !finger) { Object.assign(input, this.hand); if (this.aim !== null) input.steer = towards(this.aim); }
    else {
      let want = side, lift = up || (this.hand?.lift ?? 0);
      if (!side && finger) { 
        // The starting point follows a finger that goes past full steering, so turning back responds at once.
        const over = finger.at.x - finger.from.x; if (Math.abs(over) > CFG.thumb) finger.from = { x: finger.at.x - Math.sign(over) * CFG.thumb, y: finger.from.y };
        want = shape(clamp(over / CFG.thumb, -1, 1), .04, 1.3); lift = clamp(this.lift + (finger.from.y - finger.at.y) / CFG.thumb, -1, 1); }
      else if (!side && mouse && this.held.has('mouse')) { want = towards(clamp((mouse.x / innerWidth - .5) * 2.3, -1, 1)); lift = clamp((.5 - mouse.y / innerHeight) * 2.6, -1, 1); }
      // A tap on a key nudges, holding it builds up to a full turn, and letting go or turning back acts at once.
      const rate = !side && !this.held.size ? 24 : side ? (want * input.steer < 0 ? 34 : 6.5) : 30; input.steer += (want - input.steer) * (1 - Math.exp(-dt * rate)); input.lift += (lift - input.lift) * (1 - Math.exp(-dt * 6));
      input.hands = !this.camera || !!this.hand || this.driven;
    }
    input.boost = !!this.hand?.boost || this.pressed || !!on(' ', 'shift') || this.held.has('touch1');
    return input;
  }
}
