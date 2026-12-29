import * as THREE from 'three';
import { clamp, type Pt } from '../tracking/types';
import { chance, GROUND, N, sides, xz, type City } from './city';
import type { Tool } from './builder';

/** Values worth tuning. */
const CFG = {
  floor: .34,        // height of one storey, in plots
  day: 150,          // seconds for a full day
  cars: 70,          // most cars at once
  shadowGap: 400,    // ms between shadow updates when nothing is being built
  near: 9, far: 46,  // camera distance limits
};
const HALF = N / 2;
const C = {
  land: ['#7fae7a', '#76a573', '#89b683'], soil: '#7a4a3c', deep: '#4a2c33', water: '#2f86b5',
  road: '#38364a', dash: '#f3d9a4', pier: '#c9b79c', lawn: '#9bcf6e',
  leaf: ['#2f7d5b', '#3f9263', '#d98a3a'], trunk: '#6b4636',
  home: ['#f7e8d3', '#f2c9a0', '#e98f6f', '#d9e2dc', '#f4d06f'], roof: ['#c8452f', '#2e5fa3', '#8a3550'],
  shop: ['#a9c9d8', '#5f9fb8', '#e7edf0', '#7fb7a6'], awning: ['#ffb52e', '#e0502f', '#2fb3a4'], idle: '#8f8a95',
  car: ['#ffb52e', '#f6ebdf', '#e0502f', '#4fd0d9', '#2b2940'],
};
const MARK: Record<Tool, string> = { road: '#fff3d6', home: '#ff9a6b', shop: '#6fe3ff', park: '#b9ff7a', clear: '#ff3b3b' };
const TINTS = new Map<string, THREE.Color>();
const tint = (hex: string) => { let c = TINTS.get(hex); if (!c) TINTS.set(hex, c = new THREE.Color(hex)); return c; };
const oneOf = <T,>(list: T[], i: number, salt: number) => list[Math.floor(chance(i, salt) * list.length)];
const px = (x: number) => x - HALF + .5;

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

/** Many copies of one shape in a single draw call. Refill it with start(), add() and done(). */
class Batch {
  mesh: THREE.InstancedMesh;
  private n = 0;
  constructor(shape: THREE.BufferGeometry, material: THREE.Material, private most: number, parent: THREE.Object3D, cast = true) {
    this.mesh = new THREE.InstancedMesh(shape, material, most);
    this.mesh.setColorAt(0, tint('#ffffff'));
    this.mesh.count = 0; this.mesh.castShadow = cast; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    parent.add(this.mesh);
  }
  start() { this.n = 0; return this; }
  add(x: number, y: number, z: number, sx: number, sy: number, sz: number, colour: string, turn = 0) {
    if (this.n >= this.most) return;
    M.compose(P.set(x, y, z), Q.setFromAxisAngle(UP, turn), S.set(sx, sy, sz));
    this.mesh.setMatrixAt(this.n, M); this.mesh.setColorAt(this.n++, tint(colour));
  }
  done() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true; }
}

/** One storey: a wall with windows, and a matching picture of which windows are lit. */
function storey(wide: boolean) {
  const paint = (draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 64;
    draw(c.getContext('2d')!);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  };
  const windows = wide ? [[8, 14, 112, 34]] : [[14, 14, 20, 32], [54, 14, 20, 32], [94, 14, 20, 32]];
  const map = paint((g) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 64);
    g.fillStyle = '#d8d2cc'; g.fillRect(0, 58, 128, 6);
    g.fillStyle = '#3c4a66'; windows.forEach(([x, y, w, h]) => g.fillRect(x, y, w, h));
    if (wide) { g.fillStyle = '#fff'; for (const x of [35, 63, 91]) g.fillRect(x, 14, 3, 34); }
  });
  const emissiveMap = paint((g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 128, 64);
    if (wide) { g.fillStyle = '#bfefff'; g.fillRect(8, 14, 27, 34); g.fillRect(66, 14, 25, 34); g.fillRect(94, 14, 26, 34); }
    else { g.fillStyle = '#ffc56b'; g.fillRect(14, 14, 20, 32); g.fillRect(94, 14, 20, 32); }
  });
  return new THREE.MeshLambertMaterial({ map, emissiveMap, emissive: '#ffffff', emissiveIntensity: 0 });
}
/** A unit box standing on the ground, with plain wall colour on its top and bottom. */
function block() {
  const g = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), uv = g.attributes.uv;
  for (let i = 8; i < 16; i++) uv.setXY(i, .02, .95);
  return g;
}

type Shown = { use: 'home' | 'shop'; tall: number };
type Car = { from: number; to: number; t: number; speed: number; colour: string };
export type Place = { x: number; z: number; far: number; turn: number; tilt: number };
export type Held = { ground: THREE.Vector3; target: THREE.Vector3; far: number; turn: number };

export class World {
  private gl: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, .5, 160);
  private target = new THREE.Vector3(0, 0, 1.6);
  private far = 39; private turn = .3; private tilt = .74;
  private ray = new THREE.Raycaster();
  private sun = new THREE.DirectionalLight('#fff', 3);
  private sky = new THREE.HemisphereLight('#cfeef5', '#6a5148', 1.6);
  private lit: THREE.MeshLambertMaterial[];
  private b: Record<'home' | 'shop' | 'idle' | 'roof' | 'box' | 'flat' | 'crown' | 'trunk' | 'car', Batch>;
  private rings: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private shown = new Map<number, Shown>();
  private cars: Car[] = [];
  private version = -1; private lastShadow = 0; private last = 0; private lastSky = 0;
  private started = performance.now();
  private seeThrough = false;

  constructor(private canvas: HTMLCanvasElement, private city: City, private sharpness: number) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = THREE.PCFShadowMap; this.gl.shadowMap.autoUpdate = false;
    const { scene, sun } = this;
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = .03;
    Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 90 });
    scene.add(sun, sun.target, this.sky);

    const plain = new THREE.MeshLambertMaterial(), home = storey(false), shop = storey(true);
    this.lit = [home, shop];
    const cube = block(), leafy = new THREE.ConeGeometry(.5, 1, 6).translate(0, .5, 0);
    this.b = {
      home: new Batch(cube, home, 6000, scene), shop: new Batch(cube, shop, 6000, scene), idle: new Batch(cube, plain, 3000, scene),
      roof: new Batch(new THREE.ConeGeometry(.7071, 1, 4).rotateY(Math.PI / 4).translate(0, .5, 0), plain, N * N, scene),
      box: new Batch(cube, plain, 4000, scene), flat: new Batch(cube, plain, 4000, scene, false),
      crown: new Batch(leafy, plain, 3000, scene), trunk: new Batch(cube, plain, 3000, scene, false), car: new Batch(cube, plain, CFG.cars * 2, scene),
    };
    this.island(cube, plain);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.RingGeometry(.56, .7, 4).rotateZ(Math.PI / 4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: .95, depthTest: false }));
      m.renderOrder = 5; m.visible = false; this.rings.push(m); scene.add(m);
    }
    city.cells.forEach((c, i) => { if (c.use === 'home' || c.use === 'shop') this.shown.set(i, { use: c.use, tall: c.level }); });
    this.resize(); this.aim(); this.light(performance.now());
  }

  private island(cube: THREE.BufferGeometry, plain: THREE.Material) {
    const ground = new Batch(cube, plain, N * N * 3, this.scene, false).start();
    const sea = new Batch(cube, new THREE.MeshLambertMaterial({ emissive: '#0c3a55', emissiveIntensity: .35 }), N * N, this.scene, false).start();
    GROUND.forEach((g, i) => {
      if (g === 'none') return;
      const [x, z] = xz(i), depth = 1 + chance(i, 3) * .5, edge = Math.max(0, 11 - Math.hypot(px(x), px(z))) * .22;
      if (g === 'land') { ground.add(px(x), -.3, px(z), 1, .3, 1, oneOf(C.land, i, 1)); ground.add(px(x), -.3 - depth, px(z), 1, depth, 1, C.soil); }
      else { sea.add(px(x), -.42, px(z), 1, .24, 1, C.water); ground.add(px(x), -.3 - depth, px(z), 1, depth - .12, 1, C.soil); }
      ground.add(px(x), -.3 - depth - edge, px(z), 1, edge + .01, 1, C.deep);
    });
    ground.done(); sea.done();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.gl.setPixelRatio(Math.min(devicePixelRatio || 1, this.sharpness));
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.aim();
  }
  private aim() {
    const c = Math.cos(this.tilt), fit = Math.max(1, 1.25 / this.camera.aspect), d = this.far * fit;
    this.camera.position.set(
      this.target.x + Math.sin(this.turn) * c * d, this.target.y + Math.sin(this.tilt) * d, this.target.z + Math.cos(this.turn) * c * d);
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
    this.far = clamp(h.far * scale, CFG.near, CFG.far); this.turn = h.turn + turn;
    this.target.copy(h.target); this.aim();
    this.target.add(h.ground).sub(this.groundAt(p));
    this.keep();
  }
  private keep() { this.target.set(clamp(this.target.x, -HALF, HALF), 0, clamp(this.target.z, -HALF, HALF)); this.aim(); }
  orbit(dx: number, dy: number) { this.turn -= dx * .006; this.tilt = clamp(this.tilt + dy * .004, .35, 1.35); this.aim(); }
  zoom(by: number, p: Pt) { const h = this.hold(p); this.carry(h, p, by, 0); }

  get place(): Place { return { x: this.target.x, z: this.target.z, far: this.far, turn: this.turn, tilt: this.tilt }; }
  set place(p: Place) {
    this.far = clamp(p.far, CFG.near, CFG.far); this.turn = p.turn; this.tilt = clamp(p.tilt, .35, 1.35);
    this.target.set(p.x, 0, p.z); this.keep();
  }
  /** With the sky off, whatever is behind the canvas shows through: the live camera. */
  set clear(on: boolean) { this.seeThrough = on; this.light(performance.now()); }
  /** Moves a building at once, instead of letting one shrink and another grow. */
  shift(from: number, to: number) { const s = this.shown.get(from); if (s && from !== to) { this.shown.delete(from); this.shown.set(to, s); } }

  /** The plot under a point on screen, or -1. Buildings count as in the way unless `through` is set. */
  pick(p: Pt, through: boolean): number {
    const g = this.groundAt(p), { origin: o, direction: d } = this.ray.ray;
    const plot = (x: number, z: number) => {
      const cx = Math.floor(x + HALF), cz = Math.floor(z + HALF);
      return cx < 0 || cz < 0 || cx >= N || cz >= N || GROUND[cz * N + cx] === 'none' ? -1 : cz * N + cx;
    };
    if (!through && d.y < 0) {
      const top = 17 * CFG.floor;
      for (let t = Math.max(0, (o.y - top) / -d.y); t < o.y / -d.y; t += .12) {
        const i = plot(o.x + d.x * t, o.z + d.z * t), s = i >= 0 ? this.shown.get(i) : undefined;
        if (s && o.y + d.y * t < s.tall * CFG.floor) return i;
      }
    }
    return plot(g.x, g.z);
  }
  /** Where a building's roof is on screen, for its label. */
  above(i: number): Pt {
    const [x, z] = xz(i), v = new THREE.Vector3(px(x), (this.shown.get(i)?.tall ?? 0) * CFG.floor + .8, px(z)).project(this.camera);
    return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
  }

  mark(marks: { cell: number; tool: Tool; bad?: boolean }[]) {
    this.rings.forEach((r, n) => {
      const m = marks[n];
      r.visible = !!m;
      if (!m) return;
      const [x, z] = xz(m.cell);
      r.position.set(px(x), .06, px(z)); r.material.color.set(m.bad ? MARK.clear : MARK[m.tool]);
    });
  }

  // Redrawing
  private grow(dt: number): boolean {
    let moving = false;
    this.city.cells.forEach((c, i) => {
      const want = c.use === 'home' || c.use === 'shop' ? c.level : 0;
      let s = this.shown.get(i);
      if (!s && !want) return;
      if (!s) this.shown.set(i, s = { use: c.use as Shown['use'], tall: 0 });
      if (want) s.use = c.use as Shown['use'];
      if (s.tall === want) return;
      moving = true;
      s.tall += (want - s.tall) * (1 - Math.exp(-dt * 13));
      if (Math.abs(want - s.tall) < .02) s.tall = want;
      if (!s.tall) this.shown.delete(i);
    });
    return moving;
  }

  private buildings() {
    const { home, shop, idle, roof, box } = this.b;
    [home, shop, idle, roof, box].forEach((b) => b.start());
    for (const [i, s] of this.shown) {
      const [cx, cz] = xz(i), x = px(cx), z = px(cz), live = this.city.joined(i), isHome = s.use === 'home', low = isHome && s.tall <= 2.5;
      const wall = live ? oneOf(isHome ? C.home : C.shop, i, 5) : C.idle, into = live ? (isHome ? home : shop) : idle;
      const wide = (f: number) => (isHome ? (f >= 10 ? .46 : f >= 5 ? .62 : .78) : f >= 8 ? .6 : .84);
      const turn = Math.floor(chance(i, 7) * 4) * Math.PI / 2, F = CFG.floor;
      for (let f = 0; f < s.tall; f++) {
        const part = Math.min(1, s.tall - f), w = wide(f);
        into.add(x, f * F, z, w, F * part, w, wall, turn + (f % 2) * Math.PI);
        if (f && w < wide(f - 1)) box.add(x, f * F, z, wide(f - 1), .04, wide(f - 1), live ? C.lawn : C.idle);
      }
      const top = s.tall * F, w = wide(Math.ceil(s.tall) - 1), cap = live ? oneOf(isHome ? C.roof : C.awning, i, 9) : C.idle;
      if (low) roof.add(x, top, z, w * 1.12, .34, w * 1.12, cap);
      else {
        box.add(x, top, z, w * 1.04, .06, w * 1.04, cap);
        box.add(x + w * .16, top + .06, z - w * .14, w * .34, .14, w * .3, live ? C.pier : C.idle);
        if (s.tall > 9) box.add(x - w * .2, top + .06, z + w * .2, .04, .7, .04, cap);
      }
      if (!isHome && s.tall > .8) box.add(x, F * .72, z, .95, .05, .95, cap);
    }
    [home, shop, idle, roof, box].forEach((b) => b.done());
  }

  private ground() {
    const { flat, crown, trunk } = this.b;
    [flat, crown, trunk].forEach((b) => b.start());
    this.city.cells.forEach((c, i) => {
      const [cx, cz] = xz(i), x = px(cx), z = px(cz);
      if (c.use === 'road') {
        const wet = GROUND[i] === 'water', y = .035;
        flat.add(x, wet ? -.06 : 0, z, 1, wet ? .06 + y : y, 1, C.road);
        if (wet) flat.add(x, -.4, z, .3, .34, .3, C.pier);
        for (const n of sides(i)) if (this.city.cells[n].use === 'road') {
          const [nx, nz] = xz(n), dx = nx - cx, dz = nz - cz;
          flat.add(x + dx * .3, y, z + dz * .3, dx ? .26 : .05, .012, dz ? .26 : .05, C.dash);
        }
      }
      if (c.use === 'park') flat.add(x, 0, z, 1, .05, 1, C.lawn);
      const count = c.use === 'park' ? 3 : !c.use && GROUND[i] === 'land' && chance(i, 11) > .84 ? 1 : 0;
      for (let k = 0; k < count; k++) {
        const ox = (chance(i, 13 + k) - .5) * .7, oz = (chance(i, 23 + k) - .5) * .7, h = .5 + chance(i, 33 + k) * .45;
        const leaf = chance(i, 43 + k) > .88 ? C.leaf[2] : C.leaf[k % 2];
        trunk.add(x + ox, 0, z + oz, .07, .2, .07, C.trunk);
        crown.add(x + ox, .16, z + oz, .46, h, .46, leaf, chance(i, 53 + k) * 3);
        crown.add(x + ox, .16 + h * .42, z + oz, .33, h * .8, .33, leaf, chance(i, 63 + k) * 3);
      }
    });
    [flat, crown, trunk].forEach((b) => b.done());
  }

  private traffic(dt: number) {
    const road = (i: number) => this.city.cells[i]?.use === 'road';
    this.cars = this.cars.filter((c) => road(c.from) && road(c.to));
    const want = Math.min(CFG.cars, Math.ceil(this.city.people / 14));
    if (this.cars.length > want) this.cars.length = want;
    else if (this.cars.length < want && Math.random() < dt * 6) {
      const roads = this.city.cells.flatMap((c, i) => (c.use === 'road' ? [i] : [])), from = roads[Math.floor(Math.random() * roads.length)];
      const next = from === undefined ? [] : sides(from).filter(road);
      if (next.length) this.cars.push({ from, to: next[Math.floor(Math.random() * next.length)], t: 0, speed: 1.1 + Math.random() * .9, colour: C.car[Math.floor(Math.random() * C.car.length)] });
    }
    const car = this.b.car.start();
    for (const c of this.cars) {
      c.t += dt * c.speed;
      if (c.t >= 1) {
        const on = sides(c.to).filter((n) => road(n) && n !== c.from), from = c.from;
        c.from = c.to; c.to = on.length ? on[Math.floor(Math.random() * on.length)] : from; c.t %= 1;
      }
      const [ax, az] = xz(c.from), [bx, bz] = xz(c.to), dx = bx - ax, dz = bz - az;
      // Traffic keeps to the left.
      const x = px(ax) + dx * c.t + dz * .2, z = px(az) + dz * c.t - dx * .2, turn = Math.atan2(dx, dz);
      car.add(x, .06, z, .15, .1, .3, c.colour, turn);
      car.add(x - dx * .02, .15, z - dz * .02, .13, .07, .15, '#2b2940', turn);
    }
    car.done();
  }

  private light(now: number) {
    // Starts mid-morning. Night is kept short and bright enough to build in.
    const day = ((now - this.started) / 1000 / CFG.day + .14) % 1, a = day * Math.PI * 2, height = Math.sin(a) + .35;
    const light = clamp(height * 1.6, 0, 1), glow = clamp(1 - Math.abs(height) * 2.6, 0, 1), night = 1 - light;
    this.sun.position.set(Math.cos(a) * 26, 12 + Math.max(height, 0) * 22, 14);
    this.sun.color.set('#fff1d8').lerp(tint('#ff7a45'), glow * .8).lerp(tint('#8fa4ff'), night * .85);
    this.sun.intensity = 1.3 + light * 1.7;
    this.sky.intensity = 1.6; this.sky.color.set('#d3f1f5').lerp(tint('#8f97f0'), night);
    this.lit[0].emissiveIntensity = night * 1.15; this.lit[1].emissiveIntensity = .08 + night * .6;
    if (this.seeThrough) { this.canvas.style.background = 'none'; return; }
    const mix = (from: string, to: string, warm: string) => `#${new THREE.Color(from).lerp(tint(to), night).lerp(tint(warm), glow * .55).getHexString()}`;
    this.canvas.style.background = `linear-gradient(${mix('#2b7f8c', '#14122e', '#5b2f63')}, ${mix('#7cc0b4', '#3a2350', '#e0704a')})`;
  }

  frame(now: number) {
    const dt = Math.min((now - (this.last || now)) / 1000, .1);
    this.last = now;
    const changed = this.version !== this.city.version, moving = this.grow(dt);
    if (changed) { this.version = this.city.version; this.ground(); }
    if (changed || moving) this.buildings();
    this.traffic(dt);
    if (now - this.lastSky > 200) { this.lastSky = now; this.light(now); }
    if (now - this.lastShadow > (changed || moving ? 45 : CFG.shadowGap)) { this.lastShadow = now; this.gl.shadowMap.needsUpdate = true; }
    this.gl.render(this.scene, this.camera);
  }

  /** Used in testing: how much is drawn, and where a plot is on screen. */
  load() { return { ...this.gl.info.render }; }
  spot(x: number, z: number): Pt { const v = new THREE.Vector3(px(x), 0, px(z)).project(this.camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; }

  dispose() {
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat() as THREE.MeshLambertMaterial[]) { m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose(); }
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    this.sun.shadow.map?.dispose();
    this.gl.dispose();
  }
}
