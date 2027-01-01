export type Pt = { x: number; y: number };
export type Link = [number, number];

/** Raw data uses camera space: 0..1, not mirrored. Every source produces this shape. */
export type RawEye = { a: Pt; b: Pt; iris: Pt; rim: Pt; open: number };
export type RawFace = {
  points: Pt[]; mesh: Link[]; contour: Link[];
  eyes: RawEye[];
  /** Radians, as seen on the mirrored screen: +yaw = right, +pitch = up, +roll = clockwise. */
  yaw: number; pitch: number; roll: number;
  /** -1 (down) .. 1 (up) */
  lookUp: number;
  smile: number; jaw: number;
};
/** Hands and face arrive separately. `t` is when the picture was taken, so later stages can make up for the delay. */
export type RawFrame = {
  hands?: { t: number; list: Pt[][]; fingers?: number[][] };
  face?: { t: number; data: RawFace | null };
};

export interface Source {
  kind: 'camera' | 'demo';
  /** Pixel size of the source picture, used to match the video's object-fit: cover. */
  size(): { w: number; h: number };
  /** A new frame, or null when nothing has changed since the last call. */
  poll(now: number): RawFrame | null;
  /** Camera frames seen so far, and picture brightness 0..255 (null when unknown). */
  stats(): { frames: number; light: number | null };
  stop(): void;
}

/** What the gaze estimate is built from. */
export type Features = { x: number[]; y: number[] };

/** Processed data uses screen pixels, mirrored and smoothed. */
/** `fingers` is how straight each finger is, from index to little (about .3 curled, .95 straight). Only the driving detection measures it. */
export type Hand = { id: 0 | 1; pts: Pt[]; cursor: Pt; closeness: number; pinched: boolean; size: number; fingers?: number[] };
export type Eye = { c: Pt; iris: Pt; r: number; width: number; open: number };
export type Face = {
  pts: Pt[]; mesh: Link[]; contour: Link[]; eyes: Eye[]; gaze: Pt; features: Features;
  yaw: number; pitch: number; roll: number; smile: number; jaw: number;
  box: { x: number; y: number; w: number; h: number };
};
export type Frame = { hands: Hand[]; face: Face | null; centring: boolean };

export const HAND_LINKS: Link[] = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11],
  [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
