import { clamp, lerp, type Link, type Pt, type RawEye, type Source } from './types';

// An open hand, wrist at 0,0, one unit is roughly wrist to knuckle.
const OPEN: [number, number][] = [
  [0, 0], [-.25, -.15], [-.45, -.35], [-.58, -.55], [-.68, -.72], [-.22, -.9], [-.27, -1.22], [-.3, -1.42], [-.32, -1.6],
  [0, -.95], [0, -1.32], [0, -1.55], [0, -1.75], [.2, -.9], [.23, -1.22], [.25, -1.43], [.26, -1.6],
  [.38, -.78], [.45, -1.02], [.49, -1.18], [.52, -1.33],
];
const PINCH: Record<number, [number, number]> = {
  3: [-.52, -.75], 4: [-.5, -1], 6: [-.36, -1.25], 7: [-.48, -1.2], 8: [-.52, -1.02],
};

const ease = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const span = (t: number, a: number, b: number) => ease((t - a) / (b - a));

/** Places the hand so that its thumb/index midpoint lands on `at` (screen pixels). */
function hand(at: Pt, pinch: number, unit: number, flip: 1 | -1): Pt[] {
  const local = OPEN.map(([x, y], i) => {
    const p = PINCH[i];
    return p ? { x: lerp(x, p[0], pinch), y: lerp(y, p[1], pinch) } : { x, y };
  });
  const mx = (local[4].x + local[8].x) / 2, my = (local[4].y + local[8].y) / 2;
  return local.map((p) => ({
    x: 1 - (at.x + (p.x - mx) * unit * flip) / innerWidth,
    y: (at.y + (p.y - my) * unit) / innerHeight,
  }));
}

const centre = (selector: string): Pt | null => {
  const r = document.querySelector(selector)?.getBoundingClientRect();
  return r && r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
};

const COLS = 13, ROWS = 13;
const MESH: Link[] = [];
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
  const i = r * COLS + c;
  if (c < COLS - 1) MESH.push([i, i + 1]);
  if (r < ROWS - 1) MESH.push([i, i + COLS]);
  if (c < COLS - 1 && r < ROWS - 1) MESH.push([i, i + COLS + 1]);
}
const RIM: Link[] = [];
for (let c = 0; c < COLS - 1; c++) RIM.push([c, c + 1], [(ROWS - 1) * COLS + c, (ROWS - 1) * COLS + c + 1]);
for (let r = 0; r < ROWS - 1; r++) RIM.push([r * COLS, (r + 1) * COLS], [r * COLS + COLS - 1, (r + 1) * COLS + COLS - 1]);

/** Scripted stand-in for a person: drags the globe panel, taps a command, looks around. */
export function demoSource(): Source {
  const t0 = performance.now();
  let from: Pt = { x: innerWidth * .7, y: innerHeight * .6 };
  let grabbed: Pt | null = null;

  return {
    kind: 'demo',
    size: () => ({ w: innerWidth, h: innerHeight }),
    stop() {},
    stats: () => ({ frames: 0, light: null }),
    poll(now) {
      const time = (now - t0) / 1000, t = time % 14;
      const W = innerWidth, H = innerHeight, unit = Math.min(W, H) * .13;
      const rest = { x: W * .7, y: H * .6 };

      // Right hand: travel, pinch, drag there and back, then tap a command.
      let at = rest, pinch = 0;
      if (t < 1.5) { from = rest; grabbed = null; }
      else if (t < 8) {
        if (!grabbed || t < 3) grabbed = centre('[data-panel="globe"] h2') ?? rest;
        const go = span(t, 1.5, 3), out = span(t, 3.6, 5) - span(t, 5.6, 7);
        at = { x: lerp(from.x, grabbed.x, go) - W * .13 * out, y: lerp(from.y, grabbed.y, go) + H * .1 * out };
        pinch = span(t, 3, 3.4) - span(t, 7.2, 7.6);
      } else {
        const button = centre('[data-demo-tap]') ?? rest, start = grabbed ?? rest;
        const go = span(t, 8, 9.5), back = span(t, 11, 12.5);
        at = { x: lerp(lerp(start.x, button.x, go), rest.x, back), y: lerp(lerp(start.y, button.y, go), rest.y, back) };
        pinch = span(t, 9.7, 10) - span(t, 10.2, 10.5);
      }
      const left = { x: W * .33 + Math.sin(time * .7) * W * .02, y: H * .62 + Math.cos(time * .9) * H * .03 };

      // Head looks around; eyes lead slightly.
      const yaw = Math.sin(time * .55) * .32, pitch = Math.sin(time * .37) * .11, roll = Math.sin(time * .3) * .08;
      const R = Math.min(W, H) * .2, cx = W / 2 + yaw * 40, cy = H * .4;
      const at3 = (lon: number, lat: number): Pt => {
        const x = Math.sin(lon + yaw) * Math.cos(lat) * R * .78;
        const y = -Math.sin(lat + pitch) * R * 1.08;
        return {
          x: 1 - (cx + x * Math.cos(roll) - y * Math.sin(roll)) / W,
          y: (cy + x * Math.sin(roll) + y * Math.cos(roll)) / H,
        };
      };
      const points: Pt[] = [];
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++)
        points.push(at3(lerp(-1.25, 1.25, c / (COLS - 1)), lerp(-1.2, 1.2, r / (ROWS - 1))));

      const open = time % 3.7 < .14 ? .05 : .95, lead = Math.sin(time * .55 + .4) * .05;
      const eye = (lon: number): RawEye => ({
        a: at3(lon - .17, .17), b: at3(lon + .17, .17),
        iris: at3(lon + lead, .17), rim: at3(lon + lead + .07, .17), open,
      });
      return {
        hands: { t: now, list: [hand(at, pinch, unit, 1), hand(left, 0, unit, -1)] },
        face: { t: now, data: {
          points, mesh: MESH, contour: RIM, eyes: [eye(-.4), eye(.4)], yaw, pitch, roll,
          lookUp: Math.sin(time * .37 + .3) * .15, smile: .2 + .2 * Math.sin(time * .5), jaw: .05,
        } },
      };
    },
  };
}
