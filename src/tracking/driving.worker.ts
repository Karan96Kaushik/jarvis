/// <reference lib="webworker" />
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { middle, settle, Side, sizeOf, type Found, type Grey } from './fists';
import type { FromWorker, ToWorker } from './worker';

/**
 * Hand detection for Wrecklight only. The general one in worker.ts shrinks the whole camera picture to 192 pixels before it looks for hands,
 * which leaves too little of a fist to recognise. Here each hand has its own model and its own square part of the picture, so fists look about
 * twice as large, and larger still when searching where one was last seen. It also accepts less certain hands, and follows a lost one by its looks.
 */
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const SURE = .3;     // how certain the model must be, 0 to 1. The usual .5 misses most fists that are small, blurred or in dim light
const PX = 384, SMALL = 256;   // size of the picture each model gets, and width of the grey one used to follow a hand

const post = (m: FromWorker) => (self as DedicatedWorkerGlobalScope).postMessage(m);
const sides = [new Side(0), new Side(1)], views = sides.map(() => new OffscreenCanvas(PX, PX)), pens = views.map((v) => v.getContext('2d')!);
const small = new OffscreenCanvas(SMALL, 144).getContext('2d', { willReadFrequently: true })!;
let models: HandLandmarker[] = [], light = 128;

async function load() {
  // A full URL: the dev server rewrites relative ones and the import then fails.
  const files = await FilesetResolver.forVisionTasks(new URL(`${import.meta.env.BASE_URL}wasm`, location.origin).href, true), answer = await fetch(MODEL);
  if (!answer.ok) throw new Error(`The hand model did not load (${answer.status})`);
  const bytes = new Uint8Array(await answer.arrayBuffer());
  // MediaPipe clears its loader once a model has started, and importing it again does not bring it back, so set it before each one.
  const loader: unknown = (await import(/* @vite-ignore */ files.wasmLoaderPath)).default;
  const make = (delegate: 'GPU' | 'CPU') => { Object.assign(self, { ModuleFactory: loader }); return HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetBuffer: bytes.slice(), delegate }, runningMode: 'VIDEO', numHands: 1, minHandDetectionConfidence: SURE, minHandPresenceConfidence: SURE, minTrackingConfidence: SURE }); };
  for (let i = 0; i < 2; i++) models.push(await make('GPU').catch(() => make('CPU')));
  // Compile shaders now, not on the first real frame.
  pens.forEach((g, i) => { g.fillRect(0, 0, PX, PX); models[i].detectForVideo(views[i], performance.now()); });
}

/** A small grey copy of the picture, and how bright it is. */
function grey(frame: ImageBitmap): Grey {
  const h = Math.round(SMALL * frame.height / frame.width); if (small.canvas.height !== h) small.canvas.height = h;
  small.drawImage(frame, 0, 0, SMALL, h); const d = small.getImageData(0, 0, SMALL, h).data, data = new Uint8Array(SMALL * h); let sum = 0;
  for (let i = 0; i < data.length; i++) sum += data[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11;
  light = sum / data.length; return { w: SMALL, h, data };
}

type P3 = { x: number; y: number; z: number };
const far = (a: P3, b: P3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** How straight each finger is, from index to little: about .3 in a fist and .95 held out. Measured in depth too, so a fist pointed at the camera still counts as one. */
const straight = (w: P3[]) => [5, 9, 13, 17].map((k) => far(w[k], w[k + 3]) / Math.max(far(w[k], w[k + 1]) + far(w[k + 1], w[k + 2]) + far(w[k + 2], w[k + 3]), 1e-6));

function see(i: 0 | 1, frame: ImageBitmap, t: number, now: number): Found | null {
  const side = sides[i], other = sides[1 - i], g = pens[i], { x, y, s } = side.look(t, frame.width, frame.height), k = PX / s;
  g.drawImage(frame, x, y, s, s, 0, 0, PX, PX);
  // While looking for this hand, cover the other one, or the model would find that again.
  if (!side.real && other.now) { const c = middle(other.now.pts), r = sizeOf(other.now.pts) * 1.05; g.fillStyle = '#777'; g.fillRect((c.x - r - x) * k, (c.y - r - y) * k, r * 2 * k, r * 2 * k); }
  const r = models[i].detectForVideo(views[i], now), pts = r.landmarks[0]; if (!pts) return null;
  const found = pts.map((p) => ({ x: x + p.x * s, y: y + p.y * s })), size = sizeOf(found), tall = Math.min(frame.width, frame.height);
  return size < tall * .03 || size > tall * .8 ? null : { pts: found, fingers: straight(r.worldLandmarks[0]) };
}

self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  try {
    if ('init' in data) { await load(); post({ ready: true, mesh: [], contour: [] }); return; }
    const { frame, t } = data;
    try {
      const g = grey(frame), now = performance.now();
      for (const i of [0, 1] as const) { sides[i].width = frame.width; const found = see(i, frame, t, now); if (found) sides[i].saw(found, t, g); else sides[i].missedIt(t, g); }
      settle(sides);
      const list = sides.flatMap((s) => (s.now ? [s.now] : []));
      post({ t, hands: list.map((f) => f.pts.map((p) => ({ x: p.x / frame.width, y: p.y / frame.height }))), fingers: list.map((f) => f.fingers), light });
    } finally { frame.close(); }
  } catch (e) { post({ error: String((e as Error)?.message ?? e) }); }
};
