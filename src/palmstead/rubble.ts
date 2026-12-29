import * as THREE from 'three';
import { GROUND, N } from './city';
import { F, type Batch, type Kind, type Part } from './shapes';

/** Values worth tuning. Distances are in plots, times in seconds. */
const CFG = {
  gravity: 15,
  most: 3200,        // pieces in the air or on the ground at once
  shardsUpTo: 2300,  // above this many, pieces no longer split when they land
  rest: 5,           // how long rubble lies around before it shrinks away
};
type V = THREE.Vector3;
type Bit = {
  kind: Kind; colour: string; seed: number; p: V; v: V; q: THREE.Quaternion; w: V; s: V;
  whole: boolean; rest: boolean; wet: boolean; life: number; cell: number; pile: number; on: number;
};
type Fall = { cell: number; parts: Part[]; foot: V; axis: V; dx: number; dz: number; angle: number; spin: number; height: number; hit: Set<number>; depth: number };
type Flight = { part: Part; from: V; q: THREE.Quaternion; wait: number; t: number; time: number; cell: number; lift: number };

/** What the debris needs to know about, and tell, the rest of the city. */
export interface Host {
  top(cell: number): number;
  strike(cell: number, dx: number, dz: number, depth: number): void;
  landed(p: V, size: number, colour: string, hard: boolean): void;
  splash(p: V): void;
  crashed(p: V, height: number): void;
  home(cell: number): void;
}

export const plotAt = (x: number, z: number) => {
  const cx = Math.floor(x + N / 2), cz = Math.floor(z + N / 2);
  return cx < 0 || cz < 0 || cx >= N || cz >= N || GROUND[cz * N + cx] === 'none' ? -1 : cz * N + cx;
};
const rnd = (n: number) => (Math.random() - .5) * 2 * n;
const T = new THREE.Vector3(), T2 = new THREE.Vector3(), SZ = new THREE.Vector3(), R = new THREE.Quaternion(), R2 = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);

/** Everything that is no longer standing: tumbling pieces, toppling towers, and pieces flying home. */
export class Rubble {
  bits: Bit[] = [];
  falls: Fall[] = [];
  flights: Flight[] = [];
  wind: { x: number; z: number; power: number } | null = null;
  private pile = new Float32Array(N * N);
  private host: Host;
  constructor(host: Host) { this.host = host; }
  get busy() { return this.falls.length > 0 || this.bits.some((b) => !b.rest); }

  private spawn(part: Part, cell: number, p: V, q: THREE.Quaternion, v: V, spin: number, whole = true) {
    if (this.bits.length >= CFG.most) return;
    this.bits.push({
      kind: part.kind, colour: part.colour, seed: part.seed, p: p.clone(), v: v.clone(), q: q.clone(), w: new THREE.Vector3(rnd(spin), rnd(spin), rnd(spin)),
      s: new THREE.Vector3(part.sx, part.sy, part.sz), whole: whole && Math.min(part.sx, part.sz) > .3, rest: false, wet: false, life: CFG.rest * (.6 + Math.random() * .8), cell, pile: 0, on: -1,
    });
  }
  /** Bursts apart, away from a point. Higher pieces get thrown less by the blow and more by the fall. */
  burst(parts: Part[], cell: number, ox: number, oz: number, power: number) {
    for (const part of parts) {
      const dx = part.x - ox, dz = part.z - oz, d = Math.hypot(dx, dz) || 1, near = power / (1 + d * .35 + part.y * .22);
      T.set(dx / d * near + rnd(power * .28), near * (.7 + Math.random() * .8), dz / d * near + rnd(power * .28));
      this.spawn(part, cell, T2.set(part.x, part.y, part.z), R.setFromAxisAngle(UP, part.turn), T, 3 + power * .6);
    }
  }
  topple(parts: Part[], cell: number, x: number, z: number, floors: number, dx: number, dz: number, depth: number) {
    const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    this.falls.push({ cell, parts, foot: new THREE.Vector3(x + dx * .38, 0, z + dz * .38), axis: new THREE.Vector3(dz, 0, -dx), dx, dz, angle: .03, spin: .35 + Math.random() * .25, height: floors * F, hit: new Set([cell]), depth });
  }
  /** Throws anything loose away from a blast. */
  kick(x: number, z: number, r: number, power: number) {
    for (const b of this.bits) {
      const dx = b.p.x - x, dz = b.p.z - z, d = Math.hypot(dx, dz);
      if (d > r || b.p.y > 3) continue;
      this.lift(b);
      const f = power * (1 - d / r * .7) / (d || 1);
      b.v.x += dx * f; b.v.z += dz * f; b.v.y += power * (.5 + Math.random() * .5);
      b.w.set(rnd(9), rnd(9), rnd(9));
    }
  }
  private lift(b: Bit) { if (b.on >= 0) this.pile[b.on] -= b.pile; b.on = -1; b.pile = 0; b.rest = false; }

  /** Sends pieces home, from wherever their debris lies. host.home() is called as each building is complete. */
  mend(work: { cell: number; parts: Part[] }[]) {
    const cells = new Set(work.map((w) => w.cell)), loose = new Map<number, Bit[]>();
    this.falls = this.falls.filter((f) => !cells.has(f.cell));
    this.bits = this.bits.filter((b) => {
      if (!cells.has(b.cell)) return true;
      this.lift(b);
      const list = loose.get(b.cell); if (list) list.push(b); else loose.set(b.cell, [b]);
      return false;
    });
    for (const { cell, parts } of work) {
      const from = loose.get(cell) ?? [], late = Math.random() * .35;
      parts.sort((a, b) => a.y - b.y).forEach((part, n) => {
        const b = from[Math.floor(n / parts.length * from.length)], a = Math.random() * 6.3, d = 1.5 + Math.random() * 3;
        this.flights.push({
          part, cell, from: b ? b.p : new THREE.Vector3(part.x + Math.cos(a) * d, -1.5 + Math.random() * 3, part.z + Math.sin(a) * d), q: b ? b.q : new THREE.Quaternion().random(),
          wait: late + n * .022, t: 0, time: .55 + Math.random() * .25, lift: 1 + Math.random() * 2.2,
        });
      });
    }
  }
  /** Finishes any flights at once, so a building on its way home can be broken again. */
  land(cell: number) { if (this.flights.some((f) => f.cell === cell)) { this.flights = this.flights.filter((f) => f.cell !== cell); this.host.home(cell); } }

  step(dt: number) {
    this.fly(dt);
    for (let left = dt; left > 0; left -= 1 / 60) { const d = Math.min(left, 1 / 60); this.tip(d); this.tumble(d); }
  }

  private fly(dt: number) {
    if (!this.flights.length) return;
    const done = new Set<number>(), going = new Set<number>();
    for (const f of this.flights) { if (f.wait > 0) f.wait -= dt; else f.t += dt / f.time; (f.t >= 1 ? done : going).add(f.cell); }
    const complete = [...done].filter((c) => !going.has(c));
    if (!complete.length) return;
    this.flights = this.flights.filter((f) => going.has(f.cell));
    complete.forEach((c) => this.host.home(c));
  }

  private tip(dt: number) {
    for (let n = this.falls.length - 1; n >= 0; n--) {
      const f = this.falls[n];
      f.spin += Math.sin(f.angle) * CFG.gravity * 1.5 / Math.max(f.height, 1.2) * dt; f.angle += f.spin * dt;
      // Does any part of its length lie inside something still standing?
      const sin = Math.sin(f.angle), cos = Math.cos(f.angle);
      for (let y = f.height; y > .5; y -= F) {
        const c = plotAt(f.foot.x + f.dx * y * sin, f.foot.z + f.dz * y * sin);
        if (c < 0 || f.hit.has(c) || this.host.top(c) < y * cos - .1 || this.host.top(c) < .6) continue;
        f.hit.add(c); f.spin *= .6;
        this.host.strike(c, f.dx, f.dz, f.depth + 1);
      }
      if (f.angle < 1.42 && f.hit.size < 5) continue;
      this.falls.splice(n, 1);
      R.setFromAxisAngle(f.axis, f.angle);
      for (const part of f.parts) {
        T2.set(part.x, part.y, part.z).sub(f.foot).applyQuaternion(R);
        T.crossVectors(f.axis, T2).multiplyScalar(f.spin * .8); T.x += rnd(1); T.y += Math.random() * 2; T.z += rnd(1);
        this.spawn(part, f.cell, T2.add(f.foot), R2.setFromAxisAngle(UP, part.turn).premultiply(R), T, 4);
      }
      this.host.crashed(T.set(f.foot.x + f.dx * f.height * .55 * sin, .2, f.foot.z + f.dz * f.height * .55 * sin), f.height);
    }
  }

  private tumble(dt: number) {
    const { bits, wind, host, pile } = this;
    for (let n = bits.length - 1; n >= 0; n--) {
      const b = bits[n];
      let blown = false;
      if (wind) {
        const dx = b.p.x - wind.x, dz = b.p.z - wind.z, d = Math.hypot(dx, dz) || .01, reach = 2.6 + Math.max(0, b.p.y) * .18;
        if (d < reach && b.p.y < 10) {
          blown = true; if (b.rest) this.lift(b);
          const want = .5 + b.p.y * .22, k = Math.min(1, dt * 6), pull = (want - d) * 2.6;
          b.v.x += (-dz / d * 8 + dx / d * pull - b.v.x) * k; b.v.z += (dx / d * 8 + dz / d * pull - b.v.z) * k;
          b.v.y += (4.6 - b.p.y * .2 - b.v.y) * k; b.life = Math.max(b.life, 2);
        }
      }
      if (b.rest) {
        b.life -= dt;
        if (b.life < 0) { this.lift(b); bits[n] = bits[bits.length - 1]; bits.pop(); }
        continue;
      }
      if (!blown) b.v.y -= CFG.gravity * dt;
      b.p.addScaledVector(b.v, dt);
      const turn = b.w.length();
      if (turn > .01) b.q.premultiply(R.setFromAxisAngle(T.copy(b.w).divideScalar(turn), turn * dt));
      const c = plotAt(b.p.x, b.p.z);
      if (c < 0) { if (b.p.y < -26) { bits[n] = bits[bits.length - 1]; bits.pop(); } continue; }
      if (b.p.y < -.9 && !b.wet) { if (b.p.y < -26) { bits[n] = bits[bits.length - 1]; bits.pop(); } continue; }   // already past the edge
      const half = Math.min(b.s.x, b.s.y, b.s.z) * .5;
      if (GROUND[c] === 'water' && host.top(c) <= 0) {
        if (b.p.y < -.1 && !b.wet) { b.wet = true; host.splash(b.p); b.v.multiplyScalar(.15); b.life = .5; }
        if (b.wet) { b.v.y = -.8; b.life -= dt; if (b.life < 0) { bits[n] = bits[bits.length - 1]; bits.pop(); } }
        continue;
      }
      const top = host.top(c);
      if (top > .3 && b.p.y - half < top && b.p.y < top - .15) {   // bounces off a wall
        b.p.x -= b.v.x * dt * 1.5; b.p.z -= b.v.z * dt * 1.5; b.v.x *= -.35; b.v.z *= -.35;
        if (plotAt(b.p.x, b.p.z) === c) { b.life -= dt * 3; if (b.life < 0) { bits[n] = bits[bits.length - 1]; bits.pop(); } }
        continue;
      }
      const floor = (top > .3 ? top : pile[c]) + half;
      if (b.p.y > floor) continue;
      const hard = -b.v.y;
      b.p.y = floor;
      if (b.whole && hard > 2.5) {
        host.landed(b.p, b.s.x, b.colour, hard > 6);
        if (bits.length < CFG.shardsUpTo) { this.shards(b); bits[n] = bits[bits.length - 1]; bits.pop(); continue; }
        b.whole = false;
      }
      b.v.y = hard > 1.2 ? hard * .34 : 0; b.v.x *= .62; b.v.z *= .62; b.w.multiplyScalar(.55);
      if (hard < 1.2 && b.v.length() < .7) { b.rest = true; if (top <= .3) { b.on = c; b.pile = Math.min(.07, b.s.x * b.s.y * b.s.z * .3, Math.max(0, .55 - pile[c])); pile[c] += b.pile; } }
    }
  }
  private shards(b: Bit) {
    const part: Part = { kind: 'box', x: 0, y: 0, z: 0, sx: 0, sy: 0, sz: 0, colour: b.colour, turn: 0, seed: 0 };
    for (let k = 0; k < 4; k++) {
      if (b.kind === 'crown' || b.kind === 'fir') { b.whole = false; }
      const size = b.s.x * (.2 + Math.random() * .24);
      part.sx = size; part.sy = size * (.4 + Math.random() * .6); part.sz = size * (.5 + Math.random() * .7);
      // One piece in four keeps its windows.
      part.kind = k === 0 ? b.kind : 'box'; part.seed = k === 0 || b.kind === 'box' ? b.seed : 0;
      T2.set(rnd(b.s.x * .35), 0, rnd(b.s.z * .35)).add(b.p);
      T.set(b.v.x * .5 + rnd(2), 1.4 + Math.random() * 2.6, b.v.z * .5 + rnd(2));
      this.spawn(part, b.cell, T2, b.q, T, 9, false);
    }
  }

  draw(to: Record<Kind, Batch>) {
    for (const b of this.bits) { const k = b.life < .7 ? Math.max(b.life / .7, .01) : 1; to[b.kind].pose(b.p, b.q, SZ.copy(b.s).multiplyScalar(k), b.colour, b.seed); }
    for (const f of this.falls) {
      R.setFromAxisAngle(f.axis, f.angle);
      for (const p of f.parts) to[p.kind].pose(T.set(p.x, p.y, p.z).sub(f.foot).applyQuaternion(R).add(f.foot), R2.setFromAxisAngle(UP, p.turn).premultiply(R), SZ.set(p.sx, p.sy, p.sz), p.colour, p.seed);
    }
    for (const f of this.flights) {
      const t = Math.min(f.t, 1), e = t * t * (3 - 2 * t), p = f.part, a = (1 - e) * 2.4;
      T.set(p.x, p.y, p.z).sub(f.from).multiplyScalar(e).add(f.from); T.y += Math.sin(e * Math.PI) * f.lift;
      T.x += Math.sin(a) * Math.sin(e * Math.PI) * .7; T.z += Math.cos(a) * Math.sin(e * Math.PI) * .7;
      R.copy(f.q).slerp(R2.setFromAxisAngle(UP, p.turn), e);
      to[p.kind].pose(T, R, SZ.set(p.sx, p.sy, p.sz).multiplyScalar(.45 + .55 * e), p.colour, p.seed);
    }
  }
}
