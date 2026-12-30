import * as THREE from 'three';
import { Puffs, Rings } from '../palmstead/effects';
import { Batch } from '../palmstead/shapes';
import type { Quality } from '../quality';
import type { Mask } from '../tracking/people';
import type { Pt } from '../tracking/types';
import { Lens } from '../wrecklight/lens';
import type { Room } from '../palmstead/sky';
import { BOSS_PLATE, BREEDS, CFG as RULES, floor, KINDS, PLATE, SEA, type Fight, type Giant, type Happening, type Kind, type P3 } from './fight';
import type { Eye, Shown } from './grip';
import type { Place } from './levels';
import * as model from './models';

/** Values worth tuning. */
const CFG = { fov: 60, look: -.17, hands: 8, size: 1.75, bits: 420, bitsPhone: 200, grass: 2600, grassPhone: 900, slow: 21, slowCamera: 42,
  stand: [27, 32],   // people in the picture stand this deep: nearer things pass in front of them, further ones behind
  hide: .8 };        // how much a person hides. The rest shows through, so a giant behind you is not lost
const HIDES = ['#2f9c95', '#7a62b8', '#d39a35', '#4f86c6'], SHELLS = ['#f0d9b8', '#f3b7a0', '#b8d8cf', '#f2e2a4'], ELDER = '#3c5f78', FATHOM = '#6d3a58', CORAL = ['#ff9d7a', '#ffc861', '#f58bb4', '#f7e3b0'], KELP = ['#5d7a2c', '#4a6b3a', '#78822f'], SLATE = ['#8d93a0', '#7c828f', '#9a9fa8'], WALLS = ['#f1e4cc', '#e9c9ac', '#cfdcd4', '#f3d9a0', '#e4d3dc'];
const DUST = '#c9b594', SPRAY = '#eaf4f2', SUN = new THREE.Vector3(-.55, .5, .42).normalize(), HAZE = '#d8c9cc';
const BITS: Record<Kind, [string[], number]> = { boulder: [['#a9a6a6', '#8f8c8e', '#7f9a4c'], 12], rock: [['#e8a48c', '#7f8f98', '#f2e6d2'], 14], bale: [['#d9a93f', '#e8c566', '#b98527'], 22], tree: [['#8fae45', '#6b8f37', '#5b4436'], 18], cart: [['#a06d42', '#c7d06a', '#6e4d33'], 16], boat: [['#e9dcc3', '#2f7f86', '#a57448', '#e2b04a'], 20], house: [['#f1e4cc', '#56657a', '#5a4334', '#8d8a88'], 34], barrel: [['#a34832', '#38343a'], 10], bell: [['#ffd277', '#c98f38'], 9], pup: [['#2f9c95', '#f2e6d2', '#ff9d7a'], 16], limb: [['#2f9c95', '#f2e6d2', '#ff9d7a'], 16] };
/** What sets each place apart: sky at the horizon and above, cloud light, haze, sunlight, the colour the ground is washed with and how strongly, and the grass if any grows. `falls` is what drifts down. */
type Look = { haze: string; low: string; high: string; cloud: string; sun: string; power: number; soft: number; thick: number; ground: [string, number]; grass: [number, number, number] | null; falls?: string };
const LOOKS: Record<Place, Look> = {
  harbour: { haze: HAZE, low: '#fdd4b5', high: '#a2aad4', cloud: '#fffdec', sun: '#ffe3bd', power: 3.6, soft: .8, thick: .0062, ground: ['#ffffff', 0], grass: [1, 1, 1] },
  flats: { haze: '#dfeaea', low: '#d8f0ee', high: '#5c9fd0', cloud: '#ffffff', sun: '#fff6e2', power: 4.6, soft: .95, thick: .0042, ground: ['#f3e9df', .94], grass: null },
  cinder: { haze: '#8a4a44', low: '#ff8a4a', high: '#4a2c50', cloud: '#ff9a6a', sun: '#ff9a5e', power: 3.3, soft: .6, thick: .0085, ground: ['#4a3c40', .93], grass: [1.1, .42, .5], falls: '#ffb070' },
  ice: { haze: '#8fa6c4', low: '#a9d4e0', high: '#2a3a6a', cloud: '#b8d4f0', sun: '#c4dcff', power: 2.6, soft: .75, thick: .008, ground: ['#e6f0fb', .94], grass: null, falls: '#ffffff' },
};
const rnd = (n: number) => (Math.random() - .5) * 2 * n, pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)], clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const V = new THREE.Vector3(), W = new THREE.Vector3(), D = new THREE.Vector3(), S = new THREE.Vector3(), Q = new THREE.Quaternion(), R = new THREE.Quaternion(), E = new THREE.Euler(), UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0);
type Bit = { plank: boolean; p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; ax: THREE.Vector3; w: number; s: THREE.Vector3; colour: string; life: number };
type Shape = 'lump' | 'hide' | 'branch' | 'kelp' | 'stone' | 'plank' | 'boulder' | 'bale' | 'tree' | 'cart' | 'boat' | 'house' | 'barrel' | 'bell';

/** Joints of a hand, as a share of its size: right hand, back towards you, wrist at the origin. x right, y up, z towards you. */
const OPEN: number[][] = [[0, 0, 0], [-.27, .2, -.04], [-.47, .43, -.1], [-.6, .64, -.14], [-.68, .83, -.18], [-.27, .86, 0], [-.33, 1.15, -.05], [-.36, 1.36, -.12], [-.37, 1.53, -.2], [-.07, .91, .03], [-.08, 1.25, -.03], [-.08, 1.48, -.1], [-.08, 1.66, -.2], [.13, .86, .02], [.17, 1.16, -.04], [.19, 1.37, -.11], [.2, 1.53, -.2], [.31, .76, -.02], [.39, .99, -.07], [.43, 1.15, -.13], [.46, 1.28, -.2]];
const SHUT = OPEN.map((p, i) => { if (i < 2) return p; if (i < 5) return [[-.42, .42, -.24], [-.38, .62, -.44], [-.22, .74, -.58]][i - 2]; const k = (i - 5) % 4, b = OPEN[i - k]; return [b[0] * (1 - k * .06), b[1] + [0, .3, .26, .03][k], b[2] - [0, .12, .44, .54][k]]; });
const FINGERS = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];

/** Draws the fight, from behind your own eyes. */
export class Scene implements Eye {
  private gl: THREE.WebGLRenderer; private scene = new THREE.Scene(); private camera = new THREE.PerspectiveCamera(CFG.fov, 1, .4, 520); private lens: Lens; private time = { value: 0 };
  private shapes: Record<Shape, Batch>; private eyes: Batch; private spots: Batch; private dust: Puffs; private glow: Puffs; private rings: Rings; private dome: THREE.Mesh; private env: THREE.WebGLRenderTarget; private sun = new THREE.DirectionalLight('#ffe3bd', 3.6); private flash = new THREE.PointLight('#ff9a4a', 0, 60, 1.3); private lamp = new THREE.Vector3();
  private bits: Bit[] = []; private joints = [-1, 1].map(() => OPEN.map(() => new THREE.Vector3())); private wrists = [-1, 1].map(() => ({ at: new THREE.Vector3(), lunge: 0, live: false }));
  private trauma = 0; private slump = 0; private slowed = 0; private rested = 9; private ratio: number; private level: number; private gaps = { sum: 0, n: 0, done: false }; private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private fight: Fight; private seeing: boolean; private phone: boolean;
  /** Everything that belongs to the harbour, hidden when the fight is in your own room. */
  private outdoors: THREE.Object3D[] = []; private ground!: THREE.Mesh; private fill!: THREE.DirectionalLight; private ar = false; private mask: THREE.DataTexture | null = null; private seen = 0;
  private wash = { value: new THREE.Vector4(1, 1, 1, 0) }; private turf!: THREE.MeshStandardMaterial; private meadow!: THREE.Object3D; private look = LOOKS.harbour; private air: Air;
  /** True when something has changed that a paused picture does not show yet. */
  stale = true;

  constructor(canvas: HTMLCanvasElement, fight: Fight, seeing: boolean, phone: boolean, quality: Quality = 'auto') {
    this.fight = fight; this.seeing = seeing; this.phone = phone; this.gaps.done = quality === 'best'; const plain = phone || seeing, { scene } = this;
    this.gl = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'high-performance' }); this.gl.toneMapping = THREE.NoToneMapping; this.gl.info.autoReset = false; this.gl.shadowMap.enabled = true;
    this.ratio = Math.min(devicePixelRatio || 1, seeing ? 1 : phone ? 1.3 : 1.5); this.level = plain ? 1 : 2; this.lens = new Lens(this.gl, plain ? 2 : 4); this.lens.set.me.value.set(0, -999, 0); this.lens.set.split.value = .08;
    this.camera.rotation.order = 'YXZ'; scene.fog = new THREE.FogExp2(HAZE, .0062); this.air = { haze: { value: new THREE.Color(HAZE) }, low: { value: new THREE.Color() }, high: { value: new THREE.Color() }, cloud: { value: new THREE.Color() } };

    this.dome = new THREE.Mesh(new THREE.SphereGeometry(480, 32, 20), sky(this.time, this.air)); this.dome.renderOrder = -10; this.dome.frustumCulled = false;
    this.env = this.surround();
    const { sun } = this; sun.position.copy(SUN).multiplyScalar(90).add(V.set(0, 0, -34)); sun.target.position.set(0, 0, -34); sun.castShadow = true; sun.shadow.mapSize.setScalar(plain ? 1024 : 2048); Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 44, bottom: -44, near: 5, far: 190 }); sun.shadow.bias = -.0005; sun.shadow.normalBias = .09;
    const back = new THREE.DirectionalLight('#9fc4e8', .8); back.position.set(40, 30, -60); scene.add(this.dome, sun, sun.target, back, this.flash); this.fill = back;

    const rough = matter(.86), wet = matter(.42), smooth = matter(.6), batch = (g: THREE.BufferGeometry, most: number, m: THREE.Material = smooth, casts = true) => new Batch(g, m, most, scene, casts);
    this.shapes = { lump: batch(model.lump(!plain), 360, wet), hide: batch(model.hide(!plain), 150, wet), branch: batch(model.branch(), 90, wet), kelp: batch(model.kelp(), 260, wet, !plain), stone: batch(model.stone(), 110, rough), plank: batch(model.plank(), 260, rough, !plain), boulder: batch(model.boulder(!plain), 420, rough),
      bale: batch(model.bale(), 24, rough), tree: batch(model.tree(), 90, rough), cart: batch(model.cart(), 24), boat: batch(model.boat(), 24), house: batch(model.house(), 24, rough), barrel: batch(model.barrel(), 24), bell: batch(model.bell(), 24, matter(.28, .85)) };
    this.eyes = new Batch(new THREE.SphereGeometry(1, 12, 9), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff').multiplyScalar(5), fog: false }), 160, scene, false);
    this.spots = new Batch(new THREE.TorusGeometry(1, .035, 6, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff').multiplyScalar(2.2), transparent: true, depthTest: false, fog: false }), 14, scene, false); this.spots.mesh.renderOrder = 6;
    this.dust = new Puffs(phone ? 160 : 320, false, scene); this.dust.light.value.set('#fff3e4'); this.glow = new Puffs(phone ? 160 : 320, true, scene); this.rings = new Rings(scene);

    const washed = matter(.86, 0, this.wash); this.turf = matter(.86); const earth = new THREE.Mesh(model.land(), washed), { shape, lamp } = model.fixtures(), built = new THREE.Mesh(shape, rough); this.lamp.copy(lamp); earth.receiveShadow = built.receiveShadow = built.castShadow = true;
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(900, 430, 1, 1).rotateX(-Math.PI / 2).translate(0, SEA, -47 - 210), water(this.time, this.air)); sea.renderOrder = 1; scene.add(earth, built, sea);
    const grass = new Batch(model.tuft(), this.turf, phone ? CFG.grassPhone : CFG.grass, scene, false); grass.start();
    for (let i = 0; i < (phone ? CFG.grassPhone : CFG.grass); i++) { const z = -7 - Math.random() ** 1.3 * 50, x = rnd(16 - z * .85); if (z < -44 || Math.abs(x - Math.sin(z * .16) * 3.4) < 1.8) continue; const heather = Math.sin(x * .3) * Math.cos(z * .35 + 1) > .45; grass.add(x, model.high(x, z) - .05, z, .8, .5 + Math.random() * .6, .8, heather ? pick(['#a679b8', '#b98ac6', '#8d6aa0']) : pick(['#8fae45', '#a5b84f', '#6f9238']), Math.random() * 6); } grass.done();
    // Trees on the hills and stacks of rock out at sea, which never move.
    const woods = new Batch(model.tree(), washed, 70, scene), stacks = new Batch(model.boulder(!plain), rough, 16, scene, false); woods.start(); stacks.start();
    for (let i = 0; i < 200; i++) { const x = (i % 2 ? 1 : -1) * (37 + Math.random() * 44), z = -14 - Math.random() * 46, y = model.high(x, z); if (y < 1.5 || y > 19) continue; const k = .9 + Math.random() * .8; woods.add(x, y + k * 1.7, z, k, k, k, '#ffffff', Math.random() * 6); } woods.done();
    for (const [x, z, w, h] of [[-92, -150, 13, 34], [-70, -190, 9, 22], [-120, -205, 24, 46], [98, -176, 15, 40], [128, -160, 22, 28], [70, -240, 10, 26], [-30, -300, 16, 20], [34, -330, 26, 24]]) stacks.add(x, -2, z, w, h, w, '#b9a9b4', x); stacks.done();
    // In a real room only shadows fall on the floor. The floor itself is whatever the camera sees.
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 170).rotateX(-Math.PI / 2).translate(0, .02, -70), new THREE.ShadowMaterial({ opacity: .42, fog: false, depthWrite: false })); this.ground.receiveShadow = true; this.ground.visible = false; scene.add(this.ground);
    this.meadow = grass.mesh; this.outdoors = [this.dome, earth, built, sea, grass.mesh, woods.mesh, stacks.mesh];
    this.travel('harbour'); this.resize(); this.gl.compile(scene, this.camera);
  }
  /** The sky as light and reflections. */
  private surround() { const studio = new THREE.Scene(), maker = new THREE.PMREMGenerator(this.gl), copy = this.dome.clone(); copy.visible = true; studio.add(copy); const env = maker.fromScene(studio, .02, 1, 900); maker.dispose(); this.scene.environment = env.texture; return env; }
  /** Moves the fight somewhere else. */
  travel(where: Place) {
    const k = (this.look = LOOKS[where]), { air } = this; air.haze.value.set(k.haze); air.low.value.set(k.low); air.high.value.set(k.high); air.cloud.value.set(k.cloud); this.scene.fog!.color.set(k.haze);
    const g = new THREE.Color(k.ground[0]); this.wash.value.set(g.r, g.g, g.b, k.ground[1]); if (k.grass) this.turf.color.setRGB(...k.grass); this.env.dispose(); this.env = this.surround(); this.clear = this.ar; this.stale = true;
  }
  /** AR: takes the harbour away, so the fight happens in the room the camera sees. */
  set clear(on: boolean) { this.ar = on; for (const o of this.outdoors) o.visible = !on; if (!this.look.grass) this.meadow.visible = false; this.stale = true; this.ground.visible = on; (this.scene.fog as THREE.FogExp2).density = on ? 0 : this.look.thick; if (!on) this.match(null); }
  get clear() { return this.ar; }
  /** Puts people from the camera picture in front of whatever is further off. `vw` and `vh` are the size of the video. */
  crowd(m: Mask | null, vw: number, vh: number) {
    const u = this.lens.set; if (!m || !this.ar || !vw || !vh) { u.stand.value.z = 0; return; }
    if (!this.mask || this.mask.image.width !== m.w || this.mask.image.height !== m.h) { this.mask?.dispose(); this.mask = new THREE.DataTexture(m.data, m.w, m.h, THREE.RedFormat); this.mask.magFilter = this.mask.minFilter = THREE.LinearFilter; this.seen = 0; }
    if (this.seen !== m.n) { this.seen = m.n; this.mask.image.data = m.data; this.mask.needsUpdate = true; }
    const k = Math.max(innerWidth / vw, innerHeight / vh); u.crowd.value = this.mask; u.fold.value.set(innerWidth / (vw * k), innerHeight / (vh * k), this.camera.near, this.camera.far); u.stand.value.set(CFG.stand[0], CFG.stand[1], CFG.hide);
  }
  /** Lights the giants like the room: how bright it is, what colour, and which side the light comes from. */
  match(room: Room | null) {
    const { sun, fill, scene } = this; if (!room) { sun.color.set(this.look.sun); sun.intensity = this.look.power; fill.intensity = .8; scene.environmentIntensity = this.look.soft; sun.position.copy(SUN).multiplyScalar(90).add(V.set(0, 0, -34)); return; }
    const top = Math.max(room.r, room.g, room.b, 1), level = clamp(room.level, .08, .8); sun.color.setRGB(.4 + .6 * room.r / top, .4 + .6 * room.g / top, .4 + .6 * room.b / top);
    sun.intensity = 1 + level * 4.4; fill.intensity = .3 + level; scene.environmentIntensity = .3 + level * .9; V.set(clamp(room.side, -1, 1) * .7, .75, .42).normalize(); sun.position.copy(V.multiplyScalar(90)); sun.position.z -= 34;
  }
  get tempo() { return this.slowed > 0 ? .3 : 1; }
  resize() { const w = innerWidth, h = innerHeight; this.gl.setPixelRatio(this.ratio); this.gl.setSize(w, h, false); this.lens.level = this.level; this.lens.resize(this.gl.domElement.width, this.gl.domElement.height); this.camera.aspect = w / h; this.camera.fov = w < h ? 72 : CFG.fov; this.camera.updateProjectionMatrix(); this.fight.fit(Math.tan(this.camera.fov * Math.PI / 360) * w / h); }

  ray(at: Pt): P3 { V.set(at.x / innerWidth * 2 - 1, 1 - at.y / innerHeight * 2, .5).unproject(this.camera).sub(this.camera.position).normalize(); return { x: V.x, y: V.y, z: V.z }; }
  /** A place in front of you, `deep` units along the way you face. */
  private place(at: Pt, deep: number, out: THREE.Vector3) { const { camera } = this, k = Math.tan(camera.fov * Math.PI / 360) * deep; return out.set((at.x / innerWidth * 2 - 1) * k * camera.aspect, (1 - at.y / innerHeight * 2) * k, -deep).applyQuaternion(camera.quaternion).add(camera.position); }
  hold(at: Pt, r: number): P3 { const p = this.place(at, CFG.hands + .9 + r, W); return { x: p.x, y: p.y, z: p.z }; }
  lunge(side: -1 | 1) { this.wrists[side < 0 ? 0 : 1].lunge = 1; }

  // What each happening looks like
  private burst(at: P3, kind: Kind, r: number) {
    const [colours, n] = BITS[kind], much = this.phone ? .5 : 1; const wood = ['house', 'cart', 'boat', 'barrel'].includes(kind);
    for (let i = 0; i < n * much && this.bits.length < (this.phone ? CFG.bitsPhone : CFG.bits); i++) { const plank = wood && i % 3 > 0, s = r * (.1 + Math.random() * .22); this.bits.push({ plank, p: new THREE.Vector3(at.x + rnd(r * .6), at.y + rnd(r * .6), at.z + rnd(r * .6)), v: new THREE.Vector3(rnd(11), 3 + Math.random() * 13, 3 + rnd(10)), q: new THREE.Quaternion().random(), ax: new THREE.Vector3().randomDirection(), w: rnd(13), s: plank ? new THREE.Vector3(s * 3.4, s * 1.5, s * 1.6) : new THREE.Vector3(s, s * .8, s * .9), colour: pick(colours), life: 2.4 + Math.random() * 1.6 }); }
    this.cloud(at, r * 1.1, Math.ceil(8 * much), kind === 'bale' ? '#e8cf8a' : kind === 'rock' || kind === 'pup' ? SPRAY : DUST);
  }
  private cloud(at: P3, size: number, n: number, colour: string, up = 2.5) { for (let i = 0; i < n; i++) this.dust.add({ x: at.x + rnd(size * .6), y: at.y + rnd(size * .4), z: at.z + rnd(size * .6), vx: rnd(7), vy: up + rnd(2.5), vz: rnd(6), size: size * (.8 + Math.random()), grow: size * 1.7, colour, alpha: .5, life: .9 + Math.random() * .9, drag: 2.4 }); }
  private drops(at: P3, size: number, n: number) { for (let i = 0; i < n * (this.phone ? .5 : 1); i++) this.dust.add({ x: at.x + rnd(size), y: at.y + .3, z: at.z + rnd(size * .5), vx: rnd(6) * size, vy: (5 + Math.random() * 11) * Math.sqrt(size), vz: rnd(5), size: .5 + size * .5, grow: 2.4, colour: SPRAY, alpha: .75, life: .7 + Math.random() * .6, drag: .9, fall: 22 }); this.rings.add(at.x, at.z, 5.5 * size, 1.3, '#f2fbf8', SEA + .12); }
  private shake(v: number) { this.trauma = Math.min(1, this.trauma + v); }
  show(e: Happening) {
    const near = clamp(1 - (-e.z - 12) / 110, .1, 1);
    if (e.type === 'break') { this.burst(e, e.kind!, e.size); this.shake(.12 * near); }
    else if (e.type === 'hit') { for (let i = 0; i < 6; i++) this.glow.add({ x: e.x, y: e.y, z: e.z + 1, vx: rnd(16), vy: rnd(12) + 4, vz: 6 + rnd(6), size: .9, grow: -.6, colour: '#ffd9a0', life: .4, drag: 1.5, fall: 14 }); this.cloud(e, 1.1, 5, e.zone === 'legs' ? DUST : '#d9ece6'); this.burst(e, 'rock', .7 + e.size * .22); this.shake(.1 + e.size * .05 * near); if (e.size > 3 && !this.calm) this.pause(.1); }
    else if (e.type === 'fell') { this.burst(e, 'pup', 2.6 * e.size); this.burst(e, 'rock', 2.4 * e.size); this.shake(.35); this.pause(.22 * e.size); }
    else if (e.type === 'crack') { this.burst(e, 'rock', 1 + e.size * .7); this.shake(.14 * e.size); if (e.size > 1) this.pause(.12); }
    else if (e.type === 'roar') { this.burst(e, 'pup', 3); this.rings.add(e.x, e.z, 26, 1.4, '#c8f6ff', SEA + .3); this.shake(.8); this.pause(.3); V.set(e.x, e.y, e.z).project(this.camera); this.lens.set.shock.value.set(V.x * .5 + .5, V.y * .5 + .5, .01, .8); }
    else if (e.type === 'won') { this.shake(.4); this.pause(.4); }
    else if (e.type === 'arm') { this.burst(e, 'pup', 1.9 * e.size); }
    else if (e.type === 'blast') { this.flash.position.set(e.x, Math.max(2, e.y), e.z + 2); this.flash.intensity = 900; for (let i = 0; i < 26; i++) this.glow.add({ x: e.x + rnd(1.5), y: e.y + rnd(1.5), z: e.z + rnd(1.5), vx: rnd(17), vy: rnd(12) + 5, vz: rnd(15), size: 3 + Math.random() * 3.5, grow: 3, colour: pick(['#ff7a2a', '#ffb347', '#ff4d1f']), alpha: .8, life: .35 + Math.random() * .5, drag: 3 }); this.cloud(e, 3.2, 14, '#5b4c50', 6); this.rings.add(e.x, e.z, e.size, .7, '#ffd9a0', Math.max(SEA, floor(e.z)) + .3); this.shake(.55 * near); V.set(e.x, e.y, e.z).project(this.camera); this.lens.set.shock.value.set(V.x * .5 + .5, V.y * .5 + .5, .01, 1); }
    else if (e.type === 'land') { this.cloud(e, e.size * .8, 6, DUST); this.shake(.1 * near); }
    else if (e.type === 'step') { this.cloud({ x: e.x, y: .4, z: e.z }, 1.3 * e.size, 5, DUST, 1.5); this.shake(.13 * near * e.size); }
    else if (e.type === 'splash') this.drops(e, e.size, 9);
    else if (e.type === 'grab') this.cloud({ x: e.x, y: .5, z: e.z }, 1, 5, DUST);
    else if (e.type === 'catch') { this.shake(.25); this.pause(.12); this.cloud(e, 1, 6, SPRAY); }
    else if (e.type === 'punch') { this.cloud(e, 1.6, 8, '#d9ece6'); this.shake(.3); this.pause(.08); }
    else if (e.type === 'block') { this.shake(.5); this.pause(.12); }
    else if (e.type === 'struck') { this.shake(1); this.cloud({ x: 0, y: 11, z: -7 }, 1.5, 9, DUST); }
    else if (e.type === 'down') { this.shake(1); this.cloud({ x: 0, y: 3, z: -8 }, 3, 16, DUST, 5); }
  }
  private pause(t: number) { if (!this.calm) this.slowed = Math.max(this.slowed, t); }

  /** One piece of a limb, from one joint to the next. */
  private bone(b: Batch, a: THREE.Vector3, z: THREE.Vector3, thick: number, colour: string, over = 1.16, flat = 1) { D.subVectors(z, a); const long = D.length() || .01; Q.setFromUnitVectors(UP, D.divideScalar(long)); b.pose(V.addVectors(a, z).multiplyScalar(.5), Q, S.set(thick, long * .5 * over, thick * flat), colour); }
  private giant(g: Giant) {
    const { lump, hide, branch, kelp } = this.shapes, boss = g.breed === 'fathom', reef = g.breed === 'reefback' || boss, whole = clamp(g.hp / BREEDS[g.breed].hp, 0, 1), h = g.h * (this.ar ? clamp(g.age / 1.4, .02, 1) : 1), elder = g.breed === 'elder' || boss, thin = g.breed === 'slinger' ? .82 : elder ? 1.12 : reef ? 1.2 : 1, base = floor(g.z), skin = g.flash > .55 ? '#ffffff' : worn(boss ? FATHOM : elder ? ELDER : HIDES[g.colour], whole), coral = boss ? '#8fe6dc' : elder ? '#d8f2c0' : CORAL[g.colour], now = this.time.value;
    let tilt = 0, bend = .16, drop = 0; const s = Math.sin(g.stride), c = Math.cos(g.stride), late = clamp(g.t, 0, 9);
    if (g.state === 'reel') bend = -.42 * Math.sin(clamp(g.t / .75, 0, 1) * Math.PI) + .1; if (g.state === 'trip') { const k = Math.sin(clamp(late / 2.1, 0, 1) * Math.PI) ** .5; bend = .75 * k; drop = h * .17 * k; }
    if (g.state === 'fall') { tilt = -Math.min(1.5, late * late * 1.5); drop = Math.max(0, late - 1.5) * h * .24; } if (g.state === 'windup') bend = -.12 - .1 * late; if (g.state === 'swing') bend = .55;
    R.setFromAxisAngle(RIGHT, tilt); const lean = R.clone();
    // From the giant's own proportions to a place in the world: bends at the hip, then tips over as a whole.
    const at = (x: number, y: number, z: number) => { const up = Math.max(0, y - .44), b = bend; return new THREE.Vector3(x * h * thin, (y - up + up * Math.cos(b) - z * Math.sin(b) * (up ? 1 : 0)) * h - drop, (up ? z * Math.cos(b) + up * Math.sin(b) : z) * h).applyQuaternion(lean).add(W.set(g.x + Math.sin(g.stride * .5) * h * .012, base, g.z)); };
    const walk = g.state === 'walk' ? 1 : .15, head = at(Math.sin(now * 1.3 + g.id) * .01, .89, .07);
    this.bone(hide, at(0, .36, .02), at(0, .82, 0), h * .2 * thin, skin, 1.04, .95); hide.pose(at(0, .5, .05), R.setFromEuler(E.set(bend + tilt, .4, 0)), S.set(h * .225 * thin, h * .19, h * .2), skin);
    const shell = elder ? '#e9e2c6' : SHELLS[g.colour]; for (let i = 0; i < Math.ceil(whole * 5); i++) { const k = i / 4; lump.pose(at(0, .5 + k * .36, -.13 + k * .02), R.setFromEuler(E.set(bend + tilt - .5 + k * .9, 0, 0)), S.set(h * (.27 - k * .11) * thin, h * .085, h * (.17 - k * .05)), i % 2 ? shell : '#8a7a86'); }
    hide.pose(head, R.setFromEuler(E.set(bend * .5 + tilt, 2 + g.id, 0)), S.set(h * .125, h * .085, h * .105), skin); lump.pose(at(0, .845, .1), R, S.set(h * .085, h * .024 + h * .008 * Math.sin(now * 4 + g.id), h * .06), '#f2e6d2');
    const lit = g.state === 'fall' ? '#3a3020' : g.state === 'windup' ? '#ff5a2a' : boss ? '#7af0ff' : '#d8ff6a'; for (const x of elder ? [-.08, -.03, .03, .08] : [-.07, 0, .07]) { const p = at(x, Math.abs(x) > .04 ? .905 : .93, Math.abs(x) > .05 ? .15 : .175); this.eyes.pose(p, Q.identity(), S.setScalar(h * .0135), lit); if (g.state !== 'fall') this.glow.list.length < 280 && Math.random() < .25 && this.glow.add({ x: p.x, y: p.y, z: p.z + .3, size: h * .09, grow: 0, colour: lit, alpha: .22, life: .25 }); }
    // Wounds glow through the hide, one more for each share of strength lost.
    for (let i = 0; i < Math.floor((1 - whole) * 7); i++) { const a = model.hash(g.id * 3 + i) - .5, b = model.hash(g.id + i * 7), p = at(a * .3, .5 + b * .3, .2 - Math.abs(a) * .1); lump.pose(p, R.setFromEuler(E.set(bend, 0, a * 5)), S.set(h * .034, h * .011, h * .02), '#2a1c26'); this.eyes.pose(p.add(W.set(0, 0, h * .016)), R, S.set(h * .024, h * .005, h * .01), '#ff9a4a'); }
    // The reefback's coral plate, which loses a slab for every knock.
    if (reef) for (let i = 0; i < Math.ceil(g.plate / (boss ? BOSS_PLATE : PLATE) * 6); i++) { const x = (i % 2 - .5) * .24, y = .5 + Math.floor(i / 2) * .13; hide.pose(at(x, y, .23), R.setFromEuler(E.set(bend + tilt, i, x)), S.set(h * .15, h * .078, h * .05), i % 3 ? '#f0b8a0' : '#ffdcae'); branch.pose(at(x * 1.3, y + .02, .26), R.setFromEuler(E.set(1.1 + tilt, i, -x * 3)), S.setScalar(h * .1), coral); }
    for (const k of [-1, 1]) {
      const swing = s * k * walk, knee = at(k * .095, .24 + Math.max(0, c * k) * .035 * walk, .03 + swing * .09), foot = at(k * .105, Math.max(0, c * k) * .06 * walk + .02, swing * .17); this.bone(lump, at(k * .08, .46, 0), knee, h * .085 * thin, skin); this.bone(hide, knee, foot, h * .072 * thin, skin); lump.pose(foot, Q.identity(), S.set(h * .075, h * .04, h * .11), coral);
      // Arms: they hang and swing, pull back to strike, or hold a rock overhead. A lost arm leaves a stump.
      const shoulder = at(k * .2, .78, .01); hide.pose(shoulder, R.setFromEuler(E.set(k, g.id, 0)), S.setScalar(h * .066), skin); if (!(k < 0 ? g.left : g.right)) { branch.pose(shoulder, R.setFromEuler(E.set(0, g.id, -k * 1.4)), S.setScalar(h * .13), coral); continue; }
      let elbow = [k * .27, .6, -.02 - swing * .08], fist = [k * .27, .42, .07 - swing * .15]; const lead = g.right ? k > 0 : true;
      if (g.state === 'windup' && lead) { const u = clamp(late / 1.1, 0, 1); elbow = [k * (.27 + .07 * u), .6 + .28 * u, -.02 - .1 * u]; fist = [k * (.27 + .02 * u), .42 + .68 * u, .07 - .14 * u]; } if (g.state === 'swing' && lead) { elbow = [k * .2, .76, .2]; fist = [k * .02, .7, .43]; }
      if (g.state === 'sling' && (g.right ? k > 0 : true)) { const u = clamp(late / .8, 0, 1), loose = late > 1.9; elbow = loose ? [k * .22, .82, .16] : [k * .3, .6 + .28 * u, -.04]; fist = loose ? [k * .16, .74, .34] : [k * .3, .42 + .6 * u, .02 - .06 * u]; if (late > .5 && late < 1.9) { const p = at(fist[0], fist[1] + .09, fist[2]); this.shapes.boulder.pose(p, Q.identity(), S.setScalar(KINDS.rock.r), '#e08a78'); } }
      if (g.state === 'fall' || g.state === 'reel') { elbow = [k * .36, .74, .05]; fist = [k * .46, .86, .08]; }
      const e = at(elbow[0], elbow[1], elbow[2]), f = at(fist[0], fist[1], fist[2]); this.bone(lump, shoulder, e, h * .06 * thin, skin); this.bone(hide, e, f, h * .058 * thin, skin); lump.pose(f, R.setFromEuler(E.set(g.id, 0, k)), S.set(h * .066, h * .06, h * .066), coral);
      kelp.pose(e, R.setFromEuler(E.set(Math.sin(now * 2 + k + g.stride) * .2, k, 0)), S.set(h * .09, h * .17, h * .09), KELP[g.id % 3]);
    }
    for (let i = 0; i < (elder ? 7 : g.breed === 'slinger' ? 2 : 4); i++) { const a = model.hash(g.id + i), x = (i / (elder ? 6 : g.breed === 'slinger' ? 1 : 3) - .5) * (elder ? .4 : .34), top = Math.abs(x) < .1; branch.pose(at(x, top ? .95 : .8, -.04), R.setFromEuler(E.set(tilt - .25 + bend * .5, a * 6, -x * 3)), S.setScalar(h * (top && elder ? .24 : .1 + a * .1)), coral); }
    for (let i = 0; i < 7; i++) kelp.pose(at((i / 6 - .5) * .32, .56 + (i % 2) * .16, .13), R.setFromEuler(E.set(Math.sin(now * 1.7 + i + g.stride) * .14 + tilt * .5, i, 0)), S.set(h * .1, h * (.16 + model.hash(i + g.id) * .13), h * .1), KELP[(i + g.id) % 3]);
    if (g.z < RULES.shore - 7 && g.state !== 'fall' && Math.random() < .3) this.dust.add({ x: g.x + rnd(h * .16), y: SEA + .2, z: g.z + h * .1, vx: rnd(3), vy: 1.5, size: 1, grow: 2, colour: SPRAY, alpha: .5, life: .9 });
  }
  private pup(x: number, y: number, z: number, age: number, held: boolean, q: THREE.Quaternion, colour: number) {
    const { hide, lump, branch } = this.shapes, turn = q.clone(), at = (a: number, b: number, c: number) => new THREE.Vector3(a, b, c).applyQuaternion(turn).add(W.set(x, y, z)), kick = Math.sin(age * (held ? 19 : 9));
    hide.pose(at(0, .1, 0), turn, S.set(1.15, 1.2, 1.05), HIDES[colour % 4]); lump.pose(at(0, -.28, .86), turn, S.set(.5, held ? .22 : .1, .3), '#2b2430'); for (const k of [-1, 1]) { this.eyes.pose(at(k * .42, .42, .92), Q.identity(), S.setScalar(.17), '#d8ff6a'); this.bone(lump, at(k * .5, -.7, 0), at(k * .55, -1.45, kick * k * .5), .3, CORAL[colour % 4]); this.bone(lump, at(k * 1.05, .1, .1), at(k * 1.5, held ? .7 + kick * .3 : -.3, .3 - kick * k * .4), .22, CORAL[colour % 4]); branch.pose(at(k * .35, 1.05, 0), turn, S.setScalar(.85), CORAL[colour % 4]); }
  }
  private things() {
    const { shapes, spots, fight } = this;
    for (const t of fight.things) {
      if (t.state === 'fly' || t.state === 'foe') Q.setFromAxisAngle(V.set(Math.cos(t.turn), .25, Math.sin(t.turn)).normalize(), t.tumble).multiply(R.setFromAxisAngle(UP, t.turn)); else Q.setFromEuler(E.set(t.state === 'held' ? .16 : 0, t.turn, t.state === 'held' ? Math.sin(t.age * 3) * .05 : 0));
      V.set(t.x, t.y, t.z); const white = '#ffffff';
      if (t.kind === 'pup') { if (t.state === 'walk') Q.setFromAxisAngle(V.set(0, 0, 1), Math.sin(t.age * 7) * .14); else if (t.state === 'held') Q.setFromAxisAngle(UP, .4 + Math.sin(t.age * 9) * .3); this.pup(t.x, t.y, t.z, t.age, t.state === 'held', Q, t.colour); }
      else if (t.kind === 'limb') { const { hide, lump } = shapes, turn = Q.clone(), at = (x: number, y: number) => new THREE.Vector3(x, y, 0).applyQuaternion(turn).add(W.set(t.x, t.y, t.z)), skin = HIDES[t.colour] ?? (t.colour === 5 ? FATHOM : ELDER); this.bone(lump, at(-2.1, -.2), at(0, .35), .72, skin); this.bone(hide, at(0, .35), at(1.8, -.1), .66, skin); lump.pose(at(2.2, -.15), turn, S.setScalar(.8), CORAL[t.colour] ?? '#d8f2c0'); }
      else if (t.kind === 'rock') { shapes.boulder.pose(V, Q, S.setScalar(KINDS.rock.r), '#e08a78'); if (t.state === 'foe') { this.glow.add({ x: t.x, y: t.y, z: t.z - 1, size: 2.4, grow: -2, colour: '#ff7a4a', alpha: .4, life: .4 }); spots.pose(V, R.copy(this.camera.quaternion), S.setScalar(KINDS.rock.r * (1.5 + clamp((-t.z - 8) / 30, 0, 2))), '#ffcf5a'); } }
      else { const k = (t.kind === 'boulder' ? KINDS.boulder.r * .95 : 1) * (this.ar ? clamp(t.age * 2, .02, 1) : 1); shapes[t.kind].pose(V, Q, S.setScalar(k), t.kind === 'house' ? WALLS[t.colour] : white); }
      if (t.state === 'fly' && Math.hypot(t.vx, t.vz) > 30 && Math.random() < .5) this.dust.add({ x: t.x, y: t.y, z: t.z, size: .8, grow: 1.6, colour: '#f4ead8', alpha: .28, life: .5 });
    }
  }

  /** Your own hands, in slate and moss, joint for joint where the camera sees them. */
  private hands(list: Shown[], dt: number) {
    const { stone, lump } = this.shapes, { camera } = this;
    for (const [n, w] of this.wrists.entries()) {
      const side = n ? 1 : -1, h = list.find((o) => o.side === side); w.lunge = Math.max(0, w.lunge - dt * 3.4); if (!h) { w.live = false; continue; }
      const punch = Math.sin(w.lunge * Math.PI) * 6, fresh = !w.live, k = fresh ? 1 : ease(h.pts ? 40 : 26, dt), joints = this.joints[n]; w.live = true;
      if (h.pts) h.pts.forEach((p, i) => joints[i].lerp(this.place(p, CFG.hands + punch + (i > 4 && (i - 1) % 4 ? .1 * ((i - 1) % 4) : 0), V), k));
      else {
        this.place(h.at, CFG.hands + punch, W); if (fresh) w.at.copy(W); else w.at.lerp(W, k); const turn = Q.copy(camera.quaternion).multiply(R.setFromEuler(E.set(-.22 - h.shut * .3, side * .12, -side * .16))).clone();
        joints.forEach((j, i) => { const a = OPEN[i], b = SHUT[i]; j.set((a[0] + (b[0] - a[0]) * h.shut) * side, a[1] + (b[1] - a[1]) * h.shut - .95, a[2] + (b[2] - a[2]) * h.shut).multiplyScalar(CFG.size).applyQuaternion(turn).add(w.at); });
      }
      const j = joints, size = Math.max(.6, j[0].distanceTo(j[9]) / 1.55), shade = (i: number) => SLATE[i % 3];
      for (const [f, line] of FINGERS.entries()) for (let i = 0; i < 3; i++) this.bone(stone, j[line[i]], j[line[i + 1]], size * [.23, .2, .165][i] * (f === 4 ? .84 : f ? 1 : 1.12), shade(f + i), 1.22);
      for (const [f, i] of [[1, 5], [2, 9], [3, 13], [4, 17]]) { this.bone(stone, j[0], j[i], size * .27, shade(f), 1.05); stone.pose(j[i], R.setFromEuler(E.set(f, i, 0)), S.setScalar(size * .235), shade(f + 1)); }
      this.bone(stone, j[0], j[1], size * .3, shade(1), 1.2); stone.pose(j[0], Q.identity(), S.setScalar(size * .4), shade(2));
      // The forearm runs back past the edge of the picture, with moss and heather growing on it.
      const elbow = new THREE.Vector3(side * 4.4, -6.6, -4).applyQuaternion(camera.quaternion).add(camera.position), arm = (t: number) => new THREE.Vector3().lerpVectors(j[0], elbow, t);
      for (let i = 0; i < 4; i++) this.bone(stone, arm(i * .24 - .03), arm(i * .24 + .28), size * (.42 + i * .1), shade(i), 1.12);
      for (let i = 0; i < 9; i++) { const p = arm(.06 + i * .09), r = size * (.42 + i * .035), a = model.hash(i + n * 9) * 2.4 - 1.2; lump.pose(p.add(V.set(Math.sin(a) * r * .86, Math.cos(a) * r * .86, .2 * r).applyQuaternion(camera.quaternion)), R.setFromEuler(E.set(i, a, 0)), S.set(size * .3, size * .13, size * .34), i % 3 === 2 ? '#a679b8' : i % 2 ? '#6f8f3a' : '#86a548'); }
    }
  }
  private pieces(dt: number) {
    const { stone, plank } = this.shapes; for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i]; b.life -= dt; if (b.life < 0) { this.bits[i] = this.bits[this.bits.length - 1]; this.bits.pop(); continue; }
      b.v.y -= 28 * dt; b.p.addScaledVector(b.v, dt); const low = floor(b.p.z) + b.s.y; if (b.p.y < low) { if (b.p.z < RULES.shore - 7) b.life = Math.min(b.life, .3); b.p.y = low; b.v.y *= -.36; b.v.x *= .66; b.v.z *= .66; b.w *= .5; }
      if (Math.abs(b.w) > .1) b.q.premultiply(Q.setFromAxisAngle(b.ax, b.w * dt)); (b.plank ? plank : stone).pose(b.p, b.q, S.copy(b.s).multiplyScalar(Math.min(1, b.life * 2.5)), b.colour);
    }
  }

  /** `real` is time passed on the clock; the fight itself may be running slower. */
  frame(real: number, hands: Shown[]) {
    const { fight, camera, lens } = this, dt = real * this.tempo, now = (this.time.value += dt); this.slowed -= real; this.rested += real;
    for (const e of fight.take()) this.show(e);
    this.trauma = Math.max(0, this.trauma - real * 1.5); this.slump += ((fight.over ? 1 : 0) - this.slump) * ease(fight.over ? 2.2 : 5, real); const k = this.calm ? 0 : this.trauma ** 2, { eye } = RULES;
    camera.position.set(eye.x + Math.sin(now * .5) * .12, eye.y + Math.sin(now * .9) * .1 - this.slump * 8.5, eye.z); camera.rotation.set(CFG.look + this.slump * .5 + Math.sin(now * 31) * .022 * k, Math.sin(now * 27 + 1) * .022 * k, Math.sin(now * 23 + 2) * .03 * k + this.slump * .28); camera.updateMatrixWorld();
    for (const b of Object.values(this.shapes)) b.start(); this.eyes.start(); this.spots.start();
    for (const g of fight.giants) this.giant(g); this.things(); this.hands(hands, real); this.pieces(dt);
    for (const b of Object.values(this.shapes)) b.done(); this.eyes.done(); this.spots.done();
    // Snow, or embers on the black beach.
    const { falls } = this.look; if (falls && dt && !this.ar) for (let i = Math.random() < .5 ? 1 : 2; i > 0; i--) { const deep = -9 - Math.random() * 34, ember = falls !== '#ffffff'; (ember ? this.glow : this.dust).add({ x: rnd(8 - deep * .8), y: ember ? 1 + Math.random() * 6 : 12 + Math.random() * 10, z: deep, vx: 2 + rnd(1.5), vy: ember ? 2.4 + rnd(1) : -4.5 + rnd(1), vz: rnd(1), size: ember ? .16 : .22, grow: 0, colour: falls, alpha: .85, life: 2.6 }); }
    this.rings.step(dt); this.dust.step(dt); this.glow.step(dt, (write) => { if (!this.ar) write(this.lamp.x, this.lamp.y, this.lamp.z, 7 + Math.sin(now * 2) * 2.5, LAMP, .8); });
    this.flash.intensity *= Math.exp(-dt * 7); const { shock } = lens.set; shock.value.z += dt * 1.5; shock.value.w *= Math.exp(-dt * 4); lens.set.time.value = now; lens.set.bright.value = 1 + this.trauma * .1;
    this.gl.info.reset(); lens.render(this.scene, camera); this.adapt(real * 1000);
  }
  /** Lowers sharpness, then effects, while the picture cannot keep up. */
  private adapt(gap: number) {
    const { gaps } = this; if (gaps.done || this.rested < 0 || !gap || gap > 90) return; gaps.sum += gap; if (++gaps.n < 100) return; const mean = gaps.sum / gaps.n; gaps.sum = gaps.n = 0;
    if (mean < (this.seeing ? CFG.slowCamera : CFG.slow)) return; if (this.ratio > .95) this.ratio *= .84; else if (this.level > 0) this.level--; else if (this.ratio > .7) this.ratio *= .84; else { gaps.done = true; return; } this.resize();
  }
  load() { const { calls, triangles } = this.gl.info.render; return { calls, triangles, bits: this.bits.length, ratio: this.ratio, level: this.level }; }
  dispose() { this.scene.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; o.geometry.dispose(); for (const m of [o.material].flat()) { m.uniforms?.map?.value?.dispose(); m.dispose(); } if (o instanceof THREE.InstancedMesh) o.dispose(); }); this.mask?.dispose(); this.lens.dispose(); this.env.dispose(); this.sun.shadow.map?.dispose(); this.gl.dispose(); }
}
/** Hide darkens as a giant tires. */
const worn = (colour: string, whole: number) => `#${TINT.set(colour).lerp(BRUISE, (1 - whole) * .5).getHexString()}`, TINT = new THREE.Color(), BRUISE = new THREE.Color('#3a2734');
type Air = Record<'haze' | 'low' | 'high' | 'cloud', { value: THREE.Color }>;
const LAMP = new THREE.Color('#ffd98a').multiplyScalar(2);

const NOISE = `float h3(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
/** A solid surface with grain and small bumps, so nothing looks like plastic. The grain sticks to each copy as it moves. */
function matter(rough: number, metal = 0, wash?: { value: THREE.Vector4 }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal }); m.customProgramCacheKey = () => (wash ? 'heavyhand-washed' : 'heavyhand');
  m.onBeforeCompile = (c) => {
    if (wash) c.uniforms.wash = wash;
    c.vertexShader = c.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGrain;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vGrain = position;
      #ifdef USE_INSTANCING
        vGrain *= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      #endif`);
    c.fragmentShader = c.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vGrain; ${wash ? 'uniform vec4 wash;' : ''} ${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float grain = n3(vGrain * 2.3) * .55 + n3(vGrain * 7.) * .3 + n3(vGrain * 21.) * .15; ${wash ? 'diffuseColor.rgb = mix(diffuseColor.rgb, wash.rgb * (.72 + .7 * dot(diffuseColor.rgb, vec3(.2126, .7152, .0722))), wash.a);' : ''} diffuseColor.rgb *= .62 + grain * .74;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (grain - .5) * .35, .08, 1.);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 px = dFdx(vViewPosition), py = dFdy(vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1), hx = dFdx(grain), hy = dFdy(grain); vec3 g = sign(det) * (hx * r1 + hy * r2); normal = normalize(abs(det) * normal + g * .16); }`);
  };
  return m;
}
/** One colour at the horizon, another above, and long torn clouds lit from below. */
function sky(time: THREE.IUniform, air: Air) {
  return new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { time, sun: { value: SUN }, ...air }, vertexShader: 'varying vec3 v; void main() { v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float time; uniform vec3 sun, haze, low, high, cloud; varying vec3 v; ${NOISE} float puff(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * n3(vec3(p, time * .012 + float(i) * 3.)); p = p * 2.07 + 7.; a *= .5; } return s; }
      void main() { vec3 d = normalize(v); float y = max(d.y, 0.); vec3 c = mix(haze, low, smoothstep(0., .07, y) * smoothstep(.3, .06, y) * .7); c = mix(c, high, smoothstep(.06, .62, y)); vec2 p = d.xz / (y + .11);
        float k = puff(p * vec2(.55, 1.25) + vec2(time * .006, 0.)), dense = smoothstep(.47, .74, k) * smoothstep(.015, .16, y), under = puff(p * vec2(.55, 1.25) + sun.xz * .22); c = mix(c, mix(mix(high, haze, .5), cloud * 1.2, clamp(.55 + (k - under) * 3.5, 0., 1.)), dense * .88);
        float s = max(0., dot(d, sun)); c += vec3(1., .72, .42) * (pow(s, 12.) * .4 + pow(s, 900.) * 40.); gl_FragColor = vec4(d.y < 0. ? mix(haze, vec3(.3, .34, .3), min(1., -d.y * 3.)) : c, 1.); }` });
}
/** The sea: rolling ripples, sky in the flat parts, foam along the beach. */
function water(time: THREE.IUniform, air: Air) {
  return new THREE.ShaderMaterial({ transparent: true, uniforms: { time, sun: { value: SUN }, ...air }, vertexShader: 'varying vec3 w; void main() { vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `uniform float time; uniform vec3 sun, haze, low, high; varying vec3 w; ${NOISE} float tide(vec2 p) { return n3(vec3(p * .16 + vec2(0., time * .22), time * .13)) * 1.6 + n3(vec3(p * .5 + vec2(time * .1, time * .4), time * .3)) * .6 + n3(vec3(p * 1.7 + vec2(0., time * .7), time * .5)) * .2; }
      void main() { vec3 to = cameraPosition - w; float d = length(to); to /= d; float calm = 1. / (1. + d * .018), e = .12 + d * .004, h = tide(w.xz); vec3 n = normalize(vec3((h - tide(w.xz + vec2(e, 0.))) / e * calm, 1.5, (h - tide(w.xz + vec2(0., e))) / e * calm));
        float f = .03 + .97 * pow(1. - max(0., dot(n, to)), 5.), out_ = -47. - w.z; vec3 deep = mix(vec3(.16, .42, .42), vec3(.03, .14, .2), smoothstep(6., 46., out_)), up = mix(low, high, clamp(reflect(-to, n).y * 2., 0., 1.)); vec3 c = mix(deep * (.75 + h * .22), up, f * .85);
        c += vec3(1., .8, .55) * pow(max(0., dot(reflect(-to, n), sun)), 180.) * 5.; float beat = out_ - 8. + sin(time * .7 + w.x * .07) * 1.3 + n3(vec3(w.xz * .3, time * .2)) * 3., foam = smoothstep(1.6, .0, abs(beat - 2.)) * .9 + smoothstep(.9, .0, abs(beat - 6.5)) * .5 + smoothstep(1.42, 1.7, h) * .35 * calm; c = mix(c, vec3(.96, .98, .96), clamp(foam * smoothstep(.25, .6, n3(vec3(w.xz * 1.3, time * .4))), 0., 1.));
        c = mix(c, haze, 1. - exp(-d * d * .0062 * .0062)); gl_FragColor = vec4(c, smoothstep(5.5, 12., out_) * .3 + .68); }` });
}
