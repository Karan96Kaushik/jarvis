import type { Block, Race } from './race';

const SPAN = 250;   // metres from the middle to the rim
const GROUND: Record<Block['sort'], string> = { court: '#6b5a45', solid: '#4d443a', park: '#4b6b35', market: '#7d6a4c' };

/** The city from above, turned so that the car always points up. It grows and shrinks with the real one. Drawn a few times a second. */
export function drawMap(canvas: HTMLCanvasElement, race: Race) {
  const g = canvas.getContext('2d'); if (!g) return;
  const size = canvas.clientWidth, sharp = Math.min(devicePixelRatio || 1, 2), wide = Math.round(size * sharp); if (!wide) return; if (canvas.width !== wide) canvas.width = canvas.height = wide;
  const k = wide / 2 / SPAN, reach = race.reach * k;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, wide, wide); g.save(); g.translate(wide / 2, wide / 2);
  g.beginPath(); g.arc(0, 0, reach, 0, 7); g.fillStyle = '#15110de0'; g.fill(); g.clip();
  g.rotate(race.heading); g.scale(k, k); g.translate(-race.x, -race.z);
  for (const b of race.blocks.values()) { g.fillStyle = GROUND[b.sort]; g.fillRect(b.x0 - 4, b.z0 - 4, b.x1 - b.x0 + 8, b.z1 - b.z0 + 8);
    // Streets closed to traffic join the blocks beside them.
    g.fillStyle = '#7d6a4c'; if (!race.plan.down(b.i, b.j)) g.fillRect(b.x0 - 21, b.z0 + 2, 18, b.z1 - b.z0 - 4); if (!race.plan.across(b.i, b.j)) g.fillRect(b.x0 + 2, b.z0 - 21, b.x1 - b.x0 - 4, 18);
    for (const h of b.buildings) if (h.open) { g.fillStyle = h.been ? '#b98a45' : '#ffb84d'; g.fillRect(h.x - h.hx, h.z - h.hz, h.hx * 2, h.hz * 2); } }
  g.fillStyle = '#e9e0cc'; for (const t of race.things) if (t.path) g.fillRect(t.x - 2.5, t.z - 2.5, 5, 5);
  g.restore(); g.save(); g.translate(wide / 2, wide / 2); g.strokeStyle = '#ffb84d'; g.lineWidth = 1.5 * sharp; g.beginPath(); g.arc(0, 0, Math.max(1, reach - sharp), 0, 7); g.stroke();
  const a = 6 * sharp; g.fillStyle = '#ff5a3c'; g.beginPath(); g.moveTo(0, -a); g.lineTo(a * .7, a * .8); g.lineTo(0, a * .4); g.lineTo(-a * .7, a * .8); g.fill(); g.restore();
}
