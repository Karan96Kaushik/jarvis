import * as THREE from 'three';
import { Puffs, Rings } from '../palmstead/effects';
import { Batch } from '../palmstead/shapes';
import type { Quality } from '../quality';
import type { Pt } from '../tracking/types';
import { Lens } from '../wrecklight/lens';
import { air, dial, LOOKS, sea, shaft, sky, type Look } from './air';
import { BREEDS, type Beast, type V } from './beasts';
import { CFG as RULES, type Anchor, type Flight, type Happening } from './flight';
import type { Sky } from './hunts';
import * as model from './models';
import type { Eye } from './reins';

/** Values worth tuning. */
const CFG = { fov: 60, wide: 16, back: 10.5, above: 3.4, berth: 6, slow: 21, slowCamera: 42, rope: 16, gulls: 36, streaks: 46 };
const V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3(), V4 = new THREE.Vector3(), Q1 = new THREE.Quaternion(), S1 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), FACE = new THREE.Vector3(0, 0, 1), M1 = new THREE.Matrix4();
const rnd = (n: number) => (Math.random() - .5) * 2 * n, clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const set = (o: THREE.Vector3, p: V) => o.set(p.x, p.y, p.z);
const GOLD = '#ffc94d', CORAL = '#ff6a4d', CREAM = '#fff1d6';
/** Everything drawn for one beast. */
type Puppet = { beast: Beast; root: THREE.Group; parts: THREE.Object3D[]; bones: THREE.Mesh[]; knees: THREE.Mesh[]; feet: THREE.Mesh[]; bolts: { head: THREE.Mesh; lid: THREE.Mesh; shut: number; spin: number }[]; lamp: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; glow: THREE.PointLight; shafts: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[]; beam: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; bell: THREE.Mesh | null; swing: number };
type Loose = { mesh: THREE.Object3D; v: THREE.Vector3; w: THREE.Vector3; life: number };

export class Scene implements Eye {
  private gl: THREE.WebGLRenderer; private scene = new THREE.Scene(); private camera = new THREE.PerspectiveCamera(CFG.fov, 1, .3, 900); private lens: Lens; private air = air(); private me = { value: new THREE.Vector3() }; private spill = { value: new THREE.Vector4() };
  private sun = new THREE.DirectionalLight('#fff', 3); private soft = new THREE.HemisphereLight('#fff', '#555', 1); private fog = new THREE.FogExp2('#fff', .004); private rock: THREE.MeshStandardMaterial; private paint: THREE.MeshStandardMaterial; private dome: THREE.Mesh; private cloud: THREE.Mesh; private look: Look = LOOKS.dusk;
  private puffs: Puffs; private glow: Puffs; private rings: Rings; private ropes: Batch; private kites: Batch; private gulls: Batch[]; private streaks: Batch; private flares: Batch; private puppets: Puppet[] = []; private dials: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = []; private loose: Loose[] = [];
  private man = new THREE.Group(); private limbs: { arms: THREE.Mesh[]; legs: THREE.Mesh[]; head: THREE.Mesh }; private scarf: { at: THREE.Vector3[]; mesh: THREE.Mesh<THREE.BufferGeometry> }; private shapes = new Map<string, THREE.BufferGeometry>(); private lanterns: THREE.Vector3[];
  private yaw = 0; private pitch = 0; private roll = 0; private zoom = 0; private room = CFG.back; private trauma = 0; private slowed = 0; private rush = 0; private won = 0; private ratio: number; private level: number; private gaps = { sum: 0, n: 0, done: false, first: null as { mean: number; ratio: number; level: number } | null }; private calm = matchMedia('(prefers-reduced-motion: reduce)').matches; private flight: Flight; private seeing: boolean; private phone: boolean; private gust: THREE.Vector3[]; private fresh = true;
  stale = true;
  /** Hides the rings, for menus. */
  hush = false;

  constructor(canvas: HTMLCanvasElement, flight: Flight, seeing: boolean, phone: boolean, quality: Quality = 'auto') {
    this.flight = flight; this.seeing = seeing; this.phone = phone; this.gaps.done = quality === 'best'; const { scene } = this, plain = phone || seeing;
    this.gl = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: false, powerPreference: 'high-performance' }); this.gl.toneMapping = THREE.NoToneMapping; this.gl.info.autoReset = false; this.gl.shadowMap.enabled = true;
    this.ratio = Math.min(devicePixelRatio || 1, seeing ? 1 : phone ? 1.25 : 1.5); this.level = plain ? 1 : 2; this.lens = new Lens(this.gl, plain ? 2 : 4); const u = this.lens.set; u.me.value.set(0, -999, 0); u.split.value = .06; u.ink.value = plain ? .8 : 1; u.fold.value.set(1, 1, this.camera.near, this.camera.far);
    this.camera.rotation.order = 'YXZ'; scene.fog = this.fog;
    const { sun } = this; sun.castShadow = true; sun.shadow.mapSize.setScalar(plain ? 1024 : 2048); Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 1, far: 330 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .12; scene.add(sun, sun.target, this.soft);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 20), sky(this.air)); this.dome.frustumCulled = false; this.dome.renderOrder = -10; const fine = phone ? 90 : 150; this.cloud = new THREE.Mesh(new THREE.PlaneGeometry(1100, 1100, fine, fine).rotateX(-Math.PI / 2), sea(this.air, this.me, this.spill)); this.cloud.frustumCulled = false; scene.add(this.dome, this.cloud);

    this.rock = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, flatShading: true }); this.paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72 });
    const land = new THREE.Mesh(model.stacks(flight.posts), this.rock); land.castShadow = land.receiveShadow = true; scene.add(land); this.lanterns = flight.posts.slice(1).map(model.lantern);   // none on the first, where you start
    const bright = (c: string, k: number, more = {}) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), ...more });
    this.ropes = new Batch(new THREE.CylinderGeometry(1, 1, 1, 5, 1, true), bright('#ffffff', 1.25, { fog: false }), 2 * CFG.rope + 4, scene, false); this.kites = new Batch(model.kite(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, side: THREE.DoubleSide, emissive: '#ffffff', emissiveIntensity: .12 }), RULES.kites, scene);
    this.gulls = [.55, -.35].map((up) => new Batch(model.gull(up), new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: '#ffffff', emissiveIntensity: .2 }), CFG.gulls, scene, false)); this.streaks = new Batch(new THREE.BoxGeometry(1, 1, 1), bright('#ffffff', 1.1, { transparent: true, opacity: .32, fog: false, depthWrite: false }), CFG.streaks, scene, false); this.flares = new Batch(new THREE.IcosahedronGeometry(1, 1), bright('#ff5a3c', 3.4), 10, scene, false);
    this.puffs = new Puffs(phone ? 150 : 320, false, scene); this.glow = new Puffs(phone ? 220 : 460, true, scene); this.rings = new Rings(scene); this.gust = Array.from({ length: CFG.streaks }, () => new THREE.Vector3(rnd(26), rnd(16), rnd(40)));
    for (let i = 0; i < 12; i++) { const d = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), dial()); d.renderOrder = 8; d.visible = false; d.frustumCulled = false; scene.add(d); this.dials.push(d); }

    const k = model.keeper(), cloths = this.paint.clone(); cloths.side = THREE.DoubleSide; const piece = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(g, cloths); m.castShadow = true; m.position.set(x, y, z); this.man.add(m); return m; }; piece(k.trunk); this.limbs = { head: piece(k.head, 0, .8, .02), arms: [-1, 1].map((s) => piece(k.arm, s * .3, .46, 0)), legs: [-1, 1].map((s) => piece(k.leg, s * .16, -.52, 0)) };
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(.11, 10, 8), bright(GOLD, 6)); lamp.position.set(0, .3, -.6); this.man.add(lamp); this.man.scale.setScalar(1.25); scene.add(this.man);
    const cloth = new THREE.BufferGeometry(), n = 12; cloth.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3)); cloth.setIndex(Array.from({ length: n - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat()); this.scarf = { at: Array.from({ length: n }, () => new THREE.Vector3()), mesh: new THREE.Mesh(cloth, bright(CORAL, 1.15, { side: THREE.DoubleSide })) }; this.scarf.mesh.frustumCulled = false; scene.add(this.scarf.mesh);
    this.travel('dusk'); this.resize();
  }
  /** Changes the sky and the light to suit a hunt. */
  travel(to: Sky) {
    const k = this.look = LOOKS[to], a = this.air; for (const n of ['high', 'low', 'haze', 'crest', 'deep', 'sun'] as const) a[n].value.set(k[n]); a.stars.value = k.stars; a.way.value.set(...k.at).normalize(); this.sun.color.set(k.sun); this.sun.intensity = k.power; this.soft.color.set(k.fill); this.soft.groundColor.set(k.crest).multiplyScalar(.75); this.soft.intensity = k.soft * 1.5; this.fog.color.set(k.haze); this.fog.density = k.thick; this.rock.color.set(k.rock); this.puffs.light.value.set(k.crest); this.fresh = true; this.stale = true;
  }
  get tempo() { return this.slowed > 0 && !this.calm ? .28 : 1; }

  // What the controls need to know

  from(): V { const { x, y, z } = this.camera.position; return { x, y, z }; }
  ray(at: Pt): V { V1.set(at.x / innerWidth * 2 - 1, 1 - at.y / innerHeight * 2, .5).unproject(this.camera).sub(this.camera.position).normalize(); return { x: V1.x, y: V1.y, z: V1.z }; }
  resize() { const w = innerWidth, h = innerHeight; this.gl.setPixelRatio(this.ratio); this.gl.setSize(w, h, false); this.lens.level = this.level; this.lens.resize(this.gl.domElement.width, this.gl.domElement.height); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

  // Beasts

  private shape(key: string, make: () => THREE.BufferGeometry) { let g = this.shapes.get(key); if (!g) this.shapes.set(key, g = make()); return g; }
  private build(beast: Beast): Puppet {
    const { breed, spec: s } = beast, root = new THREE.Group(), solid = (g: THREE.BufferGeometry, to: THREE.Object3D = root) => { const m = new THREE.Mesh(g, this.paint); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; to.add(m); return m; };
    const trunk = this.shape(`body ${breed}`, () => model.body(breed, s)), parts = breed === 'string' ? beast.buoys.map(() => solid(trunk)) : [solid(trunk)], each = <T,>(f: () => T) => beast.legs.map(f);
    const lamp = new THREE.Mesh(this.shape(`lamp ${breed}`, () => new THREE.SphereGeometry(model.lampSize(breed, s), 16, 12)), new THREE.MeshBasicMaterial({ fog: false })); root.add(lamp); const glow = new THREE.PointLight('#ffc66e', 0, 90, 1.3); root.add(glow);
    const cone = this.shape('shaft', () => new THREE.CylinderGeometry(1, .16, 1, 20, 1, true).translate(0, .5, 0)), pipe = this.shape('beam', () => new THREE.CylinderGeometry(1, 1, 1, 16, 1, true).translate(0, .5, 0)); const light = (g: THREE.BufferGeometry) => { const m = new THREE.Mesh(g, shaft()); m.frustumCulled = false; m.renderOrder = 5; root.add(m); return m; };
    const p: Puppet = { beast, root, parts, bones: beast.legs.flatMap(() => [0, 1].map(() => solid(this.shape(`bone ${breed}`, () => model.bone(breed))))), knees: each(() => solid(this.shape('knee', model.knee))), feet: each(() => solid(this.shape('foot', model.foot))),
      bolts: beast.bolts.map(() => { const head = new THREE.Mesh(this.shape('bolt', model.bolt), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .35, metalness: .3, emissive: '#ffb02e', emissiveIntensity: 1 })), lid = solid(this.shape('lid', model.shutter)); head.castShadow = true; root.add(head); return { head, lid, shut: 1, spin: 0 }; }),
      lamp, glow, shafts: breed === 'string' ? [] : [light(cone), light(cone)], beam: light(pipe), bell: breed === 'toller' ? solid(this.shape('bell', model.bell)) : null, swing: 0 }; this.scene.add(root); return p;
  }
  private bone(m: THREE.Object3D, a: V, b: V, thick: number) { set(V1, a); set(V2, b).sub(V1); const long = V2.length() || 1; m.position.copy(V1); m.quaternion.setFromUnitVectors(UP, V2.divideScalar(long)); m.scale.set(thick, long, thick); }
  private pose(p: Puppet, dt: number, now: number) {
    const { beast: b } = p, s = b.spec, gone = b.breed === 'string' && b.state === 'rest' && b.sunk >= 1; p.root.visible = !gone; if (gone) return;
    if (b.breed === 'string') p.parts.forEach((m, i) => { const at = b.buoys[i], next = b.buoys[Math.max(0, i - 1)]; m.position.set(at.x, at.y, at.z); m.rotation.set(Math.sin(now * 2 + i) * .16, Math.atan2(next.x - at.x, next.z - at.z), Math.cos(now * 1.7 + i) * .16); m.scale.setScalar(i ? 1 - i * .035 : 1.35); });
    else { const m = p.parts[0]; m.position.set(b.p.x, b.p.y, b.p.z); m.rotation.set(b.lean, b.yaw, b.lean * .7); }
    b.legs.forEach((l, i) => { const k = s.wide * (b.breed === 'scuttle' ? .13 : .16); this.bone(p.bones[i * 2], l.knee, l.hip, k); this.bone(p.bones[i * 2 + 1], l.foot, l.knee, k * .85); set(p.knees[i].position, l.knee); p.knees[i].scale.setScalar(k * 1.35); p.knees[i].rotation.y = b.yaw + l.turn; set(p.feet[i].position, l.foot).y -= .3; p.feet[i].scale.setScalar(k * 1.7); p.feet[i].rotation.y = b.yaw + l.turn; });
    b.bolts.forEach((o, i) => { const { head, lid } = p.bolts[i], q = p.bolts[i], load = Math.max(0, ...[...this.flight.lines.values()].filter((l) => l.to.kind === 'bolt' && l.to.bolt === o).map((l) => l.load)); q.shut += ((o.open ? 0 : 1) - q.shut) * ease(7, dt); q.spin += dt * load * 14; head.visible = !o.out; lid.visible = !o.out && q.shut > .04; set(V1, o.face).normalize(); head.quaternion.setFromUnitVectors(FACE, V1); lid.quaternion.copy(head.quaternion); head.quaternion.multiply(Q1.setFromAxisAngle(FACE, q.spin)); const big = b.breed === 'toller' ? 1.35 : 1.05; set(head.position, o.at).addScaledVector(V1, load * .9); set(lid.position, o.at).addScaledVector(V1, .3); head.scale.setScalar(big); lid.scale.setScalar(big * (.3 + q.shut * .75)); (head.material as THREE.MeshStandardMaterial).emissiveIntensity = o.open ? .55 + Math.sin(now * 5 + i) * .2 + load * .35 : .05; });
    const bare = b.state === 'bare', asleep = b.state === 'rest', hot = b.state === 'burn' ? 1 : b.state === 'aim' ? .25 + b.t * .3 : 0, power = asleep ? Math.max(.25, 1 - b.t) : bare ? 1.1 + Math.sin(now * 7) * .3 : .8 + hot; set(p.lamp.position, b.lamp); if (b.breed !== 'string') p.lamp.position.y -= s.wide * (b.breed === 'scuttle' ? .16 : .02); p.lamp.material.color.set(b.state === 'aim' || b.state === 'burn' ? '#ff9a5c' : '#ffd27a').multiplyScalar(3.4 * power); p.lamp.scale.setScalar(bare ? 1.35 + Math.sin(now * 7) * .12 : 1); p.glow.position.copy(p.lamp.position); p.glow.intensity = 260 * power;
    p.shafts.forEach((m, i) => { m.visible = b.state === 'walk' || b.state === 'toll' || asleep; m.position.copy(p.lamp.position); const a = now * (asleep ? .22 : .5) + i * Math.PI + b.id; m.quaternion.setFromUnitVectors(UP, V1.set(Math.cos(a), -.12, Math.sin(a)).normalize()); m.scale.set(9, 105, 9); m.material.uniforms.hot.value = this.look.stars > .5 ? .34 : .2; });
    const u = p.beam.material.uniforms; p.beam.visible = b.state === 'aim' || b.state === 'burn'; if (p.beam.visible) { set(V1, b.aim).sub(p.lamp.position).normalize(); p.beam.position.copy(p.lamp.position); p.beam.quaternion.setFromUnitVectors(UP, V1); const burn = b.state === 'burn', wide = burn ? RULES.beam * (1 - .5 * clamp(b.t / s.burn - .7, 0, 1) / .3) : .13 + .06 * Math.sin(now * 40); p.beam.scale.set(wide, 170, wide); u.hot.value = burn ? 1.9 : .55; u.tail.value = burn ? .25 : .5; u.tone.value.set(burn ? '#fff0c0' : '#ff7a4a'); }
    if (p.bell) { p.swing += ((b.state === 'toll' ? .75 : .12) - p.swing) * ease(3, dt); p.bell.position.set(b.p.x, b.p.y + s.tower * .3, b.p.z).addScaledVector(V1.set(Math.sin(b.yaw), 0, Math.cos(b.yaw)), s.wide * .82); p.bell.scale.setScalar(3.4); p.bell.rotation.set(Math.sin(now * 3.4) * p.swing, b.yaw, 0, 'YXZ'); }
  }
  private drop(p: Puppet) { this.scene.remove(p.root); p.root.traverse((o) => { if (o instanceof THREE.Mesh && o.material !== this.paint) (o.material as THREE.Material).dispose(); }); }

  // Things that happen

  private spray(at: V, n: number, fast: number, colour: string[], size = .5, life = .8) { for (let i = 0; i < n; i++) { V1.set(rnd(1), rnd(1), rnd(1)).normalize().multiplyScalar(fast * (.3 + Math.random())); this.glow.add({ x: at.x, y: at.y, z: at.z, vx: V1.x, vy: V1.y, vz: V1.z, size: size * (.5 + Math.random()), grow: -size * .5, colour: colour[i % colour.length], alpha: .95, life: life * (.5 + Math.random()), drag: 1.6, fall: 13 }); } }
  private steam(at: V, n: number, fast: number, size: number, colour = CREAM) { for (let i = 0; i < n; i++) this.puffs.add({ x: at.x + rnd(1), y: at.y + rnd(1), z: at.z + rnd(1), vx: rnd(fast), vy: Math.random() * fast * .8, vz: rnd(fast), size, grow: size * 1.1, colour, alpha: .6, life: 1.1 + Math.random() * .9, drag: 1.4 }); }
  private shock(at: V, power: number) { V1.set(at.x, at.y, at.z).project(this.camera); if (V1.z < 1) this.lens.set.shock.value.set(V1.x * .5 + .5, V1.y * .5 + .5, .01, power); }
  show(e: Happening) {
    switch (e.type) {
      case 'hook': this.spray(e, 9, 9, [CREAM, GOLD], .3, .4); break;
      case 'fling': this.rush = Math.max(this.rush, .35 + e.size * .3); break;
      case 'gold': this.spray(e, 16, 10, [GOLD, '#fff6c8'], .5, .5); break;
      case 'pull': { this.spray(e, 60, 30, [GOLD, '#ff9d3a', '#fff6c8'], .7, 1.1); this.steam(e, 16, 11, 2.4); this.shock(e, .9); this.trauma = Math.max(this.trauma, .55); this.slowed = .32; this.rush = 1; const m = new THREE.Mesh(this.shape('bolt', model.bolt), this.paint); m.position.set(e.x, e.y, e.z); m.scale.setScalar(1.2); this.scene.add(m); set(V1, this.flight.vel).multiplyScalar(.7); this.loose.push({ mesh: m, v: V1.clone().add(V2.set(rnd(6), 9, rnd(6))), w: new THREE.Vector3(rnd(9), rnd(9), rnd(9)), life: 3 }); break; }
      case 'stage': case 'bare': this.steam(e, 26, 15, 3.2); this.shock(e, .6); this.trauma = Math.max(this.trauma, .5); break;
      case 'free': this.spray(e, 120, 36, [GOLD, '#fff3c0', '#ffa94a'], 1, 1.9); this.steam(e, 24, 14, 3.6); this.shock(e, 1.5); this.trauma = .9; this.slowed = 1; this.rush = 1; for (let i = 0; i < 46; i++) this.glow.add({ x: e.x + rnd(1.6), y: e.y + i * 2.6, z: e.z + rnd(1.6), vy: 16 + Math.random() * 14, size: 2.8, grow: -.8, colour: GOLD, alpha: .8, life: 1.5 + Math.random(), drag: .2 }); break;
      case 'buck': case 'hurt': this.trauma = Math.max(this.trauma, .85); this.spray(this.flight.p, 22, 14, [CORAL, '#ffb48a'], .5, .6); break;
      case 'cloud': this.steam({ ...this.flight.p, y: 0 }, Math.round(10 + e.size * 14), 13, 3.4, '#ffffff'); this.rings.add(e.x, e.z, 13 * e.size + 4, .8, this.look.crest, 1); this.trauma = Math.max(this.trauma, .22 * e.size); break;
      case 'kite': case 'mend': this.spray(e, 26, 14, e.type === 'mend' ? [CORAL, '#ffd0c0'] : [CREAM, '#bfe6ff'], .5, .8); this.rush = Math.max(this.rush, .4); break;
      case 'burn': this.shock(e, .35); this.trauma = Math.max(this.trauma, .16); break;
      case 'toll': this.shock(e, 1.5); this.trauma = Math.max(this.trauma, .7); for (let i = 0; i < 3; i++) this.rings.add(e.x, e.z, RULES.bell * (.6 + i * .2), 1.1 + i * .25, '#ffe2a0', this.flight.p.y - 6 + i * 6); break;
      case 'step': this.steam({ x: e.x, y: .5, z: e.z }, 7, 7, 2.4 * e.size + 1, '#ffffff'); this.rings.add(e.x, e.z, 7 * e.size + 5, .9, this.look.crest, 1.2); this.trauma = Math.max(this.trauma, .16 * e.size * clamp(1 - Math.hypot(e.x - this.flight.p.x, e.z - this.flight.p.z) / 80, 0, 1)); break;
      case 'pop': this.spray(e, 34, 17, ['#ff5a3c', '#ffb14a'], .7, .7); this.steam(e, 8, 8, 2, '#e8a58c'); break;
      case 'near': this.rush = Math.max(this.rush, .8); break;
      case 'won': this.won = 1; break;
      case 'down': this.trauma = 1; this.slowed = 1; break;
    }
  }

  // Each frame

  /** `real` is time passed on the clock; the hunt itself may be running slower. */
  frame(real: number, pointers: { id: string; at: Pt }[]) {
    const { flight: f, camera, lens } = this, dt = real * this.tempo, now = (this.air.time.value += dt); this.slowed -= real; for (const e of f.take()) this.show(e);
    if (!f.begun && f.time === 0) this.won = 0;
    for (let i = this.puppets.length - 1; i >= 0; i--) if (!f.beasts.includes(this.puppets[i].beast)) { this.drop(this.puppets[i]); this.puppets.splice(i, 1); } for (const b of f.beasts) if (!this.puppets.some((p) => p.beast === b)) this.puppets.push(this.build(b)); for (const p of this.puppets) this.pose(p, dt, now);
    this.follow(real); this.keeper(dt, now); this.rigging(now); this.targets(pointers, now); this.scenery(dt, now); set(this.me.value, f.p);
    const { way } = this.air; V1.set(f.p.x, 0, f.p.z).addScaledVector(V2.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)), 26); this.sun.target.position.copy(V1); this.sun.position.copy(V1).addScaledVector(way.value, 190); const q = f.quarry; if (q) { set(V1, q.lamp); this.spill.value.set(V1.x, V1.y, V1.z, clamp(1.4 - V1.y / 60, .25, 1)); } else this.spill.value.w *= .95;
    if (this.look === LOOKS.storm && Math.random() < real * .13 && !this.calm) this.air.flash.value = .8; this.air.flash.value *= Math.exp(-real * 7);
    this.dome.position.copy(camera.position); this.cloud.position.set(Math.round(camera.position.x / 8) * 8, 0, Math.round(camera.position.z / 8) * 8);
    this.rings.step(dt); this.puffs.step(dt); this.glow.step(dt, (write) => { for (const l of this.lanterns) write(l.x, l.y, l.z, 2.6 + Math.sin(now * 3 + l.x) * .3, LANTERN, .85); for (const p of this.puppets) if (p.root.visible) { const l = p.lamp.position, bare = p.beast.state === 'bare'; write(l.x, l.y, l.z, (bare ? 26 : 13) + Math.sin(now * 5) * 1.5, LAMP, bare ? .95 : .6); } for (const k of f.kites) if (k.mend && !k.gone) write(k.x, k.y, k.z, 9 + Math.sin(now * 5) * 1.5, MEND, .8); for (const x of f.flares) write(x.x, x.y, x.z, 6 + Math.sin(now * 18 + x.id) * 1.2, FLARE, .9); });
    this.rush = Math.max(f.speed > 40 && !this.calm ? Math.min(.35, (f.speed - 40) / 50) : 0, this.rush - real * 1.8); const { shock } = lens.set; shock.value.z += dt * 1.5; shock.value.w *= Math.exp(-dt * 4); lens.set.rush.value = this.calm ? 0 : this.rush; lens.set.time.value = now; lens.set.bright.value = 1 + this.trauma * .08;
    this.gl.info.reset(); lens.render(this.scene, camera); this.adapt(real * 1000);
  }
  /** The camera flies behind you, looks where you are heading, and keeps the beast in the picture. */
  private follow(real: number) {
    const { flight: f, camera } = this, k = this.fresh ? 1 : ease(7, real), gap = Math.atan2(Math.sin(f.yaw - this.yaw), Math.cos(f.yaw - this.yaw)); this.yaw += gap * k; const q = f.quarry; let look = -.06;
    const held = [...f.lines.values()].find((l) => l.to.kind === 'bolt'); if (held || q) { const at = held ? f.spot(held.to) : q!.heart, d = Math.hypot(at.x - f.p.x, at.z - f.p.z); look = Math.atan2(at.y - f.p.y - 2, Math.max(16, d)) * .72 - (held ? .1 : 0); } if (!q || f.vel.y < -16) look += clamp(f.vel.y * .004, -.16, .06); this.pitch += (clamp(look, -.6, .62) - this.pitch) * (this.fresh ? 1 : ease(3.2, real)); const fast = clamp((f.speed - 14) / 40, 0, 1); this.zoom += ((this.calm ? 0 : fast) - this.zoom) * (this.fresh ? 1 : ease(2.4, real)); const side = f.vel.x * -Math.cos(this.yaw) + f.vel.z * Math.sin(this.yaw); this.roll += ((this.calm ? 0 : clamp(side * -.0036, -.11, .11)) - this.roll) * ease(4, real);
    this.trauma = Math.max(0, this.trauma - real * 1.5); const shake = this.calm ? 0 : this.trauma ** 2, t = this.air.time.value, tall = innerWidth < innerHeight, back = (CFG.back + this.zoom * 2.4) * (tall ? 1.25 : 1), turn = this.won || f.over ? (this.won += real) * .16 : 0, yaw = this.yaw + turn, cp = Math.cos(this.pitch);
    V1.set(Math.sin(yaw) * cp, Math.sin(this.pitch), Math.cos(yaw) * cp); set(V2, f.p); V2.y += CFG.above; this.room += (this.clear(V2, V1, back) - this.room) * (this.fresh ? 1 : ease(this.room > this.clear(V2, V1, back) ? 22 : 3, real)); camera.position.copy(V2).addScaledVector(V1, -this.room); this.shy(camera.position); camera.position.y = Math.max(3.4, camera.position.y); V3.copy(V2).addScaledVector(V1, 20); camera.up.set(0, 1, 0); camera.lookAt(V3); camera.rotateZ(this.roll + Math.sin(t * 29) * .03 * shake); camera.rotateX(Math.sin(t * 37) * .024 * shake); camera.rotateY(Math.sin(t * 33 + 1) * .024 * shake);
    const fov = (tall ? 74 : CFG.fov) + this.zoom * CFG.wide; if (Math.abs(fov - camera.fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); } camera.updateMatrixWorld(); this.fresh = false;
  }
  /** Keeps the camera off nearby walls, so rock never fills half the picture. */
  private shy(at: THREE.Vector3) {
    const off = (x: number, z: number, r: number, low: number, high: number) => { if (at.y < low) return; const dx = at.x - x, dz = at.z - z, d = Math.hypot(dx, dz) || 1, more = (r + CFG.berth - d) * clamp((high + 6 - at.y) / 4, 0, 1); if (more > 0) { at.x += dx / d * more; at.z += dz / d * more; } };
    for (const s of this.flight.posts) off(s.x, s.z, s.r, -5, s.h); for (const b of this.flight.beasts) if (b.breed !== 'string' && b.up) off(b.p.x, b.p.z, b.spec.wide * .8, b.p.y - 3, b.p.y + b.spec.tower);
  }
  /** How far back the camera can sit before a stack or a tower gets between it and you. */
  private clear(from: THREE.Vector3, way: THREE.Vector3, most: number) {
    let room = most; const flat = way.x * way.x + way.z * way.z, block = (x: number, z: number, r: number, low: number, high: number) => {
      const dx = from.x - x, dz = from.z - z, b = dx * -way.x + dz * -way.z, c = dx * dx + dz * dz - r * r; if (c <= 0) return; const root = b * b - flat * c; if (root < 0 || flat < .01) return; const t = (-b - Math.sqrt(root)) / flat; if (t < 0 || t > room) return; const y = from.y - way.y * t; if (y > low && y < high) room = Math.max(3.2, t - .5); };
    for (const s of this.flight.posts) block(s.x, s.z, s.r + 1.3, -5, s.h + 1); for (const b of this.flight.beasts) if (b.breed !== 'string') block(b.p.x, b.p.z, b.spec.wide * .8, b.p.y - 1, b.p.y + b.spec.tower * 1.15); return room;
  }
  private keeper(dt: number, now: number) {
    const { flight: f, man, limbs } = this, v = set(V1, f.vel), fast = v.length(), flat = Math.hypot(v.x, v.z), face = flat > 2 ? Math.atan2(v.x, v.z) : f.yaw, lines = [...f.lines.values()]; set(man.position, f.p); man.visible = f.rest <= 0 || f.rest > RULES.safe || !f.begun || Math.sin(now * 38) > -.35;
    // Leans into the line when on one, lies along the wind when not.
    if (lines.length) { set(V2, f.spot(lines[0].to)).sub(man.position).normalize(); V3.set(Math.sin(face), 0, Math.cos(face)); V2.lerp(UP, .35).normalize(); } else { V3.set(Math.sin(face), 0, Math.cos(face)); V2.copy(UP).addScaledVector(V3, clamp(fast / 26, 0, 1.5) * (f.begun ? 1 : 0)).normalize(); }
    V4.crossVectors(V2, V3).normalize(); V3.crossVectors(V4, V2); Q1.setFromRotationMatrix(M1.makeBasis(V4, V2, V3)); man.quaternion.slerp(Q1, dt ? ease(9, dt) : 1); man.updateMatrixWorld(); limbs.head.quaternion.setFromAxisAngle(V2.set(1, 0, 0), lines.length ? -.35 : -.2);
    limbs.arms.forEach((arm, i) => { const l = lines.find((o) => hand(o.id) === i) ?? (lines.length === 1 && lines[0].to.kind !== 'post' ? lines[0] : undefined); if (l) { set(V1, f.spot(l.to)); man.worldToLocal(V1).sub(arm.position).normalize(); } else V1.set((i ? 1 : -1) * (.5 + Math.sin(now * 3 + i) * .1), f.begun ? -.35 - fast * .006 : -1, f.begun ? -.5 : 0).normalize(); arm.quaternion.slerp(Q1.setFromUnitVectors(UP, V1), dt ? ease(16, dt) : 1); });
    limbs.legs.forEach((leg, i) => leg.rotation.set(f.begun ? (lines.length ? .35 : .7) + Math.sin(now * 5 + i * 2.4) * .22 : 0, 0, (i ? 1 : -1) * .06));
    const { at, mesh } = this.scarf, p = mesh.geometry.attributes.position; V1.set(0, .55, -.2).applyMatrix4(man.matrixWorld); if (at[0].distanceTo(V1) > 30) at.forEach((o) => o.copy(V1)); at[0].copy(V1); V2.set(-f.vel.x, -f.vel.y, -f.vel.z).multiplyScalar(.012); for (let i = 1; i < at.length; i++) { at[i].addScaledVector(V2, dt * 60 * .35); at[i].y += (Math.sin(now * 9 - i * .9) * .03 - .012) * dt * 60; at[i].x += Math.cos(now * 7 - i * .8) * .018 * dt * 60; V3.copy(at[i]).sub(at[i - 1]); const d = V3.length() || 1; at[i].copy(at[i - 1]).addScaledVector(V3, .36 / d); }
    V4.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); at.forEach((o, i) => { const w = .17 * (1 - i * .045); p.setXYZ(i * 2, o.x - V4.x * w, o.y + w * .6, o.z - V4.z * w); p.setXYZ(i * 2 + 1, o.x + V4.x * w, o.y - w * .6, o.z + V4.z * w); }); p.needsUpdate = true;
  }
  /** Hooklines: they snake out, then snap tight. */
  private rigging(now: number) {
    const { ropes, flight: f } = this; ropes.start();
    for (const l of f.lines.values()) {
      const arm = this.limbs.arms[hand(l.id)]; V1.set(0, .7, 0).applyMatrix4(arm.matrixWorld); set(V2, f.spot(l.to)); const out = clamp(l.age / .13, 0, 1), slack = Math.exp(-l.age * 9) * 1.6, full = l.to.kind === 'bolt' && l.load >= 1, colour = full ? (Math.sin(now * 40) > 0 ? '#fff6c8' : GOLD) : l.to.kind === 'bolt' ? '#ffd98a' : l.to.kind === 'lamp' ? GOLD : CREAM, thick = l.to.kind === 'post' ? .055 : .075; V2.sub(V1); V4.crossVectors(V2, UP).normalize();
      const point = (i: number, to: THREE.Vector3) => { const k = i / CFG.rope * out, wave = Math.sin(k * 16 - now * 34) * slack * Math.sin(k * Math.PI); return to.copy(V1).addScaledVector(V2, k).addScaledVector(V4, wave).addScaledVector(UP, wave * .5); };
      const a = new THREE.Vector3(), b = new THREE.Vector3(); for (let i = 0; i < CFG.rope; i++) { point(i, a); point(i + 1, b); V3.copy(b).sub(a); const long = V3.length() || .01; ropes.pose(a.add(b).multiplyScalar(.5), Q1.setFromUnitVectors(UP, V3.divideScalar(long)), S1.set(thick, long * 1.02, thick), colour); }
    } ropes.done();
  }
  /** Shows what each hand would catch, which bolts are open, and how loose they are. */
  private targets(pointers: { id: string; at: Pt }[], now: number) {
    const { flight: f, dials, camera } = this; let n = 0; const put = (at: V, size: number, fill: number, tone: string, thin: number) => { const d = dials[n++]; if (!d) return; d.visible = true; set(d.position, at); const away = d.position.distanceTo(camera.position); d.quaternion.copy(camera.quaternion); d.scale.setScalar(size * Math.max(.35, away * .021)); const u = d.material.uniforms; u.fill.value = fill; u.tone.value.set(tone); u.thin.value = thin; };
    if (!f.over && !f.won && !this.hush) {
      for (const l of f.lines.values()) if (l.to.kind === 'bolt') put(l.to.bolt.at, l.load >= 1 ? 9.5 + Math.sin(now * 30) * 1 : 8.6, l.load >= 1 ? 1 - l.gold / (RULES.gold * f.gentle) : l.load, l.load >= 1 ? '#ffe27a' : '#ffffff', 0);
      const busy = new Set([...f.lines.keys()]); for (const p of pointers) { if (busy.has(p.id)) continue; const to: Anchor | null = f.seek(this.from(), this.ray(p.at)); if (to) put(f.spot(to), to.kind === 'post' ? 1.7 : 3.2, 1, to.kind === 'post' ? '#dff1ff' : to.kind === 'kite' ? '#bfe6ff' : GOLD, .35); }
      const q = f.quarry; if (q) { if (q.state === 'bare') put(q.lamp, 6.5 + Math.sin(now * 6) * 1.2, 1, GOLD, .8); else for (const o of q.bolts) if (o.open && !o.out && ![...f.lines.values()].some((l) => l.to.kind === 'bolt' && l.to.bolt === o)) put(o.at, 3.4 + Math.sin(now * 4) * .3, 1, '#ffb347', .9); }
    } for (; n < dials.length; n++) dials[n].visible = false;
  }
  /** Where on the edge of the screen to point at a beast you cannot see. `hot` means it is about to shine, or shining. */
  compass(): { x: number; y: number; turn: number; hot: boolean } | null {
    const { flight: f, camera } = this, danger = f.beasts.find((b) => b.state === 'aim' || b.state === 'burn' || b.state === 'toll'), b = danger ?? f.quarry; if (!b || !f.begun || f.over || f.won || this.hush) return null;
    set(V1, danger ? b.lamp : b.heart).applyMatrix4(camera.matrixWorldInverse); const behind = V1.z > 0, x = V1.x, y = V1.y; V1.applyMatrix4(camera.projectionMatrix); if (!behind && Math.abs(V1.x) < .96 && Math.abs(V1.y) < .96) return null;
    const a = behind ? Math.atan2(Math.min(y, 0) - 4, x) : Math.atan2(V1.y, V1.x), c = Math.cos(a), s = Math.sin(a), k = Math.min(.86 / Math.max(.001, Math.abs(c)), .66 / Math.max(.001, Math.abs(s))); return { x: .5 + c * k / 2, y: .5 - s * k / 2, turn: -a, hot: !!danger };
  }
  private scenery(dt: number, now: number) {
    const { flight: f, kites, gulls, streaks, flares, gust } = this; kites.start(); flares.start(); streaks.start(); gulls.forEach((g) => g.start());
    for (const k of f.kites) if (!k.gone) kites.pose(V1.set(k.x, k.y, k.z), Q1.setFromEuler(new THREE.Euler(Math.sin(now + k.sway) * .2, now * .4 + k.sway, Math.cos(now * .8 + k.sway) * .2)), S1.setScalar(1.25), k.mend ? '#ff8a70' : ['#ffd98a', '#9fd8e8', '#f7f0e0'][Math.floor(k.sway) % 3]);
    for (const x of f.flares) flares.add(x.x, x.y, x.z, .9, .9, .9, '#ffffff', now * 4);
    for (let i = 0; i < CFG.gulls; i++) { const flock = i % 4, a = now * (.16 + flock * .03) + i * .13 + flock * 1.7, r = 48 + flock * 24 + Math.sin(i * 7) * 7, flap = Math.sin(now * 8 + i * 1.7) > 0 ? 0 : 1; gulls[flap].add(Math.cos(a) * r, 58 + flock * 9 + Math.sin(now * .7 + i) * 3 + (i % 7), Math.sin(a) * r, .85, .85, .85, '#ffffff', -a); }
    // Streaks of wind stay put in the world while you rush past them.
    if (f.speed > 24 && !this.calm) { set(V2, f.vel).normalize(); Q1.setFromUnitVectors(FACE, V2); const c = this.camera.position; for (const g of gust) { V1.copy(g).sub(c); if (Math.abs(V1.x) > 34 || Math.abs(V1.y) > 22 || Math.abs(V1.z) > 34) g.set(c.x + rnd(33), c.y + rnd(21), c.z + rnd(33)); const long = (f.speed - 20) * .11; streaks.pose(g, Q1, S1.set(.022, .022, long), '#ffffff'); } }
    kites.done(); flares.done(); streaks.done(); gulls.forEach((g) => g.done());
    for (let i = this.loose.length - 1; i >= 0; i--) { const l = this.loose[i]; l.life -= dt; l.v.y -= 20 * dt; l.mesh.position.addScaledVector(l.v, dt); l.mesh.rotation.x += l.w.x * dt; l.mesh.rotation.y += l.w.y * dt; if (Math.random() < dt * 30) this.glow.add({ ...l.mesh.position, size: .7, grow: -.5, colour: GOLD, alpha: .8, life: .5 }); if (l.life < 0 || l.mesh.position.y < -4) { this.scene.remove(l.mesh); this.loose.splice(i, 1); } }
    for (const p of this.puppets) if (dt && p.beast.state === 'aim' && Math.random() < .5) this.glow.add({ x: p.lamp.position.x + rnd(5), y: p.lamp.position.y + rnd(5), z: p.lamp.position.z + rnd(5), size: .7, grow: -.6, colour: '#ff9a5c', alpha: .8, life: .45 });
    if (dt && f.lines.size) for (const l of f.lines.values()) if (l.to.kind === 'bolt' && l.age > .2 && Math.random() < l.load) this.spray(l.to.bolt.at, 1, 8, [GOLD, '#ff9d3a'], .35, .5);
  }
  /** Lowers sharpness, then effects, while the picture cannot keep up. Puts it all back if none of it helped, as when a battery saver holds the screen at 30. */
  private adapt(gap: number) {
    const { gaps } = this; if (gaps.done || !gap || gap > 90) return; gaps.sum += gap; if (++gaps.n < 100) return; const mean = gaps.sum / gaps.n; gaps.sum = gaps.n = 0;
    if (mean < (this.seeing ? CFG.slowCamera : CFG.slow)) return; gaps.first ??= { mean, ratio: this.ratio, level: this.level };
    if (this.ratio > .95) this.ratio *= .84; else if (this.level > 0) this.level--; else if (this.ratio > .7) this.ratio *= .84;
    else { gaps.done = true; if (mean < gaps.first.mean * .9) return; this.ratio = gaps.first.ratio; this.level = gaps.first.level; } this.resize();
  }
  load() { const { calls, triangles } = this.gl.info.render; return { calls, triangles, ratio: this.ratio, level: this.level, phone: this.phone }; }
  dispose() { this.puppets.forEach((p) => this.drop(p)); this.scene.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; o.geometry.dispose(); for (const m of [o.material].flat()) { m.uniforms?.map?.value?.dispose?.(); m.dispose(); } if (o instanceof THREE.InstancedMesh) o.dispose(); }); this.shapes.forEach((g) => g.dispose()); this.lens.dispose(); this.sun.shadow.map?.dispose(); this.gl.dispose(); }
}
/** Which arm throws a line: 0 is the left. */
const hand = (id: string) => (id === 'hand0' || id === 'touch0' || id === 'mouse2' ? 0 : 1);
const hdr = (c: string, k: number) => new THREE.Color(c).multiplyScalar(k), LANTERN = hdr('#ffb65c', 1.6), LAMP = hdr('#ffc873', 1.5), MEND = hdr('#ff7a5c', 1.5), FLARE = hdr('#ff5030', 1.9);
export { BREEDS };
