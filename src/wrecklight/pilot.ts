import type { Handler } from '../interaction';
import { folded, poseOf } from '../palmstead/poses.ts';
import { clamp, dist, type Hand, type Pt } from '../tracking/types.ts';
import type { Input } from './race.ts';

/** Values worth tuning. */
const CFG = {
  lock: .56,         // radians the hands tilt for full steering
  dead: .06,         // tilt, as a share of full lock, that still counts as straight
  curve: 1.3,        // above 1, small tilts steer gently and large ones still steer fully
  level: .12,        // radians: the most a naturally crooked hold is corrected by
  gap: 700,          // ms both hands can vanish from view before the car stops
  alone: 4000,       // ms the wheel can be held by one hand after the other vanishes, before that counts as driving with one hand
  across: 1200,      // ms over which the steering then moves across to that
  straight: .82, curled: .7, // how straight a finger is when it counts as held out, and when it no longer does
  push: 1.2,         // how much bigger the hands get, moving towards the camera, before that means boost
  ease: 1.09,        // and how far they must come back before it stops
  settle: 9,         // seconds over which "how big the hands usually are" is learnt
  thumb: 80,         // px a finger slides for full steering
  calm: 95, quick: 14, // ms of smoothing on hand steering: more while the hands are steady, hardly any while they turn
  halt: 70, back: 230, go: 90, // ms a sign must last before it stops the car, reverses it, or drives on
  behind: .84,       // pointing lower than this share of the screen with the mouse means reverse
};
/** Nothing in the middle, then gentle, then full. */
const shape = (v: number, dead: number, curve: number) => (Math.abs(v) <= dead ? 0 : Math.sign(v) * ((Math.abs(v) - dead) / (1 - dead)) ** curve);
export type Wheel = { x: number; y: number; size: number; turn: number };
/** What the hands ask for. `null` is nobody at the wheel. */
export type Gear = 'drive' | 'stop' | 'reverse' | null;
const WAY = { drive: 1, stop: 0, reverse: -1 };

const two = (h: Hand) => h.fingers ? h.fingers[0] > CFG.straight && h.fingers[1] > CFG.straight && h.fingers[2] < CFG.straight && h.fingers[3] < CFG.straight : poseOf(h) === 'two';
const closed = (h: Hand) => (h.fingers ? h.fingers[0] < CFG.curled : folded(h));

/** Turns hands, fingers, keys and the mouse into steering. */
export class Pilot implements Handler {
  readonly input: Input = { steer: 0, drive: 0, lift: 0, boost: false, hands: false };
  /** The wheel being held, for drawing. Null when hands are not steering. */
  wheel: Wheel | null = null;
  frame?: (now: number) => void;
  /** The on-screen buttons. */
  pressed = false; back = false;
  private keys = new Set<string>(); private hand: Input | null = null; private closed = new Set<string>(); private open = new Set<number>();
  private usual = 0; private pushed = false; private last = 0; private seen = 0; private lone = 0; private carried = 0; private was = new Map<number, boolean>(); private crooked = 0; private driven = false;
  private held = new Map<string, { from: Pt; at: Pt }>(); private lift = 0;
  private gear: Exclude<Gear, null> = 'stop'; private sign: Exclude<Gear, null> = 'stop'; private since = 0;

  grab(id: string, at: Pt, el: Element | null) { if (!el?.closest('.wrecklight-view') || id.startsWith('hand')) return false; this.held.set(id, { from: at, at }); this.driven = true; return true; }
  drag(id: string, at: Pt) { const h = this.held.get(id); if (h) h.at = at; }
  drop(id: string) { this.held.delete(id); if (!this.held.size) this.lift = this.input.lift; }
  hover() {}
  /** Fists on the wheel are not presses. */
  refuse(id: string) { return this.closed.has(id); }
  key(name: string, down: boolean) { if (down) { this.keys.add(name); this.driven = true; } else this.keys.delete(name); }
  release() { this.keys.clear(); this.held.clear(); this.pressed = this.back = false; }

  /** A flat hand shown to the camera. Once seen, it lasts until the hand clearly closes, so a wavering finger changes nothing. */
  private flat(h: Hand) {
    if (h.fingers) { if (h.fingers.every((f) => f > CFG.straight)) this.open.add(h.id); else if (h.fingers.filter((f) => f > CFG.curled).length < 3) this.open.delete(h.id); return this.open.has(h.id); }
    const pose = poseOf(h); if (pose === 'palm') this.open.add(h.id);
    else if (this.open.has(h.id)) { const { pts } = h, up = [[8, 6], [12, 10], [16, 14], [20, 18]].filter(([tip, joint]) => dist(pts[tip], pts[0]) > dist(pts[joint], pts[0]) * 1.06).length; if (up < 3) this.open.delete(h.id); }
    return this.open.has(h.id);
  }
  /**
   * Hands on the wheel drive, both open palms stop, and one open palm beside a closed hand reverses, so the wheel can still be turned.
   * With a single hand, two raised fingers reverse. Each has to last a moment, because hands rarely open or close at exactly the same time.
   */
  private sense(hands: Hand[], now: number, alone: boolean) {
    const flat = hands.filter((h) => this.flat(h)).length; let sign: typeof this.sign = flat === hands.length ? 'stop' : flat || (hands.length === 1 && !alone && two(hands[0])) ? 'reverse' : 'drive';
    // With the other hand out of sight, a car in reverse stays there until the hand in sight opens or closes.
    if (alone) { if (this.gear === 'reverse' && this.was.get(hands[0].id) === !!flat) sign = 'reverse'; } else for (const h of hands) this.was.set(h.id, this.open.has(h.id));
    if (sign !== this.sign) { this.sign = sign; this.since = now; }
    if (now - this.since >= (sign === 'stop' ? CFG.halt : sign === 'reverse' ? CFG.back : CFG.go)) this.gear = sign;
  }

  hands(hands: Hand[], now: number) {
    this.closed = new Set(hands.filter(closed).map((h) => `hand${h.id}`));
    const dt = clamp(now - this.last, 1, 200); this.last = now;
    const { hand, wheel } = this;
    // Hands drop out of view now and then. Keep the last steering instead of twitching, and straighten up slowly.
    if (!hands.length && hand && now - this.seen < CFG.gap) { hand.steer *= Math.exp(-dt / 500); if (wheel) wheel.turn *= Math.exp(-dt / 500); return; }
    if (!hands.length) { this.hand = this.wheel = null; this.pushed = false; this.gear = this.sign = 'stop'; this.open.clear(); this.was.clear(); this.carried = 0; return; }
    this.seen = now;
    const palm = (h: Hand): Pt => ({ x: (h.pts[0].x + h.pts[9].x) / 2, y: (h.pts[0].y + h.pts[9].y) / 2 }), size = hands.reduce((s, h) => s + dist(h.pts[0], h.pts[9]), 0) / hands.length;
    // One hand on a wheel that was held by two: the wheel stays where it is and turns with that hand, until the hand comes to the middle or time is up.
    const only = wheel && hands.length === 1 ? palm(hands[0]) : null; if (hands.length > 1) this.lone = now;
    const alone = !!wheel && !!only && now - this.lone < CFG.alone && Math.abs(only.x - wheel.x) > wheel.size * .2;
    this.sense(hands, now, alone);
    let steer: number, y: number;
    if (hands.length > 1) {
      const [a, b] = hands.map(palm).sort((p, q) => p.x - q.x), turn = Math.atan2(b.y - a.y, Math.max(b.x - a.x, 1));
      // Nobody holds their hands perfectly level, so a small steady tilt is slowly taken as straight ahead.
      if (Math.abs(turn) < CFG.level * 1.5) this.crooked = clamp(this.crooked + (turn - this.crooked) * (1 - Math.exp(-dt / 6000)), -CFG.level, CFG.level);
      steer = (turn - this.crooked) / CFG.lock; y = (a.y + b.y) / 2;
      this.wheel = { x: (a.x + b.x) / 2, y, size: Math.max(dist(a, b), 90), turn }; this.carried = 0;
    } else if (alone && wheel && only) {
      const right = only.x > wheel.x ? 1 : -1, turn = Math.atan2((only.y - wheel.y) * right, Math.abs(only.x - wheel.x));
      wheel.turn = turn; steer = (turn - this.crooked) / CFG.lock; y = wheel.y;
    } else {
      const p = palm(hands[0]); steer = (p.x / innerWidth - .5) * 2.6; y = p.y;
      // Coming off a wheel held by two, start from the steering it had, so the car never swerves.
      if (this.wheel) { this.carried = (this.hand?.steer ?? 0) - clamp(steer, -1, 1); this.wheel = null; } this.carried *= Math.exp(-dt / CFG.across); steer = clamp(steer, -1, 1) + this.carried;
    }   // one hand steers by where it is
    steer = shape(clamp(steer, -1, 1), CFG.dead, CFG.curve);
    if (!this.usual) this.usual = size;
    this.pushed = size > this.usual * (this.pushed ? CFG.ease : CFG.push);
    // Learns slowly, and hardly at all during a boost, so holding the boost does not wear it out.
    this.usual += (size - this.usual) * (1 - Math.exp(-dt / 1000 / (this.pushed ? CFG.settle * 4 : size < this.usual ? CFG.settle / 4 : CFG.settle)));
    const old = this.hand ?? { steer: 0, lift: 0 }, turning = clamp(Math.abs(steer - old.steer) * 4, 0, 1), k = 1 - Math.exp(-dt / (CFG.calm + (CFG.quick - CFG.calm) * turning)), lift = clamp((.56 - y / innerHeight) * 3.4, -1, 1);
    this.hand = { steer: old.steer + (steer - old.steer) * k, drive: WAY[this.gear], lift: old.lift + (lift - old.lift) * (1 - Math.exp(-dt / 60)), boost: this.pushed && this.gear === 'drive', hands: true };
  }

  /** Works out this frame's steering. Keys win over fingers, and fingers over hands. */
  read(dt: number, mouse: Pt | null): Input {
    const on = (...names: string[]) => +names.some((n) => this.keys.has(n)), { input } = this;
    const side = on('arrowright', 'd') - on('arrowleft', 'a'), ahead = on('arrowup', 'w') - on('arrowdown', 's'), up = on('e') - on('q'), finger = [...this.held].find(([id]) => id.startsWith('touch'))?.[1], point = this.held.has('mouse') ? mouse : null;
    const own = side || ahead || on('arrowup', 'arrowdown', 'w', 's') || finger || point || this.back || this.pressed || on(' ', 'shift');
    if (this.hand && !own) Object.assign(input, this.hand);
    else {
      let want = side, lift = up || (finger || point ? input.lift : this.hand?.lift ?? 0), drive = ahead;
      if (finger) {
        // The starting point follows a finger that goes past full steering, so turning back responds at once.
        const over = finger.at.x - finger.from.x; if (Math.abs(over) > CFG.thumb) finger.from = { x: finger.at.x - Math.sign(over) * CFG.thumb, y: finger.from.y };
        want = side || shape(clamp(over / CFG.thumb, -1, 1), .04, 1.3); lift = clamp(this.lift + (finger.from.y - finger.at.y) / CFG.thumb, -1, 1); drive ||= 1;
      } else if (point) { want = side || shape(clamp((point.x / innerWidth - .5) * 2.8, -1, 1), CFG.dead, 1.2); lift = clamp((.5 - point.y / innerHeight) * 2.6, -1, 1); drive ||= point.y > innerHeight * CFG.behind ? -1 : 1; }
      if (this.back) drive = -1; else if (!drive && (this.pressed || on(' ', 'shift'))) drive = 1;
      // A tap on a key nudges, holding it builds up to a full turn, and letting go or turning back acts at once.
      const rate = !side && !this.held.size ? 24 : side ? (want * input.steer < 0 ? 34 : 6.5) : 30; input.steer += (want - input.steer) * (1 - Math.exp(-dt * rate)); input.lift += (lift - input.lift) * (1 - Math.exp(-dt * 6));
      input.drive = drive; input.hands = !!own || (this.driven && on('q', 'e') > 0);
    }
    input.boost = input.drive > 0 && ((!own && !!this.hand?.boost) || this.pressed || !!on(' ', 'shift') || this.held.has('touch1'));
    return input;
  }
  /** What to show beside the speed. */
  get showing(): Gear { const { input } = this; return !input.hands ? null : input.drive > 0 ? 'drive' : input.drive < 0 ? 'reverse' : 'stop'; }
}
