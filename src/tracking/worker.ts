/// <reference lib="webworker" />
import { FaceLandmarker, FilesetResolver, HandLandmarker, ImageSegmenter, type FaceLandmarkerResult } from '@mediapipe/tasks-vision';
import type { Link, Pt, RawEye, RawFace } from './types';

/** `driving` is a separate hand detection, for fists: see driving.worker.ts. */
export type Kind = 'hands' | 'driving' | 'face' | 'people';
export type ToWorker = { init: Kind } | { frame: ImageBitmap; t: number };
export type FromWorker =
  | { ready: true; mesh: Link[]; contour: Link[] }
  | { error: string }
  | { t: number; hands: Pt[][]; fingers?: number[][]; light: number }
  | { t: number; face: RawFace | null; light: number }
  | { t: number; people: Uint8Array<ArrayBuffer>; w: number; h: number; light: number };

const MODELS = 'https://storage.googleapis.com/mediapipe-models';
const post = (m: FromWorker, move: Transferable[] = []) => (self as DedicatedWorkerGlobalScope).postMessage(m, move);
const links = (c: { start: number; end: number }[]): Link[] => c.map(({ start, end }) => [start, end]);

type Delegate = 'GPU' | 'CPU';
async function firstOf<T>(order: Delegate[], make: (d: Delegate) => Promise<T>) {
  try { return await make(order[0]); } catch { return make(order[1]); }
}

/**
 * Hands run on the GPU, and the face and the people mask on the CPU. With both on the GPU they queue behind each other,
 * which measured slower than one GPU model plus one CPU model.
 */
async function load(kind: Kind) {
  // A full URL: the dev server rewrites relative ones and the import then fails.
  const files = await FilesetResolver.forVisionTasks(new URL(`${import.meta.env.BASE_URL}wasm`, location.origin).href, true);
  if (kind === 'hands') return firstOf(['GPU', 'CPU'], (delegate) => HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: `${MODELS}/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`, delegate },
    runningMode: 'VIDEO', numHands: 2,
  }));
  if (kind === 'people') return firstOf(['CPU', 'GPU'], (delegate) => ImageSegmenter.createFromOptions(files, {
    baseOptions: { modelAssetPath: `${MODELS}/image_segmenter/selfie_segmenter_landscape/float16/latest/selfie_segmenter_landscape.tflite`, delegate },
    runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false,
  }));
  return firstOf(['CPU', 'GPU'], (delegate) => FaceLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: `${MODELS}/face_landmarker/face_landmarker/float16/1/face_landmarker.task`, delegate },
    runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
  }));
}

function toFace(r: FaceLandmarkerResult): RawFace | null {
  const points = r.faceLandmarks[0], m = r.facialTransformationMatrixes?.[0]?.data;
  if (!points || !m) return null;
  const shapes = new Map(r.faceBlendshapes[0]?.categories.map((c) => [c.categoryName, c.score]));
  const s = (name: string) => shapes.get(name) ?? 0;
  // Landmark numbers: eye corners, iris centre, one point on the iris rim.
  const eye = (a: number, b: number, iris: number, rim: number, blink: string): RawEye => ({
    a: points[a], b: points[b], iris: points[iris], rim: points[rim], open: 1 - s(blink),
  });
  return {
    points, mesh: [], contour: [],   // the main thread fills these in; they never change
    eyes: [eye(33, 133, 468, 469, 'eyeBlinkRight'), eye(362, 263, 473, 474, 'eyeBlinkLeft')],
    // Column-major matrix. Column 2 is the direction the face points; x flips for the mirrored screen.
    yaw: Math.atan2(-m[8], m[10]),
    pitch: Math.atan2(m[9], Math.hypot(m[8], m[10])),
    roll: Math.atan2(m[1], m[5]),
    lookUp: (s('eyeLookUpLeft') + s('eyeLookUpRight') - s('eyeLookDownLeft') - s('eyeLookDownRight')) / 2,
    smile: (s('mouthSmileLeft') + s('mouthSmileRight')) / 2,
    jaw: s('jawOpen'),
  };
}

/** The mask, packed into bytes. The model gives one layer for people, or a background layer first. */
function toMask(segmenter: ImageSegmenter, frame: ImageBitmap | OffscreenCanvas, now: number) {
  const result = segmenter.segmentForVideo(frame, now), masks = result.confidenceMasks ?? [], mask = masks[masks.length - 1];
  try {
    if (!mask) return null;
    const from = mask.getAsFloat32Array(), data = new Uint8Array(from.length); for (let i = 0; i < from.length; i++) data[i] = from[i] * 255;
    return { data, w: mask.width, h: mask.height };
  } finally { result.close(); }
}

const probe = new OffscreenCanvas(32, 18).getContext('2d', { willReadFrequently: true })!;
function brightness(frame: ImageBitmap) {
  probe.drawImage(frame, 0, 0, 32, 18);
  const d = probe.getImageData(0, 0, 32, 18).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11;
  return sum / (d.length / 4);
}

let model: HandLandmarker | FaceLandmarker | ImageSegmenter;
let light = 128, lightAt = -Infinity;

self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  try {
    if ('init' in data) {
      model = await load(data.init);
      // Compile shaders now, not on the first real frame.
      const blank = new OffscreenCanvas(640, 360);
      blank.getContext('2d')!.fillRect(0, 0, 640, 360);
      if (model instanceof ImageSegmenter) toMask(model, blank, performance.now()); else model.detectForVideo(blank, performance.now());
      post({
        ready: true, mesh: links(FaceLandmarker.FACE_LANDMARKS_TESSELATION), contour: links(FaceLandmarker.FACE_LANDMARKS_CONTOURS),
      });
      return;
    }
    const { frame, t } = data, now = performance.now();
    try {
      if (now - lightAt > 1000) { light = brightness(frame); lightAt = now; }
      if (model instanceof HandLandmarker) post({ t, hands: model.detectForVideo(frame, now).landmarks, light });
      else if (model instanceof ImageSegmenter) { const m = toMask(model, frame, now); if (m) post({ t, people: m.data, w: m.w, h: m.h, light }, [m.data.buffer]); else post({ error: 'No mask' }); }
      else post({ t, face: toFace(model.detectForVideo(frame, now)), light });
    } finally { frame.close(); }
  } catch (e) {
    post({ error: String((e as Error)?.message ?? e) });
  }
};
