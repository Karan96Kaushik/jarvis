import { HAND_LINKS, type Face, type Frame, type Hand, type Link, type Pt } from './tracking/types';

const ICE = '#62f3ff', ACID = '#e6ff3f', BONE = '#f6ebdf', RED = '#ff4632';
/** Thin lines look fine below full retina density and cost far less to draw. */
const MAX_DENSITY = 1;
const TIPS = [4, 8, 12, 16, 20];
type G = CanvasRenderingContext2D;

export function fit(canvas: HTMLCanvasElement) {
  const d = Math.min(devicePixelRatio || 1, MAX_DENSITY), w = Math.round(innerWidth * d), h = Math.round(innerHeight * d);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const g = canvas.getContext('2d')!;
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, innerWidth, innerHeight);
  g.font = '500 10px "Martian Mono Variable", monospace';
  return g;
}

function wires(g: G, pts: Pt[], links: Link[], colour: string, width: number, alpha: number) {
  g.beginPath();
  for (const [a, b] of links) { g.moveTo(pts[a].x, pts[a].y); g.lineTo(pts[b].x, pts[b].y); }
  g.strokeStyle = colour; g.lineWidth = width; g.globalAlpha = alpha; g.stroke(); g.globalAlpha = 1;
}
function arc(g: G, p: Pt, r: number, a0: number, a1: number, colour: string, width: number) {
  g.beginPath(); g.arc(p.x, p.y, Math.max(r, 0), a0, a1); g.strokeStyle = colour; g.lineWidth = width; g.stroke();
}
function corners(g: G, x: number, y: number, w: number, h: number, l: number, colour: string, width: number) {
  g.beginPath();
  for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
    g.moveTo(cx + l * sx, cy); g.lineTo(cx, cy); g.lineTo(cx, cy + l * sy);
  }
  g.strokeStyle = colour; g.lineWidth = width; g.stroke();
}

/** Drawn beneath the panels: face mesh, head frame and heading scale. */
export function drawFace(g: G, f: Face, now: number) {
  wires(g, f.pts, f.mesh, ICE, .6, .2);
  wires(g, f.pts, f.contour, ICE, 1.2, .75);

  const pad = f.box.w * .22, x = f.box.x - pad, y = f.box.y - pad, w = f.box.w + pad * 2, h = f.box.h + pad * 2;
  corners(g, x, y, w, h, w * .09, RED, 2);

  // One scan line sweeping the face.
  const sy = y + h * (.5 + .5 * Math.sin(now / 1100));
  const beam = g.createLinearGradient(x, 0, x + w, 0);
  beam.addColorStop(0, '#ff463200'); beam.addColorStop(.5, '#ff4632aa'); beam.addColorStop(1, '#ff463200');
  g.fillStyle = beam; g.fillRect(x, sy, w, 1.5);

  // Heading scale above the head: it slides as the head turns.
  const cx = x + w / 2, ty = y - 16;
  for (let d = -60; d <= 60; d += 5) {
    const off = (d - f.yaw) * w / 70;
    if (Math.abs(off) > w / 2) continue;
    g.globalAlpha = 1 - Math.abs(off) / (w / 2) * .8;
    g.fillStyle = BONE; g.fillRect(cx + off, ty, 1, d % 15 ? -5 : -10);
    if (d % 15 === 0) { g.textAlign = 'center'; g.fillText(String(d), cx + off, ty - 15); }
  }
  g.globalAlpha = 1; g.fillStyle = RED;
  g.beginPath(); g.moveTo(cx, ty + 4); g.lineTo(cx - 4, ty + 10); g.lineTo(cx + 4, ty + 10); g.fill();

  // Eyes: iris ring, plus a bracket that narrows as the lid closes.
  for (const e of f.eyes) {
    const eh = e.width * .5 * Math.max(e.open, .08);
    corners(g, e.c.x - e.width * .7, e.c.y - eh, e.width * 1.4, eh * 2, 5, ACID, 1);
    if (e.open > .4) {
      arc(g, e.iris, e.r, 0, 7, ACID, 1.4);
      arc(g, e.iris, e.r * 1.9, now / 500, now / 500 + 1.4, ACID, 1);
      g.fillStyle = ACID; g.beginPath(); g.arc(e.iris.x, e.iris.y, 1.6, 0, 7); g.fill();
    }
  }
}

function drawHand(g: G, h: Hand, now: number, bright: boolean) {
  // A dark edge keeps the hand readable over a daytime sky.
  if (bright) { wires(g, h.pts, HAND_LINKS, '#1c1a30', 5, .55); arc(g, h.cursor, 16, 0, 7, '#1c1a30aa', 6); }
  wires(g, h.pts, HAND_LINKS, ICE, 1.4, .75);
  g.fillStyle = BONE;
  for (const p of h.pts) g.fillRect(p.x - 2, p.y - 2, 4, 4);
  for (const i of TIPS) arc(g, h.pts[i], 7, 0, 7, ICE, 1);

  const palm = { x: (h.pts[0].x + h.pts[5].x + h.pts[17].x) / 3, y: (h.pts[0].y + h.pts[5].y + h.pts[17].y) / 3 };
  const r = h.size * .3, spin = now / 900 * (h.id ? 1 : -1);
  for (let i = 0; i < 3; i++) arc(g, palm, r, spin + i * 2.09, spin + i * 2.09 + 1.3, RED, 1.5);

  // Cursor: the ring fills as finger and thumb close.
  const c = h.cursor, turn = -Math.PI / 2;
  arc(g, c, 16, 0, 7, '#f6ebdf55', 1);
  arc(g, c, 16, turn, turn + Math.PI * 2 * h.closeness, h.pinched ? ACID : BONE, 2.5);
  if (h.pinched) {
    g.fillStyle = ACID; g.beginPath(); g.arc(c.x, c.y, 5, 0, 7); g.fill();
    corners(g, c.x - 24, c.y - 24, 48, 48, 8, ACID, 1.5);
  }
  if (bright) return;
  g.textAlign = 'left'; g.fillStyle = BONE;
  g.fillText(`${h.id ? 'R' : 'L'} ${Math.round(c.x)},${Math.round(c.y)}`, c.x + 30, c.y + 3);
}

/** Drawn above the panels: hands, sight lines and the gaze marker. */
export function drawFront(g: G, frame: Frame, now: number, bright = false, ringOnly = false) {
  const f = frame.face;
  if (f) {
    for (const e of f.eyes) if (e.open > .4) {
      const ray = g.createLinearGradient(e.iris.x, e.iris.y, f.gaze.x, f.gaze.y);
      ray.addColorStop(0, '#e6ff3f00'); ray.addColorStop(1, '#e6ff3f77');
      g.beginPath(); g.moveTo(e.iris.x, e.iris.y); g.lineTo(f.gaze.x, f.gaze.y);
      g.strokeStyle = ray; g.lineWidth = 1; g.stroke();
    }
    const { x, y } = f.gaze;
    arc(g, f.gaze, 22, now / 700, now / 700 + 2.2, ACID, 1.5);
    arc(g, f.gaze, 22, now / 700 + Math.PI, now / 700 + Math.PI + 2.2, ACID, 1.5);
    g.fillStyle = ACID; g.fillRect(x - 5, y - .5, 10, 1); g.fillRect(x - .5, y - 5, 1, 10);
  }
  for (const h of frame.hands) {
    if (!ringOnly) { drawHand(g, h, now, bright); continue; }
    // Heavyhand draws the hands itself, so all that is needed here is where a pinch would land.
    arc(g, h.cursor, 13, 0, 7, '#1c1a3088', 4); arc(g, h.cursor, 13, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(.02, h.closeness), h.pinched ? ACID : BONE, 2);
  }
}
