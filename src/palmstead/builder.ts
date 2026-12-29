import type { Handler } from '../interaction';
import { dist, mid, type Hand, type Pt } from '../tracking/types';
import { City, GROUND, isBuilding, TOWN_TOP, xz, at as cellAt, type Use } from './city';
import { folded, poseOf, type Pose } from './poses';
import { px } from './shapes';
import type { Mark, Place, World } from './world';

/** Values worth tuning. */
const CFG = {
  sign: 380,        // ms a hand sign is held before it counts
  fist: 170,        // ms a fist is held before it smashes
  settle: 260,      // ms after letting go of a pinch during which signs are ignored
  second: 320,      // ms within which a second pinch means "move the view", undoing what the first had begun
  corner: 2,        // plots a road must stray sideways before it turns, so an unsteady hand still draws straight
  palm: 900,        // ms an open palm is held to set the city down
  decide: 20,       // px a pinched tower moves before sideways means carry and up or down means height
  floor: .024,      // share of the screen height that one floor takes to pull up
  linger: 230,      // ms between floors while a hand rests on one plot of town
  again: 120,       // ms at least between smashes in one sweep
  touch: 90,        // ms a finger waits before it starts building, in case a second one joins to move the city
  slip: 9,          // px a finger moves before it starts at once
  sweep: 34,        // px a smashing hand moves before it smashes again
};
const KEY = 'palmstead.city.v2', PLACE_KEY = 'palmstead.place.v2';

export type Tool = Use | 'smash' | 'meteor' | 'twister';
export type Break = Exclude<Tool, Use>;
export const TOOLS: { id: Tool; name: string; sign?: Exclude<Pose, null | 'palm'>; how: string }[] = [
  { id: 'town', name: 'Town', sign: 'one', how: 'Pinch and sweep. Linger to grow taller.' },
  { id: 'tower', name: 'Tower', sign: 'two', how: 'Pinch and pull up. Drag a tower sideways to move it.' },
  { id: 'road', name: 'Road', sign: 'three', how: 'Pinch and draw.' },
  { id: 'tree', name: 'Trees', sign: 'little', how: 'Pinch and sweep.' },
  { id: 'smash', name: 'Smash', sign: 'fist', how: 'Make a fist, any time. Sweep it to keep smashing.' },
  { id: 'meteor', name: 'Meteor', how: 'Pinch to aim. Hold for a bigger one, then let go.' },
  { id: 'twister', name: 'Twister', how: 'Pinch and drag it through the city.' },
];
const breaks = (t: Tool): t is Break => t === 'smash' || t === 'meteor' || t === 'twister';

const SIGNS: Record<Exclude<Pose, null>, string> = { one: 'one finger', two: 'two fingers', three: 'three fingers', little: 'little finger', fist: 'fist', palm: 'open palm' };

export type View = { tool: Tool; news: { key: number; text: string } | null; placing: boolean };
type Stroke = { id: string; tool: Use; cell: number; from: Pt; base: number; t: number; grown: number; path?: number[]; seen?: number; grip?: 'undecided' | 'height' | 'carry'; home?: number; bad?: boolean };
/** A break in progress. `ready` is when it may start: a pinch waits a moment, in case the other hand joins to move the city. */
type Blow = { id: string; tool: Break; p: Pt; ready: number; t: number; hits: number; last: Pt; lastAt: number };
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
  private blow: Blow | null = null;
  private waiting: { id: string; p: Pt; at: number } | null = null;
  private steering: { world: NonNullable<ReturnType<World['hold']>>; mid: Pt; gap: number; turn: number } | null = null;
  private signs = new Map<string, Sign>();
  private fists = new Set<string>();
  private closed = new Set<string>();
  private seen = new Map<string, string>();
  private pointers: Pt[] = [];
  private mouse: Pt | null = null;
  private quietUntil = 0;
  private placingSince = 0;
  private lastSave = 0; private savedVersion = -1; private newsKey = 0;
  private fresh = false;

  constructor() {
    try { this.fresh = !this.city.load(localStorage.getItem(KEY)); } catch { this.fresh = true; }
    this.view = { tool: 'town', news: null, placing: false };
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
    // Nobody should start with an empty island: there would be nothing to break.
    if (this.fresh) { this.fresh = false; this.city.fill(); world.wave(); }
  }
  placeAgain() { this.letGo(); this.placingSince = performance.now(); this.set({ placing: true }); }
  setDown() {
    if (!this.view.placing) return;
    this.set({ placing: false }); this.keepPlace();
    this.say('City set down. Pinch to build, make a fist to smash.');
  }
  /** Back to the view the city starts with. */
  centre() { this.letGo(); this.world?.centre(); this.keepPlace(); }
  private keepPlace() { try { if (this.world) localStorage.setItem(PLACE_KEY, JSON.stringify(this.world.place)); } catch { /* private window */ } }

  say(text: string) { this.set({ news: { key: ++this.newsKey, text } }); }
  pick(tool: Tool) { if (tool !== this.view.tool) this.set({ tool }); }
  private letGo() { this.waiting = null; this.endStroke(); this.stopBlow(); }

  // The big buttons
  undo() {
    this.letGo();
    const done = this.city.undo();
    if (!done) this.say('Nothing to undo.'); else if (done.mended.length) this.world?.mend(done.mended);
    this.save();
  }
  fill() {
    this.letGo(); this.city.begin();
    const used = this.city.fill();
    this.city.commit(); this.world?.wave();
    if (used < 12) this.say('The island is full. Break something first.');
    this.save();
  }
  breakAll() {
    this.letGo();
    if (this.city.cells.some((c) => c.use)) this.world?.breakAll(); else this.say('Nothing left to break.');
  }
  nextSky() { if (this.world) this.say(this.world.scenery.next()); }

  // Pinches, and the mouse
  grab(id: string, p: Pt, el: Element | null) {
    if (!el?.closest('.palmstead-view') || !this.world) return false;
    this.held.set(id, p);
    if (this.held.size === 2 || this.view.placing) this.beginSteering(); else if (!this.steering) { if (id.startsWith('touch')) this.waiting = { id, p, at: performance.now() + CFG.touch }; else this.begin(id, p); }
    return true;
  }
  private begin(id: string, p: Pt) {
    if (breaks(this.view.tool)) this.beginBlow(id, this.view.tool, p, id.startsWith('hand') ? CFG.second / 2 : 0); else this.beginStroke(id, p, this.view.tool);
  }
  private stopWaiting() { const w = this.waiting; this.waiting = null; if (w) this.begin(w.id, w.p); }
  drag(id: string, p: Pt) {
    if (!this.held.has(id)) return;
    this.held.set(id, p);
    if (this.waiting?.id === id && dist(this.waiting.p, p) > CFG.slip) this.stopWaiting();
    if (this.steering) { this.steer(); return; }
    if (this.stroke?.id === id) this.moveStroke(this.stroke, p);
    if (this.blow?.id === id) this.blow.p = p;
  }
  drop(id: string, _p?: Pt, lost = false) {
    if (!this.held.delete(id)) return;
    this.quietUntil = performance.now() + CFG.settle;
    if (this.waiting?.id === id) { if (lost) this.waiting = null; else this.stopWaiting(); }   // a quick tap
    if (this.stroke?.id === id) this.endStroke();
    if (this.blow?.id === id) this.endBlow(lost);
    if (this.steering && this.view.placing && this.held.size) this.beginSteering();   // the other hand carries on alone
    else if (!this.held.size && this.steering) { this.steering = null; this.keepPlace(); }
  }
  refuse(id: string) { return this.closed.has(id); }
  hover(points: Pt[]) { this.pointers = points; }
  pointAt(p: Pt | null) { this.mouse = p; }

  private beginStroke(id: string, p: Pt, tool: Use) {
    const world = this.world!, over = world.pick(p, false), now = performance.now(), built = over >= 0 && isBuilding(this.city.cells[over].use);
    // With the tower tool, a building already there can be picked up or made taller.
    if (built && tool === 'tower') {
      const c = this.city.cells[over];
      this.city.begin();
      this.stroke = { id, tool: c.use!, cell: over, home: over, from: p, base: c.level, t: now, grown: now, grip: 'undecided' };
      return;
    }
    const cell = tool === 'tower' ? over : world.pick(p, true);
    if (cell < 0) return;
    if (tool === 'tower' && !this.city.allows(cell, tool)) { this.say(GROUND[cell] === 'water' ? 'Towers need dry land.' : 'There is a road here. Smash it first.'); return; }
    this.city.begin();
    this.stroke = { id, tool, cell, from: p, base: 2, t: now, grown: now };
    if (tool === 'tower') this.city.put(cell, tool, 2); else this.paint(tool, cell);
    if (tool === 'road') this.stroke.path = [cell];
  }
  private moveStroke(s: Stroke, p: Pt) {
    if (s.grip === 'undecided') {
      if (dist(s.from, p) < CFG.decide) return;
      s.grip = Math.abs(p.x - s.from.x) > Math.abs(p.y - s.from.y) ? 'carry' : 'height';
    }
    if (s.grip === 'carry') { this.carryBuilding(s, this.world!.pick(p, true)); return; }
    if (s.tool === 'tower' || s.grip === 'height') {
      const floors = Math.max(1, s.base + Math.round((s.from.y - p.y) / (innerHeight * CFG.floor)));
      this.city.put(s.cell, s.tool, floors);
      return;
    }
    const to = this.world!.pick(p, true);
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
    s.cell = to; s.grown = performance.now();
  }
  /** The building goes wherever there is room. Over anything else it waits at the last good plot and the marker turns red. */
  private carryBuilding(s: Stroke, to: number) {
    if (to < 0 || to === s.seen) return;
    s.seen = to;
    const from = s.home!, under = to === from ? null : this.city.cells[to].use;
    s.bad = to !== from && to !== s.cell && (GROUND[to] !== 'land' || under === 'road' || isBuilding(under));
    if (s.bad || to === s.cell) return;
    this.city.revert(); this.city.begin();
    const { use, level, look } = this.city.cells[from];
    if (to !== from) { this.city.put(from, null); this.city.put(to, use, level, look); }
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
  private paint(tool: Use, cell: number) {
    const c = this.city.cells[cell];
    if (tool !== 'town') this.city.put(cell, tool);
    else if (c?.use === 'town') this.taller(cell);
    else if (c?.use !== 'tower') this.city.put(cell, tool, 1 + Math.random() ** 1.6 * 5);
  }
  private taller(cell: number) { const { level } = this.city.cells[cell]; if (level < TOWN_TOP) this.city.put(cell, 'town', level + 1); }
  private endStroke() { if (!this.stroke) return; this.stroke = null; this.city.commit(); this.save(); }
  private dropStroke() { if (!this.stroke) return; this.stroke = null; this.city.revert(); }

  // Breaking
  private beginBlow(id: string, tool: Break, p: Pt, wait: number) { const t = performance.now(); this.blow = { id, tool, p, t, ready: t + wait, hits: 0, last: p, lastAt: 0 }; }
  private endBlow(lost: boolean) {
    const b = this.blow, w = this.world;
    this.blow = null;
    if (!b || !w) return;
    if (b.tool === 'twister') w.twist(null);
    if (lost) return;
    if (b.tool === 'smash' && !b.hits) this.strike(b);
    if (b.tool === 'meteor') { const at = this.aim(b.p); if (at) w.meteor(at.x, at.z, w.size((performance.now() - b.t) / 1000)); }
  }
  private stopBlow() { if (this.blow?.tool === 'twister') this.world?.twist(null); this.blow = null; }
  private strike(b: Blow) { const cell = this.world!.pick(b.p, false); b.hits++; b.last = b.p; b.lastAt = performance.now(); if (cell >= 0) this.world!.smash(cell); }
  /** The middle of the plot, or of the building, being pointed at. */
  private aim(p: Pt) { const cell = this.world!.pick(p, false); return cell < 0 ? null : middle(cell); }
  private runBlow(b: Blow, now: number) {
    if (now < b.ready) return;
    if (b.tool === 'twister') this.world!.twist(this.world!.spot(b.p));
    if (b.tool === 'smash' && (!b.hits || (dist(b.p, b.last) > CFG.sweep && now - b.lastAt > CFG.again))) this.strike(b);
  }

  // Moving the whole city: both hands at any time, or one hand while placing it
  private pair() { const p = [...this.held.entries()].sort(([m], [n]) => m.localeCompare(n)).map(([, at]) => at); return [p[0], p[1] ?? p[0]] as const; }
  private beginSteering() {
    this.waiting = null; this.stopBlow();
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
      if (pose === 'fist') { this.fist(id, h.pts[9], now - s.since); continue; }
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
    if (heldFor < CFG.fist || !this.world || this.steering || this.stroke) return;
    if (this.blow?.id === id && this.blow.tool === 'smash') this.blow.p = p;
    else if (!this.blow || this.blow.id === id) { this.stopBlow(); this.beginBlow(id, 'smash', p, 0); }
  }
  private unfist(id: string) {
    if (!this.fists.delete(id)) return;
    this.quietUntil = performance.now() + CFG.settle;
    if (this.blow?.id === id) this.stopBlow();
  }

  /** The floor count to show while a building is being pulled up. */
  raising() { const s = this.stroke; return s && (s.grip ? s.grip === 'height' : s.tool === 'tower') ? { cell: s.cell, floors: this.city.cells[s.cell].level } : null; }
  /** What to mark on the ground: the plot being worked on, or whatever is being pointed at. */
  marks(): Mark[] {
    const w = this.world, s = this.stroke, b = this.blow;
    if (!w || this.steering || this.view.placing) return [];
    if (s) return [{ ...middle(s.bad ? s.seen! : s.cell), tool: s.tool, bad: s.bad }];
    const reach = (t: Tool, charged = 0) => (t === 'smash' ? 1.45 : t === 'twister' ? 1.4 : t === 'meteor' ? w.size(charged) : undefined);
    if (b) { const at = b.tool === 'twister' ? w.spot(b.p) : this.aim(b.p); return at ? [{ ...at, tool: b.tool, r: reach(b.tool, (performance.now() - b.t) / 1000) }] : []; }
    const tool: Tool = this.fists.size ? 'smash' : this.view.tool, points = this.pointers.length ? this.pointers : this.mouse ? [this.mouse] : [];
    return points.flatMap((p) => { const cell = w.pick(p, !breaks(tool) && tool !== 'tower'); return cell < 0 ? [] : [{ ...middle(cell), tool, r: reach(tool) }]; });
  }

  /** One line on what the hands are doing, for the debug panel. */
  doing(): string {
    const s = this.stroke;
    return this.steering ? 'moving the city' : this.view.placing ? 'placing the city' : this.blow ? this.blow.tool : !s ? 'nothing held'
      : s.grip === 'carry' ? 'carrying a building' : s.grip === 'undecided' ? 'building held' : s.tool === 'tower' ? 'setting height' : `drawing ${s.tool}`;
  }
  /** What a hand is doing in words, or null when it is out of sight. */
  signOf(id: string) { return this.seen.get(id) ?? null; }

  tick(now: number) {
    if (this.waiting && performance.now() >= this.waiting.at) this.stopWaiting();
    const s = this.stroke;
    if (s?.tool === 'town' && !s.grip && now - s.grown > CFG.linger) { s.grown = now; if (this.city.cells[s.cell].use === 'town') this.taller(s.cell); }
    if (this.blow && this.world) this.runBlow(this.blow, performance.now());
    if (now - this.lastSave > 3000) this.save();
  }
  save() {
    this.lastSave = performance.now();
    if (this.stroke) return;
    if (this.city.version === this.savedVersion) return;
    this.savedVersion = this.city.version;
    try { localStorage.setItem(KEY, this.city.save()); } catch { /* private window: lasts until the page closes */ }
  }
}

const middle = (cell: number) => { const [x, z] = xz(cell); return { x: px(x), z: px(z) }; };
