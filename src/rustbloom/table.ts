import type { Handler } from '../interaction';
import { clamp, dist, mid, type Pt } from '../tracking/types';
import { combine, ELEMENTS, score, STARTERS, TOTAL } from './rules';

/** Values worth tuning. */
const CFG = {
  reach: 74,          // px from a tile's middle that still picks it up; hands are less exact than a mouse
  merge: 78,          // px between middles for a dropped tile to combine
  still: 24,          // px a grab may wander and still count as not moved
  tapHold: 450,       // ms, the longest first pinch in a double pinch
  tapGap: 600,        // ms allowed between letting go and pinching again
  tapDrift: 90,       // px the hand may drift between the two pinches
  pull: 26,           // px sideways that takes a tile off the shelf (up and down scrolls)
  beside: 104,        // px between an element and its copy
  most: 60,           // tiles on the table at once
};
const KEY = 'alchemy.found.v1';   // the key this list was first saved under, so earlier progress comes back

export type Piece = { uid: number; id: string; x: number; y: number; fresh: boolean };
export type News = { key: number; ids: string[]; found: boolean; note?: string };
export type View = { pieces: Piece[]; found: Set<string>; news: News | null };

type Hold =
  | { kind: 'piece'; piece: Piece; offset: Pt; from: Pt; since: number; moved: boolean; copyOf?: Piece }
  | { kind: 'shelf'; id: string | null; from: Pt; top: number; mode: 'wait' | 'scroll' };

function load(): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (Array.isArray(saved)) return new Set([...STARTERS, ...saved.filter((id) => typeof id === 'string' && Object.hasOwn(ELEMENTS, id))]);
  } catch { /* start again from the four */ }
  return new Set(STARTERS);
}

/** For the menu. */
export const progress = () => ({ count: score(load()), total: TOTAL });

/**
 * The game table. Pieces are plain objects whose elements are moved directly, so dragging never re-renders React;
 * React hears only when pieces come, go or are discovered.
 */
export class Table implements Handler {
  private view: View = { pieces: [], found: load(), news: null };
  private subs = new Set<() => void>();
  private els = new Map<number, HTMLElement>();
  private holds = new Map<string, Hold>();
  private lastTap = new Map<string, { piece: Piece; at: Pt; t: number }>();
  private near = new Set<HTMLElement>();
  private over = new Set<HTMLElement>();
  private next = 1;

  /** Stable references for useSyncExternalStore. */
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  get = () => this.view;
  private set(patch: Partial<View>) { this.view = { ...this.view, ...patch }; this.subs.forEach((f) => f()); }

  attach(piece: Piece, el: HTMLElement | null) {
    if (el) { this.els.set(piece.uid, el); this.move(piece, piece); } else this.els.delete(piece.uid);
  }

  /** On an upright phone the shelf lies along the bottom, so it scrolls sideways and elements come out upwards. */
  private flat = false;
  /** Table area: everything clear of the shelf and below the top strip. */
  private area() {
    const shelf = document.querySelector('.shelf')?.getBoundingClientRect(), strip = document.querySelector('.rustbloom-top')?.getBoundingClientRect();
    this.flat = !!shelf && shelf.width > shelf.height;
    return {
      left: 50, right: (shelf?.width && !this.flat ? shelf.left : innerWidth) - 50,
      top: Math.max(106, (strip?.bottom ?? 0) + 58), bottom: (shelf && this.flat ? shelf.top : innerHeight) - 56,
    };
  }
  private last = { left: 0, right: 0, top: 0, bottom: 0 };
  private inShelf(p: Pt) {
    const r = document.querySelector('.shelf')?.getBoundingClientRect();
    return !!r && p.x >= r.left && p.y >= r.top && p.y <= r.bottom;
  }
  private move(piece: Piece, to: Pt) {
    piece.x = to.x; piece.y = to.y;
    const el = this.els.get(piece.uid);
    if (el) el.style.translate = `${to.x}px ${to.y}px`;
  }
  private keepIn(piece: Piece) {
    const a = this.area();
    this.move(piece, { x: clamp(piece.x, a.left, Math.max(a.left, a.right)), y: clamp(piece.y, a.top, Math.max(a.top, a.bottom)) });
  }
  /** After the window changes, everything keeps its place relative to the table instead of piling up at an edge. */
  refit = () => {
    const was = this.last, a = (this.last = this.area()), w = was.right - was.left, h = was.bottom - was.top;
    for (const p of this.view.pieces) {
      if (w > 0 && h > 0) { p.x = a.left + (p.x - was.left) / w * (a.right - a.left); p.y = a.top + (p.y - was.top) / h * (a.bottom - a.top); }
      this.keepIn(p);
    }
  };

  private make(id: string, at: Pt, fresh = true): Piece { return { uid: this.next++, id, x: at.x, y: at.y, fresh }; }
  private full() {
    if (this.view.pieces.length < CFG.most) return false;
    this.note('The table is full. Drop some elements on the shelf to clear space.');
    return true;
  }
  private note(note: string) { this.set({ news: { key: this.next++, ids: [], found: false, note } }); }
  say(note: string) { this.note(note); }

  /** Lay out the four starters. */
  deal() {
    const a = (this.last = this.area()), c = { x: (a.left + a.right) / 2, y: (a.top + a.bottom) / 2 };
    const wide = a.right - a.left >= 390;   // one row if it fits, or two by two
    this.holds.clear();
    this.set({ pieces: STARTERS.map((id, i) => this.make(id, wide ? { x: c.x + (i - 1.5) * 128, y: c.y } : { x: c.x + (i % 2 - .5) * 136, y: c.y + (Math.floor(i / 2) - .5) * 136 })) });
  }
  clear() { this.holds.clear(); this.set({ pieces: [] }); }
  forget() {
    try { localStorage.removeItem(KEY); } catch { /* nothing saved */ }
    this.set({ found: new Set(STARTERS), news: null });
    this.deal();
  }

  /** Put an element on the table where there is space. */
  place(id: string) {
    if (this.full()) return;
    const a = this.area(), c = { x: (a.left + a.right) / 2, y: (a.top + a.bottom) / 2 };
    let best = c, room = -1;
    for (let i = 0; i < 40; i++) {
      const angle = i * 2.4, r = 34 * Math.sqrt(i);
      const p = { x: clamp(c.x + Math.cos(angle) * r * 1.5, a.left, a.right), y: clamp(c.y + Math.sin(angle) * r, a.top, a.bottom) };
      const space = Math.min(...this.view.pieces.map((q) => dist(p, q)), 110);
      if (space > room) { best = p; room = space; }
    }
    this.set({ pieces: [...this.view.pieces, this.make(id, best)] });
  }

  private heldPieces() { return new Set([...this.holds.values()].flatMap((h) => (h.kind === 'piece' ? [h.piece] : []))); }
  private nearest(at: Pt, reach: number, skip?: Piece) {
    let best: Piece | null = null, d = reach;
    // Later pieces are drawn on top, so they win ties.
    for (const p of this.view.pieces) if (p !== skip && dist(p, at) <= d) { best = p; d = dist(p, at); }
    return best;
  }

  grab(id: string, at: Pt, el: Element | null): boolean {
    if (el?.closest('.help, .notice')) return false;
    const shelf = el?.closest('.shelf');
    if (shelf) {
      const list = shelf.querySelector('.tiles');
      this.holds.set(id, {
        kind: 'shelf', id: el!.closest<HTMLElement>('[data-element]')?.dataset.element ?? null, from: at, top: (this.flat ? list?.scrollLeft : list?.scrollTop) ?? 0, mode: 'wait',
      });
      return true;
    }
    const now = performance.now(), tap = this.lastTap.get(id);
    this.lastTap.delete(id);
    let piece = this.nearest(at, CFG.reach);
    let copyOf: Piece | undefined;
    // Second pinch of a double pinch: the hand now holds a copy, and the first one stays where it is.
    if (tap && now - tap.t < CFG.tapGap && dist(tap.at, at) < CFG.tapDrift && this.view.pieces.includes(tap.piece) && !this.full()) {
      copyOf = tap.piece;
      piece = this.make(copyOf.id, copyOf);
      this.set({ pieces: [...this.view.pieces, piece] });
    }
    if (!piece || this.heldPieces().has(piece)) return !!el?.closest('.rustbloom-table');
    this.hold(id, piece, at, copyOf);
    return true;
  }

  private hold(id: string, piece: Piece, at: Pt, copyOf?: Piece) {
    this.holds.set(id, { kind: 'piece', piece, offset: { x: piece.x - at.x, y: piece.y - at.y }, from: at, since: performance.now(), moved: false, copyOf });
    this.els.get(piece.uid)?.setAttribute('data-held', '');
  }

  drag(id: string, at: Pt) {
    const h = this.holds.get(id);
    if (!h) return;
    if (h.kind === 'shelf') {
      // `dx` is the way out of the shelf, `dy` is along it.
      const { flat } = this, dx = flat ? h.from.y - at.y : h.from.x - at.x, dy = flat ? at.x - h.from.x : at.y - h.from.y;
      if (h.id && dx > CFG.pull && (dx > Math.abs(dy) || !this.inShelf(at))) {
        if (this.full()) { this.holds.delete(id); return; }
        const piece = this.make(h.id, at);
        this.set({ pieces: [...this.view.pieces, piece] });
        this.hold(id, piece, at);
        const now = this.holds.get(id);
        if (now?.kind === 'piece') now.moved = true;
        return;
      }
      if (h.mode === 'wait' && Math.abs(dy) > 18) h.mode = 'scroll';
      const list = document.querySelector('.shelf .tiles');
      if (h.mode === 'scroll' && list) { if (flat) list.scrollLeft = h.top - dy; else list.scrollTop = h.top - dy; }
      return;
    }
    if (!h.moved && dist(h.from, at) > CFG.still) h.moved = true;
    // Hold still until it is clearly a drag, so a double pinch does not smear the tile about.
    if (h.moved) {
      h.offset = { x: h.offset.x * .85, y: h.offset.y * .85 };   // ease the tile under the fingers
      this.move(h.piece, { x: at.x + h.offset.x, y: at.y + h.offset.y });
    }
    this.markNear();
  }

  private markNear() {
    const next = new Set<HTMLElement>();
    for (const h of this.holds.values()) if (h.kind === 'piece' && h.moved) {
      const other = this.nearest(h.piece, CFG.merge, h.piece), el = other && this.els.get(other.uid);
      if (el) next.add(el);
    }
    this.near.forEach((e) => next.has(e) || e.removeAttribute('data-near'));
    next.forEach((e) => e.setAttribute('data-near', ''));
    this.near = next;
  }

  drop(id: string, at: Pt, lost: boolean) {
    const h = this.holds.get(id);
    this.holds.delete(id);
    if (!h) return;
    if (h.kind === 'shelf') {
      if (!lost && h.mode === 'wait' && h.id) this.place(h.id);
      return;
    }
    const { piece } = h, now = performance.now();
    this.els.get(piece.uid)?.removeAttribute('data-held');
    if (!this.view.pieces.includes(piece)) { this.markNear(); return; }   // already used up by the other hand

    if (!h.moved) {
      if (h.copyOf) this.setBeside(piece, h.copyOf);
      else if (!lost && now - h.since < CFG.tapHold) this.lastTap.set(id, { piece, at, t: now });
    } else if (this.inShelf(piece) && !lost) {
      this.set({ pieces: this.view.pieces.filter((p) => p !== piece) });
    } else {
      const other = lost ? null : this.nearest(piece, CFG.merge, piece);
      if (other) this.merge(piece, other); else this.keepIn(piece);
    }
    this.markNear();
  }

  /** Slide a copy out to whichever side has most space. */
  private setBeside(copy: Piece, original: Piece) {
    const a = this.area(), others = this.view.pieces.filter((p) => p !== copy);
    const spots = Array.from({ length: 8 }, (_, i) => ({
      x: original.x + Math.cos(i * Math.PI / 4) * CFG.beside, y: original.y + Math.sin(i * Math.PI / 4) * CFG.beside,
    })).filter((p) => p.x >= a.left && p.x <= a.right && p.y >= a.top && p.y <= a.bottom);
    const space = (p: Pt) => Math.min(...others.map((q) => dist(p, q)));
    // Prefer the first spot (to the right) unless another is clearly emptier.
    this.move(copy, spots.reduce((best, p) => (space(p) > space(best) + 12 ? p : best), spots[0] ?? copy));
  }

  private merge(a: Piece, b: Piece) {
    const made = combine(a.id, b.id);
    if (!made.length) {
      const gap = dist(a, b) || 1, push = CFG.merge + 22;
      const ux = gap > 1 ? (a.x - b.x) / gap : 1, uy = gap > 1 ? (a.y - b.y) / gap : 0;
      this.move(a, { x: b.x + ux * push, y: b.y + uy * push });
      this.keepIn(a);
      for (const p of [a, b]) this.els.get(p.uid)?.animate(
        [{ rotate: '0deg' }, { rotate: '-7deg' }, { rotate: '6deg' }, { rotate: '-3deg' }, { rotate: '0deg' }], { duration: 280 });
      return;
    }
    const c = mid(a, b), fresh = made.filter((id) => !this.view.found.has(id));
    const born = made.map((id, i) => this.make(id, { x: c.x + (i - (made.length - 1) / 2) * CFG.beside, y: c.y }));
    const found = fresh.length ? new Set([...this.view.found, ...fresh]) : this.view.found;
    this.set({
      pieces: [...this.view.pieces.filter((p) => p !== a && p !== b), ...born], found,
      news: { key: this.next++, ids: fresh.length ? fresh : made, found: fresh.length > 0 },
    });
    born.forEach((p) => this.keepIn(p));
    if (fresh.length) try { localStorage.setItem(KEY, JSON.stringify([...found])); } catch { /* private window: lasts until the page closes */ }
  }

  hover(points: Pt[]) {
    const next = new Set<HTMLElement>();
    for (const p of points) {
      const target = document.elementFromPoint(p.x, p.y)?.closest<HTMLElement>('[data-element]');
      const piece = !target && !this.inShelf(p) && this.nearest(p, CFG.reach);
      const el = target ?? (piece ? this.els.get(piece.uid) : undefined);
      if (el) next.add(el);
    }
    this.over.forEach((e) => next.has(e) || e.removeAttribute('data-hover'));
    next.forEach((e) => e.setAttribute('data-hover', ''));
    this.over = next;
  }
}
