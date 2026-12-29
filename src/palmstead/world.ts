import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { clamp, type Pt } from '../tracking/types';
import type { Tool } from './builder';
import { GROUND, isBuilding, N, xz, type Cell, type City } from './city';
import { Puffs, Rings } from './effects';
import { boats, Life } from './life';
import { Occlusion } from './occlusion';
import { plotAt, Rubble, type Host } from './rubble';
import { leaves, MAP, palette, SKIN } from './materials';
import { Batch, F, KINDS, lamp, pieces, px, SHAPES, tint, type Kind, type Part } from './shapes';
import { Scenery } from './sky';
import { GpuClock } from '../gpu';
import type { Quality } from '../quality';

/** Values worth tuning. */
const CFG = {
  spring: 190, damping: 13,   // how bouncily things grow
  cars: 46, people: 110, peoplePhone: 36,
  smash: 1.45,                // plots around a smash that are hit
  meteor: [2, 5],             // the same for a meteor, from a quick pinch to a long one
  charge: 1.5,                // seconds to charge a meteor fully
  fall: .8,                   // seconds a meteor takes to arrive
  twister: 1.25,
  near: 5.5, far: 46,           // camera distance limits
  detail: 31,                 // plots from the camera beyond which grass is not drawn
  slow: 21,                   // ms a frame; if the picture is slower than this, it is drawn less finely
};
const HALF = N / 2;
const MARK: Record<Tool, string> = { town: '#ffd9a0', tower: '#8fe6ff', road: '#fff3d6', tree: '#b9ff7a', smash: '#ff5a3c', meteor: '#ff8a2a', twister: '#c9b8ff' };
const rnd = (n: number) => (Math.random() - .5) * 2 * n;
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];

type Shown = { cell: Cell; tall: number; speed: number; wait: number };
type Meteor = { x: number; z: number; r: number; t: number };
export type Mark = { x: number; z: number; tool: Tool; r?: number; bad?: boolean };
export type Place = { x: number; z: number; far: number; turn: number; tilt: number };
export type Held = { ground: THREE.Vector3; target: THREE.Vector3; far: number; turn: number };

export class World implements Host {
  readonly scenery: Scenery;
  private night = { value: .5 }; private time = { value: 0 }; private sunUp = { value: new THREE.Color() }; private around: THREE.DataTexture; private bounce: THREE.DataTexture; private lastBake = 0; private sunBaked = -1; private cityBaked = -1; private look: ReturnType<typeof palette>; private crowded = -1;
  private gl: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null; private corners: Occlusion | null = null; private lens: ShaderPass | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, .5, 200);
  private target = new THREE.Vector3(1.2, 0, 1.9);
  private far = 34; private turn = .55; private tilt = .5; private lift = 0;
  private ray = new THREE.Raycaster();
  private still: Record<Kind, Batch>; private loose: Record<Kind, Batch>; private shade: Batch; private tufts: Batch;
  private rings: { square: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; round: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }[] = [];
  private dust: Puffs; private fire: Puffs; private waves: Rings; private rubble = new Rubble(this);
  private flash = new THREE.PointLight('#ff9a4a', 0, 22, 1.4); private rock: THREE.Mesh;
  private shown = new Map<number, Shown>();
  private away = new Set<number>();   // buildings still flying home
  private due: { t: number; cell: number; x: number; z: number; power: number; tip: boolean }[] = [];
  private meteors: Meteor[] = [];
  private twister: { x: number; z: number; tx: number; tz: number; on: boolean; power: number } | null = null;
  private life: Life;
  private lamps: number[] = [];
  private wavefront: { x: number; z: number } | null = null;
  private wreck = Math.floor(performance.now()); private lastBreak = -1e9; private clock = 0;
  private shake = 0; private slow = 0; private last = 0; private lastShadow = 0; private version = -1;
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private gaps: { sum: number; n: number; done: boolean; first: { mean: number; ratio: number; glow: boolean; corners: boolean } | null } = { sum: 0, n: 0, done: false, first: null }; private clockGpu: GpuClock; private ratio: number; private glow = true; private phone: boolean;

  /** `rich` turns on the glow and finer drawing. It is off while the camera runs, to leave graphics time for hand tracking. A `phone` gets fewer clouds and coarser shadows, and so does anyone who asks for Fast. */
  constructor(canvas: HTMLCanvasElement, private city: City, private rich: boolean, touch = false, quality: Quality = 'auto') {
    const phone = this.phone = touch || quality === 'fast', lens = rich && quality !== 'fast';
    this.gaps.done = quality === 'best';
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: !lens, alpha: true, powerPreference: 'high-performance' });
    this.clockGpu = new GpuClock(this.gl.getContext() as WebGL2RenderingContext);
    this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = THREE.PCFShadowMap; this.gl.shadowMap.autoUpdate = false;
    this.gl.toneMapping = THREE.AgXToneMapping; this.gl.toneMappingExposure = 1.5; this.gl.info.autoReset = false;
    this.ratio = Math.min(devicePixelRatio || 1, !rich ? 1 : phone ? 1.4 : 1.5);
    const { scene } = this, fine = rich && !phone;
    this.around = new THREE.DataTexture(new Uint8Array((N * MAP) ** 2 * 4), N * MAP, N * MAP); this.around.magFilter = this.around.minFilter = THREE.LinearFilter;
    this.bounce = new THREE.DataTexture(new Uint8Array((N * MAP) ** 2 * 4), N * MAP, N * MAP); this.bounce.magFilter = this.bounce.minFilter = THREE.LinearFilter;
    const shared = { night: this.night, around: { value: this.around }, across: N, bounce: { value: this.bounce }, sunUp: this.sunUp, time: this.calm ? { value: 0 } : this.time };
    this.life = new Life(this.shown, { cars: CFG.cars, people: fine ? CFG.people : CFG.peoplePhone });
    this.look = palette(shared, fine);
    const { wall, skin } = this.look, leaf = leaves(shared), box = () => SHAPES.box(fine);
    this.scenery = new Scenery(scene, this.gl, skin, box, this.night, this.time, fine, !rich ? 9 : phone ? 16 : 34);
    const dress = (k: Kind) => (k === 'home' || k === 'mansard' ? wall : k === 'crown' || k === 'fir' ? leaf : skin);
    const batches = (most: Record<Kind, number>) => Object.fromEntries(KINDS.map((k) => [k, new Batch(SHAPES[k](fine), dress(k), most[k], scene)])) as Record<Kind, Batch>;
    this.still = batches({ home: 6000, mansard: 420, box: 20000, cone: 1600, gable: 420, tube: 6400, ball: 50, crown: 3400, fir: 900 });
    this.loose = batches({ home: 5000, mansard: 420, box: 8000, cone: 1200, gable: 420, tube: 2600, ball: 200, crown: 2200, fir: 700 });
    this.tufts = new Batch(new THREE.ConeGeometry(.5, 1, 3), skin, 2400, scene, false);
    this.shade = new Batch(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blot(), transparent: true, depthWrite: false }), N * N, scene, false);
    this.shade.mesh.renderOrder = 1; this.shade.mesh.receiveShadow = false;
    this.waves = new Rings(scene); this.dust = new Puffs(rich && !phone ? 2600 : 1100, false, scene); this.fire = new Puffs(rich && !phone ? 2200 : 1000, true, scene);
    this.rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: '#4a2f3a', emissive: '#ff5a1a', emissiveIntensity: 1.6, flatShading: true }));
    this.rock.visible = false; scene.add(this.rock, this.flash);
    for (let i = 0; i < 3; i++) {
      const paint = () => new THREE.MeshBasicMaterial({ transparent: true, depthTest: false });
      const square = new THREE.Mesh(new THREE.RingGeometry(.6, .71, 4, 1).rotateZ(Math.PI / 4).rotateX(-Math.PI / 2), paint()), round = new THREE.Mesh(new THREE.RingGeometry(.93, 1, 64).rotateX(-Math.PI / 2), paint());
      for (const m of [square, round]) { m.renderOrder = 6; m.visible = false; scene.add(m); }
      this.rings.push({ square, round });
    }
    if (lens) {
      const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: phone ? 2 : 4, ...(phone ? {} : { depthTexture: new THREE.DepthTexture(4, 4) }) });
      this.composer = new EffectComposer(this.gl, target);
      this.composer.addPass(new RenderPass(scene, this.camera));
      if (!phone) this.composer.addPass(this.corners = new Occlusion(this.camera));
      this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(4, 4), .1, .5, 1.1)); this.composer.addPass(new OutputPass()); this.composer.addPass(this.lens = new ShaderPass(LENS)); this.lens.uniforms.dark.value = this.corners?.texture ?? null;
    }
    city.cells.forEach((c, i) => { if (c.use) this.shown.set(i, { cell: c, tall: c.level, speed: 0, wait: 0 }); });
    this.centre(); this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.gl.setPixelRatio(this.ratio); this.gl.setSize(w, h, false);
    this.composer?.setPixelRatio(this.ratio); this.composer?.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.aim();
  }
  /** How much further back the camera goes so the island fits a narrow screen. */
  private get fit() { return Math.max(1, 1.35 / this.camera.aspect); }
  /** The starting view. Upright screens look down more steeply, which fills their height. */
  centre() { const tall = innerHeight > innerWidth; this.far = tall ? 34 : 34; this.turn = .55; this.tilt = tall ? .8 : .46; this.target.set(1.2, 0, 1.9).multiplyScalar(tall ? 1.3 : 1); this.aim(); }
  private zoomed(far: number) { return clamp(far, CFG.near / this.fit, CFG.far); }
  private aim() {
    const c = Math.cos(this.tilt), d = this.far * this.fit;
    this.camera.position.set(this.target.x + Math.sin(this.turn) * c * d, this.target.y + Math.sin(this.tilt) * d + this.lift, this.target.z + Math.cos(this.turn) * c * d);
    this.camera.lookAt(this.target); this.camera.updateMatrixWorld();
  }

  // Moving the view
  private groundAt(p: Pt) {
    this.ray.setFromCamera(new THREE.Vector2(p.x / innerWidth * 2 - 1, 1 - p.y / innerHeight * 2), this.camera);
    const { origin: o, direction: d } = this.ray.ray, t = d.y < -.02 ? -o.y / d.y : 200;
    return o.clone().addScaledVector(d, Math.min(t, 200)).setY(0);
  }
  hold(p: Pt): Held { return { ground: this.groundAt(p), target: this.target.clone(), far: this.far, turn: this.turn }; }
  /** Keeps the ground that was taken hold of under the hands. */
  carry(h: Held, p: Pt, scale: number, turn: number) {
    this.far = this.zoomed(h.far * scale); this.turn = h.turn + turn;
    this.target.copy(h.target); this.aim();
    this.target.add(h.ground).sub(this.groundAt(p));
    this.keep();
  }
  /** Eases the camera up over any building it would otherwise be inside. */
  private clearRoofs(dt: number) {
    const { x, y, z } = this.camera.position; let roof = 0;
    if (y - this.lift < 9) for (const dx of [-.7, 0, .7]) for (const dz of [-.7, 0, .7]) { const i = plotAt(x + dx, z + dz); if (i >= 0) roof = Math.max(roof, this.top(i) + .8); }
    this.lift += (Math.max(0, roof - (y - this.lift)) - this.lift) * (1 - Math.exp(-dt * 7)); if (this.lift < .001) this.lift = 0;
  }
  private keep() { this.target.set(clamp(this.target.x, -HALF, HALF), 0, clamp(this.target.z, -HALF, HALF)); this.aim(); }
  orbit(dx: number, dy: number) { this.turn -= dx * .006; this.tilt = clamp(this.tilt + dy * .004, .16, 1.4); this.aim(); }
  zoom(by: number, p: Pt) { const h = this.hold(p); this.carry(h, p, by, 0); }
  get place(): Place { return { x: this.target.x, z: this.target.z, far: this.far, turn: this.turn, tilt: this.tilt }; }
  set place(p: Place) {
    this.far = this.zoomed(p.far); this.turn = p.turn; this.tilt = clamp(p.tilt, .16, 1.4);
    this.target.set(p.x, 0, p.z); this.keep();
  }
  /** With the sky off, whatever is behind the canvas shows through: the live camera. */
  set clear(on: boolean) { this.scenery.visible = !on; }
  get clear() { return !this.scenery.visible; }

  /** The plot under a point on screen, or -1. Buildings count as in the way unless `through` is set. */
  pick(p: Pt, through: boolean): number {
    const g = this.groundAt(p), { origin: o, direction: d } = this.ray.ray;
    if (!through && d.y < 0) for (let t = Math.max(0, (o.y - 26 * F) / -d.y); t < o.y / -d.y; t += .12) {
      const i = plotAt(o.x + d.x * t, o.z + d.z * t);
      if (i >= 0 && o.y + d.y * t < this.top(i)) return i;
    }
    return plotAt(g.x, g.z);
  }
  spot(p: Pt) { const g = this.groundAt(p); return { x: clamp(g.x, -HALF - 2, HALF + 2), z: clamp(g.z, -HALF - 2, HALF + 2) }; }
  /** Where a building's roof is on screen, for its label. */
  above(i: number): Pt { return this.onScreen(i, this.top(i) + .8); }
  onScreen(i: number, y = 0): Pt { const [x, z] = xz(i), v = new THREE.Vector3(px(x), y, px(z)).project(this.camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; }

  mark(marks: Mark[]) {
    this.rings.forEach(({ square, round }, n) => {
      const m = marks[n];
      square.visible = !!m && !m.r; round.visible = !!m?.r;
      if (!m) return;
      const it = m.r ? round : square, beat = 1 + Math.sin(this.last / 160) * .04;
      it.position.set(m.x, .07, m.z); it.scale.setScalar((m.r ?? 1) * beat); it.material.color.set(m.bad ? MARK.smash : MARK[m.tool]);
    });
  }

  // Building
  /** Whatever appears next springs up in a wave, starting here. */
  wave(x = 0, z = 0) { this.wavefront = { x, z }; }
  /** Moves a building at once, instead of letting one shrink and another grow. */
  shift(from: number, to: number) { const s = this.shown.get(from); if (s && from !== to) { this.shown.delete(from); this.shown.set(to, s); s.speed -= 4; } }

  private grow(dt: number): boolean {
    let moving = false;
    const { cells } = this.city, front = this.wavefront;
    if (this.version !== this.city.version || front) for (let i = 0; i < cells.length; i++) {
      const c = cells[i], s = this.shown.get(i);
      if (s) { if (c.use && s.cell !== c) { if (s.cell.use !== c.use && !(isBuilding(c.use) && isBuilding(s.cell.use))) s.tall = 0; s.cell = c; } continue; }
      if (!c.use || this.away.has(i)) continue;
      const [x, z] = xz(i), wait = front ? Math.hypot(px(x) - front.x, px(z) - front.z) * .075 + Math.random() * .16 : 0;
      this.shown.set(i, { cell: c, tall: .01, speed: 0, wait });
      if (isBuilding(c.use) && (!front || Math.random() < .3)) this.puff(px(x), .1, px(z), 5, '#f3e3cb', .5);
    }
    this.wavefront = null;
    for (const [i, s] of this.shown) {
      const c = cells[i], want = c.use ? c.level : 0;
      if (s.wait > 0) { s.wait -= dt; moving = true; continue; }
      if (s.tall === want && !s.speed) continue;
      moving = true;
      if (!want) { s.tall -= dt * (s.cell.level * 4 + 2); s.speed = 0; if (s.tall <= 0) this.shown.delete(i); continue; }
      for (let left = dt; left > 0; left -= 1 / 120) {
        const d = Math.min(left, 1 / 120);
        s.speed += ((want - s.tall) * CFG.spring - s.speed * CFG.damping) * d; s.tall = Math.max(.01, s.tall + s.speed * d);
      }
      if (Math.abs(want - s.tall) < .01 && Math.abs(s.speed) < .06) { s.tall = want; s.speed = 0; }
    }
    return moving;
  }

  private redraw() {
    const { still, shade, tufts } = this;
    KINDS.forEach((k) => still[k].start()); shade.start(); tufts.start(); this.lamps = [];
    const emit = (kind: Kind, x: number, y: number, z: number, sx: number, sy: number, sz: number, colour: string, turn = 0, seed = 0) => still[kind].add(x, y, z, sx, sy, sz, colour, turn, seed);
    for (const [i, s] of this.shown) {
      if (s.wait > 0) continue;
      pieces(i, s.cell, s.tall, this.city, emit);
      const [x, z] = xz(i);
      if (s.cell.use === 'road') { if (lamp(i)) this.lamps.push(i); } else shade.add(px(x), .046, px(z), 1.7, 1, 1.7, '#ffffff');
    }
    this.city.cells.forEach((c, i) => {
      if (c.use || !plotLand(i)) return;
      for (let k = 0; k < 6; k++) {
        const v = Math.sin(i * 12.99 + k * 78.2) * 43758.5, a = v - Math.floor(v), b = (a * 97.3) % 1, [x, z] = xz(i), flower = b > .84, h = .06 + b * .1;
        tufts.add(px(x) + a - .5, h / 4, px(z) + (a * 31.7) % 1 - .5, .025, h / 2, .025, flower ? ['#c9b76a', '#c7a5a3', '#dcd8cc'][k % 3] : k % 2 ? '#6b7a45' : '#8b9158', a * 6, SKIN.hedge);
      }
    });
    boats(this.city.cells, emit);
    KINDS.forEach((k) => still[k].done()); shade.done(); tufts.done();
    if (this.crowded !== this.city.version) { this.crowded = this.city.version; this.survey(); }
  }

  /** Maps how built up each spot is, for soft shade in streets and courtyards, and where lamp light falls. */
  private survey() {
    const W = N * MAP, high = new Float32Array(W * W), data = this.around.image.data as Uint8Array;
    this.city.cells.forEach((c, i) => { if (!isBuilding(c.use)) return; const [x, z] = xz(i), h = Math.min(c.level * F, 5); for (let a = 0; a < MAP; a++) for (let b = 0; b < MAP; b++) high[(z * MAP + b) * W + x * MAP + a] = h; });
    for (let pass = 0; pass < 2; pass++) for (const step of [1, W]) {
      const from = high.slice();
      for (let i = 0; i < W * W; i++) { let s = 0; for (let d = -2; d <= 2; d++) s += from[i + d * step] ?? 0; high[i] = s / 5; }
    }
    for (let i = 0; i < W * W; i++) { data[i * 4] = Math.min(255, high[i] / 12 * 255); data[i * 4 + 1] = 0; data[i * 4 + 3] = 255; }
    for (const i of this.lamps) {
      const [x, z] = xz(i), lx = (x + .85) * MAP - .5, lz = (z + .85) * MAP - .5;
      for (let b = Math.max(0, Math.floor(lz) - 5); b < Math.min(W, lz + 6); b++) for (let a = Math.max(0, Math.floor(lx) - 5); a < Math.min(W, lx + 6); a++) { const at = (b * W + a) * 4 + 1; data[at] = Math.min(255, data[at] + 175 * Math.exp(-((a - lx) ** 2 + (b - lz) ** 2) / 4.5)); }
    }
    this.around.needsUpdate = true;
  }

  /**
   * Bakes the light that sunlit streets, lawns and walls throw onto what is around them. Each spot on the map asks whether
   * the sun reaches it past the buildings, takes on the colour of what is there, and is then spread to its neighbours.
   */
  private bake() {
    const W = N * MAP, high = new Float32Array(W * W), light = [0, 1, 2].map(() => new Float32Array(W * W)), out = this.bounce.image.data as Uint8Array, { x, y, z } = V.copy(this.scenery.sun.position).normalize();
    this.city.cells.forEach((c, i) => { if (!isBuilding(c.use)) return; const [cx, cz] = xz(i); for (let a = 0; a < MAP; a++) for (let b = 0; b < MAP; b++) high[(cz * MAP + b) * W + cx * MAP + a] = c.level * F; });
    const flat = Math.max(Math.hypot(x, z), .001), sx = x / flat, sz = z / flat, rise = y / flat / MAP;
    this.city.cells.forEach((c, i) => {
      if (GROUND[i] === 'none') return;
      const [cx, cz] = xz(i), hue = isBuilding(c.use) ? HUES.wall : c.use === 'road' ? HUES.road : GROUND[i] === 'water' ? HUES.water : HUES.lawn;
      for (let b = 0; b < MAP; b++) for (let a = 0; a < MAP; a++) {
        const px0 = cx * MAP + a, pz0 = cz * MAP + b, h = high[pz0 * W + px0]; let sunny = 1;
        for (let s = 1; s < 26; s++) { const u = Math.round(px0 + sx * s), v = Math.round(pz0 + sz * s); if (u < 0 || v < 0 || u >= W || v >= W) break; if (high[v * W + u] > h + rise * s + .05) { sunny = 0; break; } }
        for (let k = 0; k < 3; k++) light[k][pz0 * W + px0] = hue[k] * sunny;
      }
    });
    for (const l of light) for (let pass = 0; pass < 2; pass++) for (const step of [1, W]) { const from = l.slice(); for (let i = 0; i < W * W; i++) { let s = 0; for (let d = -2; d <= 2; d++) s += from[i + d * step] ?? 0; l[i] = s / 5; } }
    for (let i = 0; i < W * W; i++) { for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.min(255, light[k][i] * 255); out[i * 4 + 3] = 255; }
    this.bounce.needsUpdate = true;
  }

  // Breaking
  top(i: number) { const s = this.shown.get(i); return !s || s.wait > 0 || s.cell.use === 'road' ? 0 : isBuilding(s.cell.use) ? s.tall * F : .4; }
  private partsOf(i: number, c: Cell, tall = c.level) {
    const parts: Part[] = [];
    pieces(i, c, tall, this.city, (kind: Kind, x, y, z, sx, sy, sz, colour, turn = 0, seed = 0) => parts.push({ kind, x, y, z, sx, sy, sz, colour, turn, seed }));
    return parts;
  }
  /** Takes a plot out of the city and hands over its pieces. Things broken in one run share a number, and so one undo. */
  private take(i: number) {
    this.rubble.land(i);
    const s = this.shown.get(i), c = this.city.cells[i];
    if (!s || !c.use) return null;
    if (this.clock - this.lastBreak > 1.4 && !this.rubble.falls.length) this.wreck++;
    this.lastBreak = this.clock;
    const parts = this.partsOf(i, c, Math.max(.3, s.tall));
    this.shown.delete(i); this.city.crumble(i, this.wreck);
    return { parts, level: c.level, use: c.use };
  }
  private burst(i: number, x: number, z: number, power: number) {
    const it = this.take(i);
    if (!it) return;
    const [cx, cz] = xz(i);
    this.rubble.burst(it.parts, i, x, z, power);
    if (isBuilding(it.use)) { this.puff(px(cx), .3, px(cz), Math.min(9, 3 + it.level), '#e8d5bd', 1.1); this.sparks(px(cx), it.level * F * .5, px(cz), 5, 3); }
  }
  private tip(i: number, dx: number, dz: number, depth: number) {
    const it = this.take(i);
    if (!it) return;
    const [x, z] = xz(i);
    this.rubble.topple(it.parts, i, px(x), px(z), it.level, dx, dz, depth);
    this.puff(px(x), .1, px(z), 6, '#e8d5bd', .9);
  }
  private blast(x: number, z: number, r: number, power: number, pace: number, lean = 1.6) {
    for (const [i, s] of this.shown) {
      const [cx, cz] = xz(i), d = Math.hypot(px(cx) - x, px(cz) - z), tall = isBuilding(s.cell.use) && s.cell.level >= 5;
      if (d < r) this.due.push({ t: d * pace, cell: i, x, z, power: power * (1 - d / r * .45), tip: tall && d > r * .55 });
      else if (d < r + lean && tall && Math.random() < .45) this.due.push({ t: d * pace + .08, cell: i, x, z, power, tip: true });
      else if (d < r + 6 && s.wait <= 0) s.speed -= power * 1.3 * Math.max(0, 1 - (d - r) / 6);   // the rest just wobbles
    }
    this.rubble.kick(x, z, r + 1, power * .8);
    this.life.scatter(x, z, r, (c) => {
      const part = (y: number, sy: number, sz: number, colour: string): Part => ({ kind: 'box', x: c.x, y, z: c.z, sx: .16, sy, sz, colour, turn: c.a, seed: SKIN.gloss });
      this.rubble.burst([part(.12, .1, .32, c.colour), part(.2, .07, .16, '#2b2940')], -1, x, z, power * 1.3);
    });
  }
  smash(cell: number) {
    const [cx, cz] = xz(cell), x = px(cx), z = px(cz);
    this.blast(x, z, CFG.smash, 6.5, .03);
    this.waves.add(x, z, 3.4, .5, '#e9e0d0'); this.waves.add(x, z, 2.2, .35, '#d9b48f', .2);
    this.dustRing(x, z, 16, 5.5); this.sparks(x, .3, z, 18, 6); this.scenery.scorch(x, z, 1.4, .5); this.bump(.32);
  }
  /** How big a meteor is after charging for this many seconds. */
  size(charged: number) { const [a, b] = CFG.meteor, k = clamp(charged / CFG.charge, 0, 1); return a + (b - a) * k * k * (3 - 2 * k); }
  meteor(x: number, z: number, r: number) { if (this.meteors.length < 5) this.meteors.push({ x, z, r, t: 0 }); }
  private path(m: Meteor, t: number) { const up = 1 - t; return { x: m.x + up * 15, y: up * 24, z: m.z - up * 11 }; }
  private impact({ x, z, r }: Meteor) {
    this.blast(x, z, r, 6 + r * 1.6, .035, 2.6);
    this.waves.add(x, z, r * 2.6, .9, '#e9e0d0'); this.waves.add(x, z, r * 1.7, .6, '#ff9a4a', .3); this.waves.add(x, z, r * 3.6, 1.4, '#ffc58a', .16);
    this.dustRing(x, z, 34, 7 + r); this.sparks(x, .4, z, 70, 7 + r); this.scenery.scorch(x, z, r * 1.05, 1);
    for (let k = 0; k < 34; k++) {
      const a = Math.random() * 6.3, s = Math.random() * r * 1.6;
      this.fire.add({ x, y: .4, z, vx: Math.cos(a) * s, vy: 1 + Math.random() * r * 1.7, vz: Math.sin(a) * s, size: .8 + Math.random() * r * .4, grow: 1.6, colour: pick(['#ff6a1f', '#ffa53a', '#ff3d1a']), alpha: .75, life: .45 + Math.random() * .6, drag: 2.6 });
      this.dust.add({ x: x + rnd(.6), y: .5, z: z + rnd(.6), vx: Math.cos(a) * s * .5, vy: 1.6 + Math.random() * r * 1.1, vz: Math.sin(a) * s * .5, size: 1, grow: 1.5, colour: pick(['#5c4a55', '#7a6060', '#a88470']), alpha: .75, life: 1.6 + Math.random() * 1.6, drag: 1.5 });
    }
    this.flash.position.set(x, 2.2, z); this.flash.intensity = 60 + r * 45;
    this.bump(.35 + r * .17); if (!this.calm) this.slow = .55;
  }
  /** Moves the twister here, starting one if there is none. Null lets it blow out. */
  twist(at: { x: number; z: number } | null) {
    if (!at) { if (this.twister) this.twister.on = false; return; }
    if (!this.twister) this.twister = { x: at.x, z: at.z, tx: 0, tz: 0, on: true, power: 0 };
    Object.assign(this.twister, { tx: at.x, tz: at.z, on: true });
  }
  /** One wave from the middle that takes everything. */
  breakAll() {
    this.blast(0, 0, 30, 6, .085, 0);
    for (let k = 0; k < 4; k++) this.waves.add(0, 0, 17 + k * 2, 1.5 + k * .25, k % 2 ? '#ff9a4a' : '#e9e0d0', .15 + k * .1);
    this.dustRing(0, 0, 46, 13); this.sparks(0, 1, 0, 60, 9); this.scenery.scorch(0, 0, 14, .55); this.bump(.9);
  }
  /** Broken things that have come back into the city fly there from wherever their pieces lie. */
  mend(cells: number[]) {
    this.due = []; this.meteors = []; this.twister = null;
    const work = cells.filter((i) => this.city.cells[i].use && !this.shown.has(i)).map((cell) => ({ cell, parts: this.partsOf(cell, this.city.cells[cell]) }));
    work.forEach((w) => this.away.add(w.cell));
    this.rubble.mend(work); this.waves.add(0, 0, 15, 1.1, '#9fe8ff', .2);
  }

  // What the debris reports back
  home(i: number) {
    this.away.delete(i);
    const c = this.city.cells[i];
    if (!c.use) return;
    this.shown.set(i, { cell: c, tall: c.level, speed: isBuilding(c.use) ? -c.level * .9 : 0, wait: 0 }); this.version = -1;
    const [x, z] = xz(i); if (isBuilding(c.use)) this.sparks(px(x), c.level * F, px(z), 3, 1.6, '#a8ecff');
  }
  strike(i: number, dx: number, dz: number, depth: number) {
    const s = this.shown.get(i), [x, z] = xz(i);
    if (!s) return;
    this.bump(.12);
    // Dominoes, but each one is a little less likely to take the next with it.
    if (isBuilding(s.cell.use) && s.cell.level >= 4 && Math.random() < .86 ** depth) this.tip(i, dx + rnd(.35), dz + rnd(.35), depth);
    else this.burst(i, px(x) - dx, px(z) - dz, 3.5);
  }
  landed(p: THREE.Vector3, size: number, colour: string, hard: boolean) { this.puff(p.x, .15, p.z, hard ? 2 : 1, Math.random() < .3 ? colour : '#e3d0ba', size); if (hard && Math.random() < .3) this.sparks(p.x, .2, p.z, 2, 2.5); }
  splash(p: THREE.Vector3) { if (Math.random() < .5) this.waves.add(p.x, p.z, .9, .6, '#d9f6ff', -.1); for (let k = 0; k < 4; k++) this.dust.add({ x: p.x, y: -.1, z: p.z, vx: rnd(1), vy: 1.6 + Math.random() * 2, vz: rnd(1), size: .2, grow: .5, colour: '#e6faff', alpha: .8, life: .6, fall: 6 }); }
  crashed(p: THREE.Vector3, height: number) { this.dustRing(p.x, p.z, Math.min(18, 5 + height * 2), 2 + height * .5); this.bump(Math.min(.3, height * .05)); }

  // Dust and sparks
  private bump(by: number) { if (!this.calm) this.shake = Math.min(1.1, Math.max(this.shake, by)); if (this.phone && !this.calm && by > .3 && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(Math.round(by * 45)); }
  private puff(x: number, y: number, z: number, count: number, colour: string, size: number) {
    for (let k = 0; k < count; k++) this.dust.add({ x: x + rnd(.35), y, z: z + rnd(.35), vx: rnd(1.3), vy: .3 + Math.random() * .9, vz: rnd(1.3), size: size * (.4 + Math.random() * .4), grow: size * .9, colour, alpha: .55, life: .6 + Math.random() * .8, drag: 2.4 });
  }
  private dustRing(x: number, z: number, count: number, speed: number) {
    for (let k = 0; k < count; k++) { const a = k / count * 6.283 + rnd(.1), s = speed * (.75 + Math.random() * .4); this.dust.add({ x: x + Math.cos(a) * .4, y: .2, z: z + Math.sin(a) * .4, vx: Math.cos(a) * s, vy: .4 + Math.random() * .5, vz: Math.sin(a) * s, size: .5, grow: 1.5, colour: pick(['#ecd9c0', '#dcc3a8', '#f6ead6']), alpha: .6, life: .7 + Math.random() * .7, drag: 2.7 }); }
  }
  private sparks(x: number, y: number, z: number, count: number, speed: number, colour?: string) {
    for (let k = 0; k < count; k++) { const a = Math.random() * 6.3, s = speed * Math.random(); this.fire.add({ x, y, z, vx: Math.cos(a) * s, vy: Math.random() * speed, vz: Math.sin(a) * s, size: .1 + Math.random() * .14, grow: -.06, colour: colour ?? pick(['#ffb347', '#ffe08a', '#ff7a2f']), alpha: 1, life: .4 + Math.random() * .8, drag: .7, fall: 8 }); }
  }

  private events(dt: number) {
    for (let n = this.due.length - 1; n >= 0; n--) {
      const d = this.due[n];
      if ((d.t -= dt) > 0) continue;
      this.due[n] = this.due[this.due.length - 1]; this.due.pop();
      const [x, z] = xz(d.cell), dx = px(x) - d.x, dz = px(z) - d.z;
      if (d.tip) this.tip(d.cell, dx + rnd(.3), dz + rnd(.3), 0); else this.burst(d.cell, d.x, d.z, d.power);
    }
    this.rock.visible = false;
    for (const m of [...this.meteors]) {
      m.t += dt / CFG.fall;
      if (m.t >= 1) { this.meteors.splice(this.meteors.indexOf(m), 1); this.impact(m); continue; }
      const p = this.path(m, m.t), s = .22 + m.r * .15;
      this.rock.visible = true; this.rock.position.set(p.x, p.y, p.z); this.rock.scale.setScalar(s); this.rock.rotation.set(m.t * 9, m.t * 7, 0);
      this.flash.position.set(p.x, p.y, p.z); this.flash.intensity = Math.max(this.flash.intensity, 30);
      for (let k = 0; k < 5; k++) {
        const q = this.path(m, Math.max(0, m.t - k * .012));
        this.fire.add({ ...jog(q, s * .4), vy: .8, size: s * 2.2, grow: -s * 2, colour: pick(['#ff7a24', '#ffb84d', '#ff4a1a']), alpha: .8, life: .3 + Math.random() * .25 });
        if (k < 2) this.dust.add({ ...jog(q, s * .5), vy: .4, size: s * 1.6, grow: 1.3, colour: '#6a5660', alpha: .5, life: 1.1 });
      }
    }
    const t = this.twister;
    if (t) {
      t.power = clamp(t.power + (t.on ? dt * 2.5 : -dt * 1.4), 0, 1);
      const k = 1 - Math.exp(-dt * 5); t.x += (t.tx - t.x) * k; t.z += (t.tz - t.z) * k;
      this.rubble.wind = t.power > .25 ? t : null;
      if (t.on && t.power > .6) {
        for (const i of [...this.shown.keys()]) { const [x, z] = xz(i), dx = px(x) - t.x, dz = px(z) - t.z; if (dx * dx + dz * dz < CFG.twister ** 2) this.burst(i, t.x, t.z, 3); else if (dx * dx + dz * dz < 9) { const s = this.shown.get(i)!; if (isBuilding(s.cell.use) && s.wait <= 0) s.speed += rnd(1) * dt * 40; } }
        this.bump(.07); if (Math.random() < .4) this.puff(t.x, .1, t.z, 2, '#d9c6b4', 1);
      }
      if (!t.on && !t.power) { this.twister = null; this.rubble.wind = null; }
    } else this.rubble.wind = null;
    this.flash.intensity *= Math.exp(-dt * 5);
  }

  frame(now: number) {
    const gap = now - (this.last || now), real = Math.min(gap / 1000, .1);
    this.last = now;
    this.slow = Math.max(0, this.slow - real);
    const dt = real * (this.slow > 0 ? .22 + .78 * (1 - Math.min(1, this.slow / .4)) : 1);
    this.clock += dt;
    this.events(dt); this.rubble.step(dt);
    const moving = this.grow(dt), changed = this.version !== this.city.version;
    if (changed || moving) { this.version = this.city.version; this.redraw(); }
    KINDS.forEach((k) => this.loose[k].start());
    this.rubble.draw(this.loose);
    const emit = (kind: Kind, x: number, y: number, z: number, sx: number, sy: number, sz: number, colour: string, turn = 0, seed = 0) => this.loose[kind].add(x, y, z, sx, sy, sz, colour, turn, seed), away = this.far * this.fit;
    this.life.step(dt, emit, away); const beacons = this.life.cranes(emit, this.phone ? 1 : 3); this.tufts.mesh.visible = away < CFG.detail;
    KINDS.forEach((k) => this.loose[k].done());

    this.scenery.haze(this.far * this.fit); const relight = this.scenery.step(real), night = this.night.value;
    this.scenery.sunUp(this.sunUp.value);
    // The reflected light is baked again only after a change, and no more than four times a second.
    if ((this.sunBaked !== this.scenery.sunVersion || this.cityBaked !== this.city.version) && now - this.lastBake > 250) { this.lastBake = now; this.sunBaked = this.scenery.sunVersion; this.cityBaked = this.city.version; this.bake(); }
    this.dust.light.value.copy(this.scenery.light); this.waves.step(dt);
    this.dust.step(dt, (write) => {
      this.scenery.drawClouds!(write);
      const t = this.twister;
      if (t) for (let k = 0; k < (this.rich && !this.phone ? 340 : 170); k++) {
        const h = ((k * .618 + this.clock * .22) % 1) ** .9 * 9, a = k * 2.4 + this.clock * (9 - h * .5), r = (.12 + (h / 9) ** 1.7 * 1.9 + (k % 5) * .05) * (.4 + t.power * .6), sway = Math.sin(this.clock * 2.2 + h * .6) * h * .1;
        write(t.x + Math.cos(a) * r + sway, .15 + h, t.z + Math.sin(a) * r, .35 + h * .12, tint(k % 3 ? '#d8c8d6' : '#8a7896'), t.power * (.62 - h * .045), a);
      }
    });
    this.fire.step(dt, (write) => {
      if (night < .3) return;
      for (const i of this.lamps) { const [x, z] = xz(i); write(px(x) + .33, .455, px(z) + .37, .2, tint('#ffc890'), night * .9); }
      for (const c of this.life.cars) { const dx = Math.sin(c.a), dz = Math.cos(c.a); write(c.x + dx * .2, .07, c.z + dz * .2, .13, tint('#fff0d6'), night * .7); write(c.x - dx * .17, .07, c.z - dz * .17, .09, tint('#c8301f'), night * .8); }
      for (const [x, y, z] of beacons) write(x, y, z, .16, tint('#ff3a24'), night * (.35 + .65 * Math.max(0, Math.sin(this.clock * 2.4))));
    });

    this.clearRoofs(real);
    const busy = changed || moving || relight || this.rubble.busy || this.rubble.flights.length > 0;
    if (now - this.lastShadow > (busy ? (this.rich && !this.phone ? 0 : 60) : 140)) { this.lastShadow = now; this.gl.shadowMap.needsUpdate = true; }
    if (this.shake > .004) {
      this.shake *= Math.exp(-real * 5.5);
      const s = this.shake * this.far * .016; this.camera.position.x += rnd(s); this.camera.position.y += rnd(s); this.camera.position.z += rnd(s); this.camera.updateMatrixWorld();
    }
    if (this.lens) this.lens.uniforms.corners.value = this.corners?.enabled ? 1 : 0;
    this.gl.info.reset(); this.clockGpu.begin();
    if (this.composer && this.glow) this.composer.render(); else this.gl.render(this.scene, this.camera);
    this.clockGpu.end();
    this.aim();
    if (this.rich) this.adapt(gap);
  }
  /**
   * Draws less if the picture cannot keep up: the soft corner shadows go first, then the glow on a phone, then sharpness.
   * A slow picture is not always the graphics card's fault: some screens and power settings only show 30 a second. Where the
   * browser lets the card be timed, that settles it. Elsewhere, everything goes back if none of it helped.
   */
  private adapt(gap: number) {
    const g = this.gaps;
    if (g.done || gap <= 0 || gap > 200 || document.hidden) return;
    g.sum += gap;
    if (++g.n < 90) return;
    const mean = g.sum / g.n, { ms } = this.clockGpu; g.sum = g.n = 0;
    if (mean < CFG.slow) { g.first = null; return; }
    if (ms !== null && ms < mean * .8) return;
    g.first ??= { mean, ratio: this.ratio, glow: this.glow, corners: !!this.corners?.enabled };
    if (this.corners?.enabled) this.corners.enabled = false; else if (this.phone && this.glow) this.glow = false; else if (this.ratio * .8 >= .7) this.ratio *= .8;
    else {
      const { first } = g; g.done = true;
      if (mean > first.mean * .93) { this.ratio = first.ratio; this.glow = first.glow; if (this.corners) this.corners.enabled = first.corners; }
    }
    this.resize();
  }

  /** For the debug panel and testing. */
  load() { const { calls, triangles } = this.gl.info.render; return { calls, triangles, bits: this.rubble.bits.length, falling: this.rubble.falls.length, ratio: this.ratio, glow: !!this.composer && this.glow, corners: !!this.composer && this.glow && !!this.corners?.enabled, gpu: this.clockGpu.text }; }

  dispose() {
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat() as THREE.MeshLambertMaterial[]) { m.map?.dispose(); m.emissiveMap?.dispose(); (m as unknown as THREE.ShaderMaterial).uniforms?.map?.value?.dispose?.(); m.dispose(); }
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    this.composer?.passes.forEach((p) => p.dispose()); this.composer?.dispose(); this.look.dispose(); this.around.dispose(); this.bounce.dispose(); this.scenery.dispose();
    this.scenery.sun.shadow.map?.dispose();
    this.gl.dispose();
  }
}

const V = new THREE.Vector3();
/** How much light each kind of ground sends back, by colour. */
const HUES = { wall: [.62, .53, .42], road: [.24, .23, .22], lawn: [.2, .24, .1], water: [.05, .07, .07] };
const plotLand = (i: number) => GROUND[i] === 'land';
const jog = (p: { x: number; y: number; z: number }, by: number) => ({ x: p.x + rnd(by), y: p.y + rnd(by), z: p.z + rnd(by) });
/** A soft dark patch, so buildings sit on the ground instead of floating above it. */
function blot() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, f = g.createRadialGradient(32, 32, 12, 32, 32, 32); f.addColorStop(0, '#15130f5c'); f.addColorStop(1, '#15130f00');
  g.fillStyle = f; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** The camera's own character: a shallow focus that makes the city read as a model, a little contrast, darker corners. */
const LENS = {
  uniforms: { tDiffuse: { value: null }, dark: { value: null }, corners: { value: 0 }, size: { value: new THREE.Vector2(1, 1) } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D tDiffuse, dark; uniform float corners; varying vec2 vUv; void main() { vec2 px = 1. / vec2(textureSize(tDiffuse, 0)); vec3 c = texture2D(tDiffuse, vUv).rgb;
    float soft = smoothstep(.27, .52, abs(vUv.y - .5)) * 3.2; if (soft > .05) { vec3 s = c; for (int i = 0; i < 12; i++) { float a = float(i) * 2.399, r = sqrt((float(i) + .5) / 12.) * soft; s += texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * r * px).rgb; } c = s / 13.; }
    // Sunlit surfaces lose less: this stands in for missing sky light, not for shadow.
    if (corners > .5) c *= mix(pow(texture2D(dark, vUv).r, .7), 1., smoothstep(.45, 1., dot(c, vec3(.2126, .7152, .0722))) * .6);
    c = mix(c, c * c * (3. - 2. * c), .42); float g = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(g), c, 1.12);
    vec2 v = vUv - .5; c *= 1. - dot(v, v) * .42; gl_FragColor = vec4(c, 1.); }`,
};
