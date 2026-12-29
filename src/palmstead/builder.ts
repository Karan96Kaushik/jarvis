import type { Handler } from '../interaction';
import { dist, mid, type Hand, type Pt } from '../tracking/types';
import { City, GROUND, TIERS, xz, at as cellAt, type Stats, type Use } from './city';
import { folded, poseOf, type Pose } from './poses';
import type { Place, World } from './world';

/** Values worth tuning. */
const CFG = {
  sign: 380,        // ms a hand sign is held before it counts
  fist: 450,        // ms a fist is held before it starts clearing
  settle: 260,      // ms after letting go of a pinch during which signs are ignored
  second: 320,      // ms within which a second pinch means "move the view", undoing what the first had begun
  corner: 2,        // plots a road must stray sideways before it turns, so an unsteady hand still draws straight
  palm: 900,        // ms an open palm is held to set the city down
  decide: 20,       // px a pinched building moves before sideways means carry and up or down means height
  floor: .028,      // share of the screen height that one floor takes to pull up
};
const KEY = 'palmstead.city.v1', PLACE_KEY = 'palmstead.place.v1';

export type Tool = Use | 'clear';
export const TOOLS: { id: Tool; name: string; sign: Exclude<Pose, null | 'palm'>; how: string }[] = [
  { id: 'road', name: 'Road', sign: 'one', how: 'Pinch and drag' },
  { id: 'home', name: 'Homes', sign: 'two', how: 'Pinch, pull up' },
  { id: 'shop', name: 'Shops', sign: 'three', how: 'Pinch, pull up' },
  { id: 'park', name: 'Trees', sign: 'little', how: 'Pinch and drag' },
  { id: 'clear', name: 'Clear', sign: 'fist', how: 'Hold a fist' },
];

const SIGNS: Record<Exclude<Pose, null>, string> = { one: 'one finger', two: 'two fingers', three: 'three fingers', little: 'little finger', fist: 'fist', palm: 'open palm' };

export type View = { tool: Tool; stats: Stats; news: { key: number; text: string; big: boolean } | null; placing: boolean };
type Stroke = { id: string; tool: Tool; cell: number; from: Pt; base: number; t: number; path?: number[]; seen?: number; grip?: 'undecided' | 'height' | 'carry'; home?: number; bad?: boolean };
type Sign = { pose: Pose; since: number; used: boolean };

/** Turns pinches, signs and the mouse into building. Buttons on screen are dealt with before anything reaches here. */
export class Builder implements Handler {
  readonly city = new City();
  /** Set by the screen: draws one frame. */
  frame?: (now: number) => void;
  private world: World | null = null;
  private view: View;
  private subs = new Set<() => void>();
  private held = new Map<string, Pt>();
  private stroke: Stroke | null = null;
  private steering: { world: NonNullable<ReturnType<World['hold']>>; mid: Pt; gap: number; turn: number } | null = null;
  private signs = new Map<string, Sign>();
  private fists = new Set<string>();
  private closed = new Set<string>();
  private seen = new Map<string, string>();
  private pointers: Pt[] = [];
  private mouse: Pt | null = null;
  private quietUntil = 0;
  private placingSince = 0;
  private lastSave = 0; private lastStats = 0; private savedVersion = -1; private last = 0; private tier = 0; private newsKey = 0;

  constructor() {
    try { this.city.load(localStorage.getItem(KEY)); } catch { /* private window */ }
    this.tier = this.city.tier;
    this.view = { tool: 'road', stats: this.city.stats(), news: null, placing: false };
  }
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  get = () => this.view;
  private set(patch: Partial<View>) { this.view = { ...this.view, ...patch }; this.subs.forEach((f) => f()); }
  /** Over the camera, the city is placed by hand first, unless it was placed on an earlier visit. */
  attach(world: World | null, overCamera = false) {
    this.world = world;
    if (!world) return;
    let known: Place | null = null;
    try {
      const p = JSON.parse(localStorage.getItem(PLACE_KEY) ?? 'null');
      if (p && ['x', 'z', 'far', 'turn', 'tilt'].every((k) => Number.isFinite(p[k]))) known = p;
    } catch { /* place it again */ }
    if (known) world.place = known; else if (overCamera) this.placeAgain();
  }
  placeAgain() { this.endStroke(); this.placingSince = performance.now(); this.set({ placing: true }); }
  setDown() {
    if (!this.view.placing) return;
    this.set({ placing: false }); this.keepPlace();
    this.say('City set down. Hold up one finger to draw a road.');
  }
  private keepPlace() { try { if (this.world) localStorage.setItem(PLACE_KEY, JSON.stringify(this.world.place)); } catch { /* private window */ } }

  say(text: string, big = false) { this.set({ news: { key: ++this.newsKey, text, big } }); }
  pick(tool: Tool) { if (tool !== this.view.tool) this.set({ tool }); }
  undo() { this.endStroke(); if (!this.city.undo()) this.say('Nothing to undo.'); this.refresh(); }
  restart() { this.stroke = null; this.city.clear(); this.tier = 0; this.save(); this.refresh(); }
  private refresh() { this.set({ stats: this.city.stats() }); }

  // Pinches, and the mouse
  grab(id: string, p: Pt, el: Element | null) {
    if (!el?.closest('.palmstead-view') || !this.world) return false;
    this.held.set(id, p);
    if (this.held.size === 2 || this.view.placing) this.beginSteering(); else if (!this.steering) this.beginStroke(id, p);
    return true;
  }
  drag(id: string, p: Pt) {
    if (!this.held.has(id)) return;
    this.held.set(id, p);
    if (this.steering) { this.steer(); return; }
    if (this.stroke?.id === id) this.moveStroke(this.stroke, p);
  }
  drop(id: string) {
    if (!this.held.delete(id)) return;
    this.quietUntil = performance.now() + CFG.settle;
    if (this.stroke?.id === id) this.endStroke();
    if (this.steering && this.view.placing && this.held.size) this.beginSteering();   // the other hand carries on alone
    else if (!this.held.size && this.steering) { this.steering = null; this.keepPlace(); }
  }
  refuse(id: string) { return this.closed.has(id); }
  hover(points: Pt[]) { this.pointers = points; }
  pointAt(p: Pt | null) { this.mouse = p; }

  private beginStroke(id: string, p: Pt) {
    const tool = this.view.tool, over = this.world!.pick(p, false), built = over >= 0 && this.isBuilding(over);
    // A building already there can be picked up or made taller, whatever is chosen to build with.
    if (built && tool !== 'clear') {
      const c = this.city.cells[over];
      this.city.begin();
      this.stroke = { id, tool: c.use!, cell: over, home: over, from: p, base: c.level, t: performance.now(), grip: 'undecided' };
      return;
    }
    const cell = tool === 'road' || tool === 'park' ? this.world!.pick(p, true) : over;
    if (cell < 0) return;
    this.city.begin();
    const c = this.city.cells[cell], raising = tool === 'home' || tool === 'shop';
    if (raising && !this.city.allows(cell, tool)) {
      this.say(GROUND[cell] === 'water' ? 'Buildings need dry land.' : 'There is a road here. Clear it first.');
      return;
    }
    this.stroke = { id, tool, cell, from: p, base: Math.max(c.level, 1), t: performance.now() };
    if (raising) this.city.put(cell, tool as Use, this.stroke.base); else this.paint(tool, cell);
    if (tool === 'road') this.stroke.path = [cell];
  }
  private isBuilding(i: number) { const u = this.city.cells[i].use; return u === 'home' || u === 'shop'; }
  private moveStroke(s: Stroke, p: Pt) {
    if (s.grip === 'undecided') {
      if (dist(s.from, p) < CFG.decide) return;
      s.grip = Math.abs(p.x - s.from.x) > Math.abs(p.y - s.from.y) ? 'carry' : 'height';
    }
    if (s.grip === 'carry') { this.carryBuilding(s, this.world!.pick(p, true)); return; }
    if (s.tool === 'home' || s.tool === 'shop') {
      const floors = Math.max(1, s.base + Math.round((s.from.y - p.y) / (innerHeight * CFG.floor)));
      this.city.put(s.cell, s.tool, floors);
      return;
    }
    const to = this.world!.pick(p, s.tool !== 'clear');
    if (to < 0) return;
    if (s.path) { if (to !== s.seen) { s.seen = to; this.road(s, s.path, to); } return; }
    if (to === s.cell) return;
    // Fill in the plots between two results, one side-step at a time, so quick strokes stay joined up.
    let [x, z] = xz(s.cell);
    const [tx, tz] = xz(to);
    while (x !== tx || z !== tz) {
      if (Math.abs(tx - x) >= Math.abs(tz - z)) x += Math.sign(tx - x); else z += Math.sign(tz - z);
      this.paint(s.tool, cellAt(x, z));
    }
    s.cell = to;
  }
  /** The building goes wherever there is room. Over anything else it waits at the last good plot and the marker turns red. */
  private carryBuilding(s: Stroke, to: number) {
    if (to < 0 || to === s.seen) return;
    s.seen = to;
    const from = s.home!, under = to === from ? null : this.city.cells[to].use;
    s.bad = to !== from && to !== s.cell && (GROUND[to] !== 'land' || under === 'road' || this.isBuilding(to));
    if (s.bad || to === s.cell) return;
    this.city.revert(); this.city.begin();
    const { use, level } = this.city.cells[from];
    if (to !== from) { this.city.put(from, null); this.city.put(to, use, level); }
    this.world!.shift(s.cell, to);
    s.cell = to;
  }
  /** `path` holds the start of the road and each corner so far. The last leg follows the hand and is redrawn as it moves. */
  private road(s: Stroke, path: number[], to: number) {
    const [tx, tz] = xz(to), [ax, az] = xz(path[path.length - 1]), before = path.length > 1 ? xz(path[path.length - 2]) : null;
    // Legs alternate, so after a corner the direction is already known.
    const across = before ? before[0] === ax : Math.abs(tx - ax) >= Math.abs(tz - az);
    const stray = across ? Math.abs(tz - az) : Math.abs(tx - ax), along = across ? Math.abs(tx - ax) : Math.abs(tz - az);
    const end = across ? cellAt(tx, az) : cellAt(ax, tz);
    const turns = stray >= CFG.corner && along > 0;
    if (turns) path.push(end);
    this.city.revert(); this.city.begin();
    this.trace([...path, turns ? to : end]);
    s.cell = turns ? to : end;
  }
  private trace(stops: number[]) {
    this.paint('road', stops[0]);
    for (let n = 1; n < stops.length; n++) {
      let [x, z] = xz(stops[n - 1]);
      const [ex, ez] = xz(stops[n]);
      while (x !== ex || z !== ez) { x += Math.sign(ex - x); z += Math.sign(ez - z); this.paint('road', cellAt(x, z)); }
    }
  }
  private paint(tool: Tool, cell: number) { this.city.put(cell, tool === 'clear' ? null : tool); }
  private endStroke() { if (!this.stroke) return; this.stroke = null; this.city.commit(); this.save(); this.refresh(); }
  private dropStroke() { if (!this.stroke) return; this.stroke = null; this.city.revert(); this.refresh(); }

  // Moving the whole city: both hands at any time, or one hand while placing it
  private pair() { const p = [...this.held.entries()].sort(([m], [n]) => m.localeCompare(n)).map(([, at]) => at); return [p[0], p[1] ?? p[0]] as const; }
  private beginSteering() {
    if (this.stroke) { if (performance.now() - this.stroke.t < CFG.second) this.dropStroke(); else this.endStroke(); }
    const [a, b] = this.pair(), m = mid(a, b), world = this.world!.hold(m);
    this.steering = { world, mid: m, gap: Math.max(dist(a, b), 40), turn: Math.atan2(b.y - a.y, b.x - a.x) };
  }
  private steer() {
    const [a, b] = this.pair(), h = this.steering!;
    if (a === b) { if (this.view.placing) this.world!.carry(h.world, a, 1, 0); return; }
    const turn = Math.atan2(b.y - a.y, b.x - a.x) - h.turn;
    this.world!.carry(h.world, mid(a, b), h.gap / Math.max(dist(a, b), 40), Math.atan2(Math.sin(turn), Math.cos(turn)));
  }

  // Hand signs
  hands(hands: Hand[], now: number) {
    const ids = new Set(hands.map((h) => `hand${h.id}`));
    this.seen.clear();
    this.closed = new Set(hands.filter(folded).map((h) => `hand${h.id}`));
    for (const id of [...this.signs.keys()]) if (!ids.has(id)) { this.signs.delete(id); this.unfist(id); }
    for (const h of hands) {
      const id = `hand${h.id}`, pose = poseOf(h);
      this.seen.set(id, pose ? SIGNS[pose] : h.pinched && !this.closed.has(id) ? 'pinch' : 'no sign');
      let s = this.signs.get(id);
      if (!s || s.pose !== pose) {
        if (s?.pose === 'fist') this.unfist(id);
        this.signs.set(id, s = { pose, since: now, used: false });
      }
      if (this.view.placing) {
        if (pose === 'palm' && !this.held.size && now - Math.max(s.since, this.placingSince + 900) > CFG.palm) { s.used = true; this.setDown(); }
        continue;
      }
      if (pose === 'fist') { this.fist(id, h.cursor, now - s.since); continue; }
      if (!pose || s.used || this.held.has(id) || now < this.quietUntil || now - s.since < CFG.sign) continue;
      s.used = true;
      const chosen = TOOLS.find((t) => t.sign === pose);
      if (chosen) this.pick(chosen.id);
    }
  }
  private fist(id: string, p: Pt, heldFor: number) {
    if (!this.fists.has(id)) {
      // Closing the hand passes through a pinch, so take back whatever that pinch began.
      const young = this.stroke?.id === id && performance.now() - this.stroke.t < CFG.second;
      if (this.held.has(id) && !young) return;   // a pinch that has gone on a while is still a pinch
      if (young) this.dropStroke();
      this.held.delete(id);
      this.fists.add(id);
    }
    if (heldFor < CFG.fist || !this.world || this.steering) return;
    if (this.stroke?.id === id) { this.moveStroke(this.stroke, p); return; }
    const cell = this.stroke ? -1 : this.world.pick(p, false);
    if (cell < 0) return;
    this.city.begin();
    this.stroke = { id, tool: 'clear', cell, from: p, base: 0, t: performance.now() };
    this.paint('clear', cell);
  }
  private unfist(id: string) {
    if (!this.fists.delete(id)) return;
    this.quietUntil = performance.now() + CFG.settle;
    if (this.stroke?.id === id) this.endStroke();
  }

  /** What to mark on the ground: the plot being worked on, or whatever is being pointed at. */
  marks(): { cell: number; tool: Tool; floors: number; bad?: boolean }[] {
    if (!this.world || this.steering || this.view.placing) return [];
    const s = this.stroke;
    if (s?.grip === 'carry') return [{ cell: s.bad ? s.seen! : s.cell, tool: s.tool, floors: 0, bad: s.bad }];
    if (s) return [{ cell: s.cell, tool: s.tool, floors: s.tool === 'home' || s.tool === 'shop' ? this.city.cells[s.cell].level : 0 }];
    const tool = this.fists.size ? 'clear' as const : this.view.tool, points = this.pointers.length ? this.pointers : this.mouse ? [this.mouse] : [];
    return points.map((p) => ({ cell: this.world!.pick(p, tool === 'road' || tool === 'park'), tool, floors: 0 })).filter((m) => m.cell >= 0);
  }

  /** One line on what the hands are doing, for the debug panel. */
  doing(): string {
    const s = this.stroke;
    return this.steering ? 'moving the city' : this.view.placing ? 'placing the city' : !s ? 'nothing held'
      : s.tool === 'clear' ? 'clearing' : s.grip === 'carry' ? 'carrying a building' : s.grip === 'undecided' ? 'building held'
      : s.tool === 'home' || s.tool === 'shop' ? 'setting height' : s.tool === 'road' ? 'drawing a road' : 'planting';
  }
  /** What a hand is doing in words, or null when it is out of sight. */
  signOf(id: string) { return this.seen.get(id) ?? null; }

  tick(now: number) {
    const dt = Math.min((now - (this.last || now)) / 1000, .2);
    this.last = now;
    this.city.step(dt);
    if (this.city.tier > this.tier) {
      this.tier = this.city.tier;
      const t = TIERS[this.tier];
      this.say(`${t.name}. You can now build up to ${t.cap} floors.`, true);
    }
    if (now - this.lastStats > 250) {
      this.lastStats = now;
      const s = this.city.stats(), old = this.view.stats;
      if ((Object.keys(s) as (keyof Stats)[]).some((k) => s[k] !== old[k])) this.set({ stats: s });
    }
    if (now - this.lastSave > 5000) this.save();
  }
  save() {
    this.lastSave = performance.now();
    if (this.stroke) return;
    const mark = this.city.version + Math.round(this.city.people) / 1e6;
    if (mark === this.savedVersion) return;
    this.savedVersion = mark;
    try { localStorage.setItem(KEY, this.city.save()); } catch { /* private window: lasts until the page closes */ }
  }
}
