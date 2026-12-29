import { clamp, dist, mid, type Frame, type Hand, type Pt } from './tracking/types';

/**
 * Lets pinches (and the mouse) operate ordinary DOM elements:
 *   [data-panel]  can be dragged; two hands on one panel resize it
 *   [data-tap]    is clicked by a pinch and release
 * Position lives on the element's own style, so dragging never re-renders React.
 */

/** A game can take grabs for itself. Buttons are offered first, then the game, then panels. */
export interface Handler {
  /** Return true to take this grab; drag() and drop() then follow for the same id. */
  grab(id: string, at: Pt, el: Element | null): boolean;
  drag(id: string, at: Pt): void;
  /** `lost` means tracking dropped out, so nothing should happen as a result. */
  drop(id: string, at: Pt, lost: boolean): void;
  hover(points: Pt[]): void;
  /** Whole hands, for games that read signs as well as pinches. Called before that frame's grabs. */
  hands?(hands: Hand[], now: number): void;
  /** Return true to ignore a pinch altogether, buttons included. */
  refuse?(id: string): boolean;
  /** Called once per display frame, after the hands, so a game needs no loop of its own. */
  frame?(now: number): void;
}
let handler: Handler | null = null;
export const runFrame = (now: number) => handler?.frame?.(now);
export function setHandler(h: Handler | null) {
  if (handler) for (const [id, g] of grabs) if (g.taken) { handler.drop(id, g.at, true); grabs.delete(id); }
  handler = h;
}

type Place = { x: number; y: number; s: number };
type Grab = { panel: HTMLElement | null; tap: HTMLElement | null; from: Pt; at: Pt; moved: boolean; taken?: boolean };

const TAP_SLOP = 26;   // px a pinch may wander and still count as a tap
const DWELL = 220;     // ms the gaze must rest on a panel to focus it
const REACH = 130;     // px outside a panel that still counts as looking at it
const STICKY = 60;     // px of advantage the focused panel keeps over its neighbours

const places = new WeakMap<HTMLElement, Place>();
const grabs = new Map<string, Grab>();
const bases = new Map<HTMLElement, { place: Place; centre: Pt; gap: number }>();
const placeOf = (el: HTMLElement) => places.get(el) ?? { x: 0, y: 0, s: 1 };

function apply(el: HTMLElement, p: Place) {
  const w = el.offsetWidth / 2, h = el.offsetHeight / 2, cx = el.offsetLeft + w, cy = el.offsetTop + h;
  const next = {
    x: clamp(p.x, 40 - cx, innerWidth - 40 - cx), y: clamp(p.y, 40 - cy, innerHeight - 40 - cy), s: clamp(p.s, .6, 1.8),
  };
  places.set(el, next);
  el.style.translate = `${next.x}px ${next.y}px`;
  el.style.scale = String(next.s);
}

const holders = (el: HTMLElement) => [...grabs.values()].filter((g) => g.panel === el && (!g.tap || g.moved));

/** Start measuring again whenever a hand joins or leaves, so the panel never jumps. */
function rebase(el: HTMLElement) {
  const h = holders(el);
  el.toggleAttribute('data-held', h.length > 0);
  if (!h.length) { bases.delete(el); return; }
  const [a, b] = h;
  bases.set(el, { place: placeOf(el), centre: b ? mid(a.at, b.at) : a.at, gap: b ? Math.max(dist(a.at, b.at), 1) : 0 });
}

function down(id: string, at: Pt) {
  if (handler?.refuse?.(id)) return;
  const el = document.elementFromPoint(at.x, at.y);
  const g: Grab = {
    panel: el?.closest<HTMLElement>('[data-panel]') ?? null, tap: el?.closest<HTMLElement>('[data-tap]') ?? null,
    from: at, at, moved: false,
  };
  grabs.set(id, g);
  if (!g.tap && handler?.grab(id, at, el)) { g.taken = true; g.panel = null; return; }
  if (g.panel) rebase(g.panel);
}

function move(id: string, at: Pt) {
  const g = grabs.get(id);
  if (!g) return;
  g.at = at;
  if (g.taken) { handler?.drag(id, at); return; }
  if (!g.moved && dist(g.from, at) > TAP_SLOP) { g.moved = true; if (g.panel && g.tap) rebase(g.panel); }
  const base = g.panel && bases.get(g.panel);
  if (!g.panel || !base) return;
  const [a, b] = holders(g.panel), c = b ? mid(a.at, b.at) : a.at;
  apply(g.panel, {
    x: base.place.x + c.x - base.centre.x, y: base.place.y + c.y - base.centre.y,
    s: b ? base.place.s * dist(a.at, b.at) / base.gap : base.place.s,
  });
}

function up(id: string, tap: boolean) {
  const g = grabs.get(id);
  if (!g) return;
  grabs.delete(id);
  if (g.taken) { handler?.drop(id, g.at, !tap); return; }
  if (g.panel) rebase(g.panel);
  if (tap && g.tap && !g.moved) g.tap.click();
}

let focus: Element | null = null, candidate: Element | null = null, since = 0;
let hovered = new Set<Element>();

/** Webcam gaze is off by a centimetre or three, so take the nearest panel rather than an exact hit. */
export function gaze(at: Pt | null, now: number) {
  let el: Element | null = null, best = REACH;
  if (at) for (const p of document.querySelectorAll('[data-panel]')) {
    const r = p.getBoundingClientRect();
    if (!r.width) continue;
    const away = Math.hypot(Math.max(r.left - at.x, 0, at.x - r.right), Math.max(r.top - at.y, 0, at.y - r.bottom));
    const score = away - (p === focus ? STICKY : 0);
    if (score < best) { best = score; el = p; }
  }
  if (el !== candidate) { candidate = el; since = now; }
  if (candidate !== focus && now - since > DWELL) {
    focus?.removeAttribute('data-gaze');
    candidate?.setAttribute('data-gaze', '');
    focus = candidate;
  }
}

export function interact(frame: Pick<Frame, 'hands'>) {
  handler?.hands?.(frame.hands, performance.now());
  for (const id of [0, 1] as const) {
    const key = `hand${id}`, hand = frame.hands.find((h) => h.id === id);
    if (!hand) up(key, false);
    else if (!hand.pinched) up(key, true);
    else if (grabs.has(key)) move(key, hand.cursor);
    else down(key, hand.cursor);
  }
  const over = new Set<Element>();
  for (const h of frame.hands) {
    const t = document.elementFromPoint(h.cursor.x, h.cursor.y)?.closest('[data-tap]');
    if (t) over.add(t);
  }
  hovered.forEach((e) => over.has(e) || e.removeAttribute('data-hover'));
  over.forEach((e) => e.setAttribute('data-hover', ''));
  hovered = over;
  handler?.hover(frame.hands.map((h) => h.cursor));
}

export function resetLayout() {
  document.querySelectorAll<HTMLElement>('[data-panel]').forEach((el) => apply(el, { x: 0, y: 0, s: 1 }));
}

/** Touch screens, where a finger does what a mouse would. */
export const TOUCH = matchMedia('(pointer: coarse)').matches;

/**
 * Mouse and touch dragging. Buttons keep their normal click behaviour. Each finger is a grab of its own: `touch0` is
 * the first one down, `touch1` the next, so a second tap in the same place has the same name as the first.
 */
export function attachPointer() {
  const fingers = new Map<number, string>();
  const name = (e: PointerEvent) => (e.pointerType === 'touch' ? fingers.get(e.pointerId) : 'mouse');
  const start = (e: PointerEvent) => {
    if (e.button || (e.target as Element).closest('[data-tap], input')) return;
    if (e.pointerType === 'touch') {
      const used = new Set(fingers.values()), free = ['touch0', 'touch1'].find((n) => !used.has(n));
      if (!free) return;
      fingers.set(e.pointerId, free);
    }
    down(name(e)!, { x: e.clientX, y: e.clientY });
  };
  const drag = (e: PointerEvent) => { const id = name(e); if (id) move(id, { x: e.clientX, y: e.clientY }); };
  // The mouse and fingers never press buttons through here (the browser does that), so a normal release can count as a drop.
  const end = (e: PointerEvent) => { const id = name(e); fingers.delete(e.pointerId); if (!id) return; if (grabs.get(id)?.tap) grabs.delete(id); else up(id, true); };
  const cancel = (e: PointerEvent) => { const id = name(e); fingers.delete(e.pointerId); if (id) up(id, false); };
  const fit = () => document.querySelectorAll<HTMLElement>('[data-panel]').forEach((el) => apply(el, placeOf(el)));
  addEventListener('pointerdown', start); addEventListener('pointermove', drag);
  addEventListener('pointerup', end); addEventListener('pointercancel', cancel); addEventListener('resize', fit);
  return () => {
    removeEventListener('pointerdown', start); removeEventListener('pointermove', drag);
    removeEventListener('pointerup', end); removeEventListener('pointercancel', cancel); removeEventListener('resize', fit);
  };
}
