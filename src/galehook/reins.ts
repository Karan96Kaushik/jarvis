import type { Handler } from '../interaction';
import { folded } from '../palmstead/poses';
import { clamp, type Hand, type Pt } from '../tracking/types';
import type { V } from './beasts';
import type { Flight } from './flight';

/** Values worth tuning, in milliseconds. */
const CFG = { slip: 70, lost: 420, steer: 2.3, late: 320 /* how long a throw that finds nothing keeps trying while you hold on */ };
/** Works out where the screen points, supplied by the scene. */
export type Eye = { from(): V; ray(at: Pt): V };

/** Turns pinches, fists, fingers and mouse buttons into hooklines. Each hand has a line of its own. */
export class Reins implements Handler {
  frame?: (now: number) => void; eye: Eye | null = null; still = false; thrown = 0;
  /** Hands that seem to have opened, and when to believe it. */
  private slipping = new Map<string, number>(); private fists = new Set<string>(); private seen: Hand[] = []; private spots = new Map<string, Pt>(); private trying = new Map<string, number>(); private mouse: Pt | null = null;
  private flight: Flight; private camera: boolean;
  constructor(flight: Flight, camera: boolean) { this.flight = flight; this.camera = camera; }

  /** A throw that is a moment too soon is not wasted: it goes on looking for as long as you hold, for a third of a second. */
  private throwLine(id: string, at: Pt, last = false) {
    if (!this.eye || this.still) return; const from = this.eye.from(), way = this.eye.ray(at); if (!last && !this.flight.seek(from, way)) { if (!this.trying.has(id)) this.trying.set(id, performance.now() + CFG.late); return; }
    this.trying.delete(id); if (this.flight.hook(id, from, way)) this.thrown++;
  }
  grab(id: string, at: Pt, el: Element | null) {
    if (!this.eye || this.still || !el?.closest('.galehook-view')) return false;
    this.spots.set(id, at); if (this.slipping.delete(id) && this.flight.lines.has(id)) return true;   // it never really opened
    this.throwLine(id, at); return true;
  }
  drag(id: string, at: Pt) { this.spots.set(id, at); }
  drop(id: string, _at: Pt, lost: boolean) { this.spots.delete(id); this.trying.delete(id); if (id.startsWith('hand') && !this.still) this.slipping.set(id, performance.now() + (lost ? CFG.lost : CFG.slip)); else this.flight.letGo(id); }
  hover() {}
  /** A fist holds a line just as a pinch does, but is followed here. */
  refuse(id: string) { return this.fists.has(id); }
  pointAt(at: Pt | null) { this.mouse = at; }
  hands(hands: Hand[]) {
    this.seen = hands; const now = new Set<string>();
    for (const h of hands) { const id = `hand${h.id}`; if (!folded(h) || this.spots.has(id)) continue; now.add(id); if (!this.fists.has(id) && !this.still) { if (!(this.slipping.delete(id) && this.flight.lines.has(id))) this.throwLine(id, h.pts[9]); } }
    for (const id of this.fists) if (!now.has(id) && !this.spots.has(id)) { this.trying.delete(id); this.slipping.set(id, performance.now() + (hands.some((h) => `hand${h.id}` === id) ? CFG.slip : CFG.lost)); }
    this.fists = now;
  }
  /** Where each hand, finger or the mouse points now, and which way that leans. */
  read(): { id: string; at: Pt }[] {
    const now = performance.now(); for (const [id, end] of this.slipping) if (now > end) { this.slipping.delete(id); this.flight.letGo(id); }
    if (this.still) this.trying.clear(); for (const [id, end] of this.trying) { const at = this.spots.get(id) ?? this.seen.find((h) => `hand${h.id}` === id)?.pts[9]; if (at) this.throwLine(id, at, now > end); else this.trying.delete(id); }
    const out = this.camera ? this.seen.map((h) => ({ id: `hand${h.id}`, at: h.cursor })) : [...this.spots].filter(([id]) => id.startsWith('touch')).map(([id, at]) => ({ id, at })); if (!this.camera && this.mouse) out.push({ id: 'mouse', at: this.mouse });
    const x = out.length ? out.reduce((n, o) => n + o.at.x, 0) / out.length / innerWidth - .5 : 0, lean = Math.abs(x) < .1 ? 0 : x - Math.sign(x) * .1; this.flight.steer = this.still ? 0 : clamp(lean * CFG.steer, -1, 1); return out;
  }
}
