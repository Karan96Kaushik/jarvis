import type { Handler } from '../interaction';
import { folded } from '../palmstead/poses';
import { clamp, type Hand, type Pt } from '../tracking/types';
import type { Fight, P3 } from './fight';

/** Values worth tuning. Speeds are in screen heights a second. */
const CFG = {
  memory: 220,     // ms of movement looked at when a hand opens. The fastest moment counts, because hands slow down as they open
  toss: .55,       // slower than this sets the thing down instead of throwing it
  full: 3.6,       // a flick this fast throws as hard as possible
  slip: 170,       // ms a hand may seem to open before it really lets go. A flick still throws at once
  slipLost: 320,   // the same, when the hand has gone from view
  lost: 1,         // tracking often fails during a fast throw, so above this speed a lost hand counts as a throw
};
/** Works out where the screen points, supplied by the scene. */
export type Eye = { ray(at: Pt): P3; hold(at: Pt, r: number): P3 };
/** What the scene draws as one of your hands. `pts` are the real joints, in screen pixels, when a camera sees them. */
export type Shown = { side: -1 | 1; at: Pt; shut: number; pts: Pt[] | null; busy: boolean; /** Only there to be seen: nobody is pointing with it. */ idle?: boolean };

/** Turns pinches, fingers and the mouse into grabbing, throwing and punching. */
export class Grip implements Handler {
  frame?: (now: number) => void;
  /** Runs when a punch is thrown, landed or not, so the hand can lunge. */
  onPunch?: (side: -1 | 1) => void;
  eye: Eye | null = null; still = false; flung = 0;
  /** Hands that seem to have opened, and when to believe it. */
  private slipping = new Map<string, number>();
  private trails = new Map<string, { t: number; x: number; y: number }[]>(); private closed = new Set<string>(); private seen: Hand[] = []; private mouse: Pt | null = null; private shut = new Map<string, number>();
  private fight: Fight; private camera: boolean;
  constructor(fight: Fight, camera: boolean) { this.fight = fight; this.camera = camera; }

  private note(id: string, at: Pt) { const now = performance.now(), list = this.trails.get(id) ?? []; list.push({ t: now, ...at }); while (list.length > 2 && now - list[0].t > CFG.memory) list.shift(); this.trails.set(id, list); }
  grab(id: string, at: Pt, el: Element | null) {
    if (!this.eye || this.still || !el?.closest('.heavyhand-view')) return false;
    if (this.slipping.delete(id) && this.fight.held(id)) { this.trails.set(id, []); this.note(id, at); return true; }   // it never really let go
    this.trails.set(id, []); this.note(id, at); const dir = this.eye.ray(at);
    if (this.fight.canCounter(dir) || !this.fight.grab(id, dir)) { this.fight.punch(dir); this.onPunch?.(this.side(id, at)); }
    return true;
  }
  drag(id: string, at: Pt) { this.note(id, at); }
  drop(id: string, at: Pt, lost: boolean) {
    const list = this.trails.get(id) ?? []; this.trails.delete(id); if (!this.eye || !this.fight.held(id)) return;
    // The fastest stretch of the last moment, over at least 30 ms so one jumpy reading does not count.
    let vx = 0, vy = 0, most = 0; const now = performance.now();
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j], dt = (b.t - a.t) / 1000; if (dt < .03 || now - a.t > CFG.memory + 60) continue;
      const x = (b.x - a.x) / dt, y = (b.y - a.y) / dt, v = Math.hypot(x, y) / innerHeight; if (v > most) { most = v; vx = x; vy = y; }
    }
    if (this.still || most < (lost ? CFG.lost : CFG.toss)) { if (id.startsWith('hand') && !this.still) this.slipping.set(id, now + (lost ? CFG.slipLost : CFG.slip)); else this.fight.letGo(id); return; }
    // Aims where the hand was going as well as where it opened, since nobody lets go at exactly the right moment.
    const dirs = [0, .04, .08, .13, .18, -.04, -.08].map((s) => this.eye!.ray({ x: at.x + vx * s, y: at.y + vy * s }));
    if (this.fight.throwIt(id, dirs, clamp((most - CFG.toss) / (CFG.full - CFG.toss), 0, 1))) this.flung++;
  }
  hover() {}
  /** A fist is a punch, not a pinch. */
  refuse(id: string) { return this.closed.has(id); }
  pointAt(at: Pt | null) { this.mouse = at; }
  hands(hands: Hand[]) {
    this.seen = hands; const was = this.closed; this.closed = new Set(hands.filter((h) => folded(h) && !this.fight.held(`hand${h.id}`)).map((h) => `hand${h.id}`));
    if (!this.still && this.eye) for (const h of hands) if (this.closed.has(`hand${h.id}`) && !was.has(`hand${h.id}`)) { this.fight.punch(this.eye.ray(h.pts[9])); this.onPunch?.(this.side(`hand${h.id}`, h.pts[9])); }
  }
  private side(id: string, at: Pt): -1 | 1 { return id === 'hand0' ? -1 : id === 'hand1' || id === 'mouse' ? 1 : at.x < innerWidth / 2 ? -1 : 1; }

  /** Moves what is held, and says what to draw for each hand. */
  read(dt: number): Shown[] {
    const { eye, fight } = this, out: Shown[] = []; if (!eye) return out;
    const now = performance.now(); for (const [id, end] of this.slipping) if (now > end) { this.slipping.delete(id); fight.letGo(id); }
    const where = new Map<string, Pt>();
    for (const h of this.seen) where.set(`hand${h.id}`, h.cursor);
    for (const [id, list] of this.trails) if (!id.startsWith('hand') && list.length) where.set(id, list[list.length - 1]);
    if (!this.camera && this.mouse && !where.has('mouse')) where.set('mouse', this.mouse);
    for (const [id, at] of where) {
      const t = fight.held(id); if (t) fight.move(id, eye.hold(at, t.kind === 'house' || t.kind === 'boat' ? 2 : 1.3));
      const want = this.trails.has(id) ? (t ? .62 : 1) : 0, shut = (this.shut.get(id) ?? 0) + (want - (this.shut.get(id) ?? 0)) * (1 - Math.exp(-dt * 22)); this.shut.set(id, shut);
      out.push({ side: this.side(id, at), at, shut, pts: this.seen.find((h) => `hand${h.id}` === id)?.pts ?? null, busy: !!t });
    }
    if (!this.camera) for (const side of [-1, 1] as const) if (!out.some((h) => h.side === side)) out.push({ side, at: { x: innerWidth * (.5 + side * .33), y: innerHeight * .93 }, shut: .3, pts: null, busy: false, idle: true });   // waiting
    return out;
  }
}
