import type { Features, Pt } from './types';

/**
 * Gaze = bias + weights . features, one set for x and one for y, in fractions of the screen.
 * Calibration adjusts a sensible starting guess and does not learn from nothing, so anything the person
 * did not vary while calibrating (often head angle) keeps its starting weight.
 */
export type Model = { x: number[]; y: number[]; bias: Pt };

// Order must match features() in process.ts.
const START: Model = {
  x: [1.32, 1.92, 0, 0],      // head yaw, iris across, head position, roll
  y: [-1.87, -.6, .8, 0, 0],  // head pitch, look-up score, iris down, lid opening, head position
  bias: { x: .5, y: .5 },
};
// Typical size of each feature, so the penalty treats them alike.
const SCALE = { x: [.2, .1, .15, .15], y: [.15, .3, .08, .25, .15] };
const PENALTY = .02;
const KEY = 'jarvis.gaze.v1';

export const dot = (w: number[], f: number[]) => w.reduce((s, v, i) => s + v * f[i], 0);

/** Solves A w = b by Gaussian elimination. */
function solve(A: number[][], b: number[]) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    [M[i], M[p]] = [M[p], M[i]];
    for (let r = 0; r < n; r++) if (r !== i) {
      const k = M[r][i] / M[i][i];
      for (let c = i; c <= n; c++) M[r][c] -= k * M[i][c];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

function fitAxis(rows: number[][], targets: number[], start: number[], scale: number[]) {
  const n = start.length;
  const mean = start.map((_, j) => rows.reduce((s, r) => s + r[j], 0) / rows.length);
  const left = rows.map((r, i) => targets[i] - dot(start, r));
  const leftMean = left.reduce((a, b) => a + b, 0) / left.length;
  const X = rows.map((r) => r.map((v, j) => (v - mean[j]) / scale[j]));
  const A = Array.from({ length: n }, (_, a) => Array.from({ length: n }, (_, b) =>
    X.reduce((s, r) => s + r[a] * r[b], 0) / rows.length + (a === b ? PENALTY : 0)));
  const d = solve(A, start.map((_, a) => X.reduce((s, r, i) => s + r[a] * (left[i] - leftMean), 0) / rows.length));
  const w = start.map((v, j) => v + d[j] / scale[j]);
  return { w, bias: targets.reduce((a, b) => a + b, 0) / targets.length - dot(w, mean) };
}

export type Sample = { at: Pt; f: Features };

export function fit(samples: Sample[]): Model {
  const x = fitAxis(samples.map((s) => s.f.x), samples.map((s) => s.at.x), START.x, SCALE.x);
  const y = fitAxis(samples.map((s) => s.f.y), samples.map((s) => s.at.y), START.y, SCALE.y);
  return { x: x.w, y: y.w, bias: { x: x.bias, y: y.bias } };
}

export const predict = (m: Model, f: Features): Pt => ({ x: m.bias.x + dot(m.x, f.x), y: m.bias.y + dot(m.y, f.y) });

/** Honest error: predict each point with a fit that never saw it. Returned in pixels. */
export function crossError(samples: Sample[], w: number, h: number) {
  const errors = samples.map((s, i) => {
    const p = predict(fit(samples.filter((_, j) => j !== i)), s.f);
    return Math.hypot((p.x - s.at.x) * w, (p.y - s.at.y) * h);
  });
  return errors.reduce((a, b) => a + b, 0) / errors.length;
}

export function loadModel(): Model {
  try {
    const m = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Model | null;
    if (m && m.x.length === START.x.length && m.y.length === START.y.length) return m;
  } catch { /* fall through to the starting guess */ }
  return structuredClone(START);
}
export function saveModel(m: Model) {
  try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* private window: lasts until the page closes */ }
}

const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];
export const medianFeatures = (list: Features[]): Features => ({
  x: list[0].x.map((_, i) => median(list.map((f) => f.x[i]))),
  y: list[0].y.map((_, i) => median(list.map((f) => f.y[i]))),
});
