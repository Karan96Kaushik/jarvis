import { chance, GROUND, isBuilding, sides, xz, type Cell } from './city';
import { SKIN } from './materials';
import { car, CARS, F, px, type Emit } from './shapes';

/** People, traffic and cranes: whatever moves about the city by itself. */
type Shown = { cell: Cell; tall: number; wait: number };
type Walk = { from: number; to: number; t: number; speed: number };
type Car = Walk & { colour: string; x: number; z: number; a: number; pace: number };
type Person = Walk & { side: number; coat: string; legs: string; x: number; z: number; a: number; step: number };

const COATS = ['#3b4a5c', '#7a3b34', '#c9bfa9', '#2d2f33', '#5d6b4a', '#a98250', '#8794a0'], LEGS = ['#26282c', '#3a4252', '#5a5046'];
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
const round = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Life {
  cars: Car[] = []; private people: Person[] = []; private clock = 0;
  constructor(private shown: Map<number, Shown>, private most: { cars: number; people: number }) {}

  private road = (i: number) => { const s = this.shown.get(i); return s?.cell.use === 'road' && s.wait <= 0; };
  /** Where something is along its way, `off` to one side of the middle of the road. */
  private along(w: Walk, off: number) {
    const [ax, az] = xz(w.from), [bx, bz] = xz(w.to), dx = bx - ax, dz = bz - az;
    return { x: px(ax) + dx * w.t + dz * off, z: px(az) + dz * w.t - dx * off, a: Math.atan2(dx, dz) };
  }
  private onwards(w: Walk) { const on = sides(w.to).filter((n) => this.road(n) && n !== w.from), from = w.from; w.from = w.to; w.to = on.length ? pick(on) : from; w.t %= 1; }

  /** Clears the streets round a blow. Cars are handed over to become wreckage; people have already run indoors. */
  scatter(x: number, z: number, r: number, wreck: (c: Car) => void) {
    this.people = this.people.filter((p) => Math.hypot(p.x - x, p.z - z) > r + 1.2);
    this.cars = this.cars.filter((c) => { if (Math.hypot(c.x - x, c.z - z) > r + .6) return true; wreck(c); return false; });
  }

  step(dt: number, emit: Emit, near: number) {
    this.clock += dt;
    const { road } = this, ok = (w: Walk) => road(w.from) && road(w.to);
    this.cars = this.cars.filter(ok); this.people = this.people.filter(ok);
    if ((this.cars.length < this.most.cars || this.people.length < this.most.people) && Math.random() < dt * 14) {
      const roads = [...this.shown.keys()].filter(road), from = pick(roads), next = from === undefined ? [] : sides(from).filter(road);
      if (next.length) {
        const way = { from, to: pick(next), t: Math.random() };
        if (this.cars.length < Math.min(this.most.cars, roads.length / 3)) { const c = { ...way, speed: .55 + Math.random() * .4, colour: pick(CARS), pace: 0 }; this.cars.push({ ...c, ...this.along(c, .1) }); }
        if (this.people.length < Math.min(this.most.people, roads.length)) { const p = { ...way, speed: .11 + Math.random() * .06, side: Math.random() < .5 ? -1 : 1, coat: pick(COATS), legs: pick(LEGS), step: Math.random() * 6 }; this.people.push({ ...p, ...this.along(p, .4 * p.side) }); }
      }
    }
    // Drivers keep a gap to the car in front, and slow down before a junction.
    const lanes = new Map<number, Car[]>();
    for (const c of this.cars) { const k = c.from * 1000 + c.to, l = lanes.get(k); if (l) l.push(c); else lanes.set(k, [c]); }
    const ease = 1 - Math.exp(-dt * 7);
    for (const c of this.cars) {
      let gap = 9;
      for (const o of lanes.get(c.from * 1000 + c.to)!) if (o !== c && (o.t > c.t || (o.t === c.t && o.colour > c.colour))) gap = Math.min(gap, o.t - c.t);
      const want = c.speed * Math.min(1, Math.max(0, (gap - .36) * 4)) * (c.t > .6 && sides(c.to).filter(road).length > 2 ? .62 : 1);
      c.pace += (want - c.pace) * (1 - Math.exp(-dt * (want < c.pace ? 6 : 1.8)));
      if ((c.t += dt * c.pace) >= 1) this.onwards(c);
      const p = this.along(c, .1); c.x += (p.x - c.x) * ease; c.z += (p.z - c.z) * ease; c.a += round(p.a - c.a) * ease;   // sweeps round corners
      car(emit, c.x, c.z, .026, 1, c.a, c.colour);
    }
    if (near > 42) return;   // too small to see from here
    const drift = 1 - Math.exp(-dt * 1.4);
    for (const p of this.people) {
      if ((p.t += dt * p.speed) >= 1) this.onwards(p);
      const to = this.along(p, .4 * p.side); p.x += (to.x - p.x) * drift; p.z += (to.z - p.z) * drift; p.a += round(to.a - p.a) * drift; p.step += dt * p.speed * 62;
      const y = .05 + Math.abs(Math.sin(p.step)) * .003;
      emit('tube', p.x, y + .068, p.z, .034, .052, .026, p.coat, p.a, SKIN.plaster); emit('ball', p.x, y + .106, p.z, .024, .027, .024, '#b98f72', 0, SKIN.plaster);
      if (near < 20) for (const s of [-1, 1]) { const swing = Math.sin(p.step) * s * .014, c = Math.cos(p.a), k = Math.sin(p.a); emit('box', p.x + k * swing + c * s * .008, y + .021, p.z + c * swing - k * s * .008, .011, .042, .012, p.legs, p.a, SKIN.plaster); }
      else emit('box', p.x, y + .021, p.z, .022, .042, .016, p.legs, p.a, SKIN.plaster);
    }
  }

  /** Tower cranes, slewing over a few of the tallest buildings. Returns their warning lights. */
  cranes(emit: Emit, most: number) {
    const lights: [number, number, number][] = [];
    for (const [i, s] of this.shown) {
      if (lights.length >= most) break;
      if (!isBuilding(s.cell.use) || s.cell.use !== 'tower' || s.cell.level < 8 || s.cell.look % .1 < .068 || s.wait > 0) continue;
      const [cx, cz] = xz(i), x = px(cx) + .3, z = px(cz) + .3, y = s.tall * F, a = chance(i, 5) * 6 + Math.sin(this.clock * .13 + i) * 1.3, dx = Math.sin(a), dz = Math.cos(a), paint = '#c9962e', top = y + .72;
      emit('box', x, y + .34, z, .036, .72, .036, paint, a, SKIN.metal); emit('box', x + dx * .42, top, z + dz * .42, .03, .032, 1.06, paint, a, SKIN.metal); emit('box', x - dx * .26, top, z - dz * .26, .03, .032, .34, paint, a, SKIN.metal);
      emit('box', x - dx * .36, top - .05, z - dz * .36, .07, .08, .1, '#8f8c85', a, SKIN.concrete); emit('box', x + dx * .05, top - .035, z + dz * .05, .055, .06, .06, '#e4e1d8', a, SKIN.gloss); emit('box', x, top + .09, z, .02, .15, .02, paint, a, SKIN.metal);
      const out = .5 + Math.sin(this.clock * .21 + i) * .3, drop = .3 + Math.sin(this.clock * .17 + i * 2) * .16;
      emit('box', x + dx * out, top - drop / 2, z + dz * out, .005, drop, .005, '#2c2d2f', a, SKIN.metal); emit('box', x + dx * out, top - drop, z + dz * out, .12, .02, .05, '#a9a49a', a + .6, SKIN.concrete);
      lights.push([x, top + .18, z]);
    }
    return lights;
  }
}

/** Boats tied up along the river, on plots of water that no bridge crosses. */
export function boats(cells: Cell[], emit: Emit) {
  GROUND.forEach((g, i) => {
    if (g !== 'water' || cells[i].use || chance(i, 60) < .7) return;
    const bank = sides(i).find((n) => GROUND[n] === 'land' && Math.abs(n - i) === 1);
    if (bank === undefined) return;
    const [cx, cz] = xz(i), x = px(cx) + (bank - i) * .3, z = px(cz) + (chance(i, 61) - .5) * .2, hull = ['#2f4a55', '#6b3a32', '#3c4638'][Math.floor(chance(i, 62) * 3)];
    emit('box', x, -.115, z, .16, .07, .54, hull, 0, SKIN.gloss); emit('box', x, -.078, z, .172, .012, .56, '#d8d0bd', 0, SKIN.wood);
    emit('box', x, -.04, z + .06, .11, .07, .26, '#e2dccd', 0, SKIN.plaster); emit('box', x, -.034, z + .06, .114, .026, .22, '#20262b', 0, SKIN.gloss); emit('box', x, -.001, z + .06, .125, .009, .29, hull, 0, SKIN.wood);
  });
}
