import type { Link, RawFrame, Source } from './types';
import { people } from './people';
import type { FromWorker, Kind, ToWorker } from './worker';

/**
 * Picture width sent to each model. Hands lose nothing at 640. The iris model needs a face about 256 px wide,
 * so the face gets a larger picture. So does driving, which looks at parts of the picture up close.
 */
const WIDTH: Record<Kind, number> = { hands: 640, driving: 960, face: 960, people: 256 };
/** Shortest gap between face passes, ms. Leaves processor time for the hands. */
const FACE_GAP = 60, PEOPLE_GAP = 45;

type Tracker = { worker: Worker; busy: boolean; last: number };

/** `kinds` picks the models to run. Leave out the face when a game does not need it: the hands get faster. */
export async function cameraSource(video: HTMLVideoElement, kinds: Kind[], say: (s: string) => void): Promise<Source> {
  if (!navigator.mediaDevices?.getUserMedia)
    throw new Error('This browser is not offering a camera. Open the app on localhost or over https.');

  say('Waiting for camera permission');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, facingMode: 'user' },
  });

  const trackers: Partial<Record<Kind, Tracker>> = {};
  let pending: RawFrame = {}, hasPending = false, light: number | null = null, failure: Error | null = null, stopped = false;
  let mesh: Link[] = [], contour: Link[] = [];

  const stop = () => {
    stopped = true;
    stream.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
    Object.values(trackers).forEach((t) => t.worker.terminate());
    people.mask = null;
  };

  /** The game goes on without the people mask if it fails. */
  const drop = () => { trackers.people?.worker.terminate(); delete trackers.people; people.mask = null; };
  const open = (kind: Kind) => new Promise<void>((resolve, reject) => {
    const worker = kind === 'driving' ? new Worker(new URL('./driving.worker.ts', import.meta.url), { type: 'module' }) : new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    const tracker: Tracker = (trackers[kind] = { worker, busy: true, last: -Infinity });
    worker.onerror = (e) => reject(new Error(e.message || `The ${kind} tracker could not start`));
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      tracker.busy = false;
      if ('ready' in data) { mesh = data.mesh; contour = data.contour; resolve(); return; }
      if ('error' in data) { if (kind === 'people') { reject(new Error(data.error)); drop(); return; } failure = new Error(data.error); reject(failure); return; }
      if ('people' in data) { people.mask = { w: data.w, h: data.h, data: data.people, n: (people.mask?.n ?? 0) + 1 }; return; }
      light = data.light;
      if ('hands' in data) pending.hands = { t: data.t, list: data.hands, fingers: data.fingers };
      else pending.face = { t: data.t, data: data.face && { ...data.face, mesh, contour } };
      hasPending = true;
    };
    worker.postMessage({ init: kind } satisfies ToWorker);
  });

  try {
    say('Loading tracking models. The first start can take 20 seconds');
    if (kinds.includes('people')) open('people').catch((e) => { console.warn('No people mask:', e); drop(); });   // not waited for
    await Promise.all(kinds.filter((k) => k !== 'people').map((k) => k !== 'driving' ? open(k)
      // The general hand detection stands in if this one cannot start.
      : open(k).catch((e) => { console.warn('No driving detection:', e); trackers.driving?.worker.terminate(); delete trackers.driving; failure = null; return open('hands'); })));
    video.srcObject = stream;
    await video.play();
    // Unplugged, or taken away by the browser or the system.
    stream.getVideoTracks()[0]?.addEventListener('ended', () => { failure = Object.assign(new Error('The camera stopped'), { name: 'CameraLost' }); });
  } catch (e) {
    stop();
    throw e;
  }

  const send = async (kind: Kind, tracker: Tracker, t: number) => {
    tracker.busy = true;
    tracker.last = t;
    const w = Math.min(WIDTH[kind], video.videoWidth), h = Math.round(w * video.videoHeight / video.videoWidth);
    try {
      const frame = await createImageBitmap(video, { resizeWidth: w, resizeHeight: h });
      if (stopped) frame.close();
      else tracker.worker.postMessage({ frame, t } satisfies ToWorker, [frame]);
    } catch { tracker.busy = false; }   // the video was between frames; the next one will do
  };

  // Ask the browser for real camera frames. Firefox moves currentTime on every screen refresh, so that is only a fallback.
  let lastTime = -1, frames = 0, fresh = false;
  const exact = typeof video.requestVideoFrameCallback === 'function';
  const onFrame = () => { fresh = true; if (!stopped) video.requestVideoFrameCallback(onFrame); };
  if (exact) video.requestVideoFrameCallback(onFrame);
  return {
    kind: 'camera',
    size: () => ({ w: video.videoWidth || 1280, h: video.videoHeight || 720 }),
    stats: () => ({ frames, light }),
    stop,
    poll(now) {
      if (failure) { const f = failure; failure = null; throw f; }
      if (!exact && video.currentTime !== lastTime) { lastTime = video.currentTime; fresh = true; }
      if (fresh && video.readyState >= 2) {
        fresh = false;
        frames++;
        const { hands, driving, face, people: crowd } = trackers;
        if (hands && !hands.busy) void send('hands', hands, now);
        if (driving && !driving.busy) void send('driving', driving, now);
        if (face && !face.busy && now - face.last >= FACE_GAP) void send('face', face, now);
        if (crowd && !crowd.busy && people.wanted && now - crowd.last >= PEOPLE_GAP) void send('people', crowd, now);
      }
      if (!hasPending) return null;
      const out = pending;
      pending = {}; hasPending = false;
      return out;
    },
  };
}
