import { crossError, fit, medianFeatures, saveModel, type Model, type Sample } from './tracking/gaze';
import type { Face, Features, Pt } from './tracking/types';

// The middle comes first and last, so that drift during the run shows up in the error.
const DOTS: Pt[] = [[.5, .5], [.06, .08], [.5, .08], [.94, .08], [.94, .5], [.94, .92], [.5, .92], [.06, .92], [.06, .5], [.5, .5]]
  .map(([x, y]) => ({ x, y }));
const SETTLE = 750;   // ms for the eyes to reach a new dot
const WANT = 9;       // good results needed per dot
const TOO_FAR = .17;  // average error, as a share of screen width, that makes a calibration useless
const GIVE_UP = 7000; // ms without enough good results on one dot

export type Outcome = { model: Model; error: number } | { failed: string };

/** Shows one dot at a time, records what the face looks like for each, then fits a personal gaze model. */
export class Calibration {
  private i = 0;
  private since: number;
  private got: Features[] = [];
  private samples: Sample[] = [];
  constructor(now: number, private show: (dot: Pt & { n: number }) => void) {
    this.since = now;
    show({ ...DOTS[0], n: 1 });
  }
  get total() { return DOTS.length; }

  /** Call often; pass a face only when it is a new result. */
  step(face: Face | null, now: number): Outcome | null {
    const waited = now - this.since;
    if (waited > GIVE_UP) return { failed: 'I lost sight of your eyes. Face the camera, add some light and try again.' };
    if (face && waited > SETTLE && face.eyes.every((e) => e.open > .45)) this.got.push(face.features);
    if (this.got.length < WANT) return null;

    this.samples.push({ at: DOTS[this.i], f: medianFeatures(this.got) });
    this.got = []; this.since = now;
    if (++this.i < DOTS.length) { this.show({ ...DOTS[this.i], n: this.i + 1 }); return null; }
    const model = fit(this.samples);
    const error = crossError(this.samples, innerWidth, innerHeight);
    if (error > innerWidth * TOO_FAR) return { failed: 'That calibration was not steady enough to use. Try again with more light on your face.' };
    saveModel(model);
    return { model, error };
  }
}
