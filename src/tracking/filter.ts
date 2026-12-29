import type { Pt } from './types';

const alpha = (cutoff: number, dt: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));

/** One Euro filter: steady when still, responsive when moving. */
export class OneEuro {
  private v: number | null = null;
  private dv = 0;
  constructor(private minCutoff: number, private beta: number) {}
  next(x: number, dt: number) {
    if (this.v === null || dt <= 0) return (this.v ??= x);
    this.dv += alpha(1, dt) * ((x - this.v) / dt - this.dv);
    this.v += alpha(this.minCutoff + this.beta * Math.abs(this.dv), dt) * (x - this.v);
    return this.v;
  }
}

export class PointFilter {
  private fx: OneEuro;
  private fy: OneEuro;
  constructor(minCutoff: number, beta: number) {
    this.fx = new OneEuro(minCutoff, beta);
    this.fy = new OneEuro(minCutoff, beta);
  }
  next(p: Pt, dt: number): Pt {
    return { x: this.fx.next(p.x, dt), y: this.fy.next(p.y, dt) };
  }
}
