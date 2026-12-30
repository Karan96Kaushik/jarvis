import * as THREE from 'three';
import { Puffs, Rings } from '../palmstead/effects';
import { Batch } from '../palmstead/shapes';
import type { Quality } from '../quality';
import type { Mask } from '../tracking/people';
import type { Pt } from '../tracking/types';
import { Lens } from '../wrecklight/lens';
import type { Room } from '../palmstead/sky';
import { BOSS_PLATE, BREEDS, CFG as RULES, FEMALE_GUARD, floor, KINDS, PLATE, SEA, type Fight, type Giant, type Happening, type Kind, type P3 } from './fight';
import type { Eye, Shown } from './grip';
import type { Place } from './levels';
import * as model from './models';

/** Values worth tuning. */
const CFG = { fov: 60, look: -.14, tilt: .2, widen: 16,   // how far the view tips up and opens out for a giant too tall to fit
  hands: 8, size: 1.75, bits: 420, bitsPhone: 200, grass: 2200, grassPhone: 800, slow: 21, slowCamera: 42,
  stand: [27, 32],   // people in the picture stand this deep: nearer things pass in front of them, further ones behind
  hide: .8 };        // how much a person hides. The rest shows through, so a Titan behind you is not lost

const PURE_SKINS = ['#e8c6b2', '#dfb8a1', '#d4aa93', '#eccdb9'];
const HAIR = ['#2c221b', '#473324', '#634c33', '#1f1c1b'];
const BEAST_FUR = '#4b3424', ARMORED_MUSCLE = '#942525', COLOSSAL_MUSCLE = '#a82222', FEMALE_MUSCLE = '#a62c2c', FEMALE_SKIN = '#edd2be', ABERRANT_SKIN = '#d8b4a4';
const ARMOUR_IVORY = ['#f0e4cc', '#e2d4b8', '#d6c6a8'], CRYSTAL = ['#bfeaff', '#9ad9fa', '#d8f4ff'], STEAM = '#f4f7f8';
const ATTACK_FLESH = ['#e0baa3', '#d4ab92', '#c79c83'], HARDEN = '#cceeff';
const WALLS = ['#f0e4cc', '#e8d7bc', '#dfd0b8', '#ebd9be', '#e2d6c8'];
const DUST = '#c7b8a2', SPRAY = '#e8f0ee', SUN = new THREE.Vector3(-.52, .52, .42).normalize(), HAZE = '#d8cfc6';

const BITS: Record<Kind, [string[], number]> = {
  boulder: [['#b8b0a3', '#968f84', '#d8d0c2'], 13],
  rock: [['#9c958a', '#7c766e', '#cfc7b8'], 14],
  bale: [['#d9a93f', '#e8c566', '#b88628'], 20],
  tree: [['#6d8a3b', '#516e2e', '#523c2d'], 18],
  cart: [['#94653d', '#c4cdd4', '#5e4028'], 16],
  boat: [['#6c4d35', '#dcd0b8', '#4e3726'], 20],
  house: [['#f0e4cc', '#b8533a', '#4a3425', '#847d75'], 34],
  barrel: [['#b83228', '#5a3a28', '#2e2c30'], 11],
  bell: [['#f2c86e', '#b88534'], 9],
  spear: [['#ffaa38', '#dfe6ec', '#c93828', '#d4a648'], 16],
  abnormal: [['#e8c6b2', '#942525', '#f4f7f8'], 14],
  limb: [['#e0baa3', '#942525', '#f4f7f8'], 15],
};

/** Visual atmosphere for each canonical Attack on Titan battlefield. */
type Look = { haze: string; low: string; high: string; cloud: string; sun: string; power: number; soft: number; thick: number; ground: [string, number]; grass: [number, number, number] | null; water: boolean; flare: string; mode: 'district' | 'forest' | 'plains'; falls?: string };
const LOOKS: Record<Place, Look> = {
  trost: { haze: HAZE, low: '#fbd3a8', high: '#6d94c4', cloud: '#fff9eb', sun: '#ffe3bd', power: 3.7, soft: .82, thick: .0048, ground: ['#ffffff', 0], grass: [1, 1, 1], water: true, flare: '#4db86e', mode: 'district' },
  forest: { haze: '#5a6e54', low: '#e6e4ad', high: '#2a4734', cloud: '#e6edd4', sun: '#f7efb8', power: 3.2, soft: .74, thick: .0062, ground: ['#5d7040', .52], grass: [.82, 1.05, .64], water: false, flare: '#4db86e', mode: 'forest' },
  plains: { haze: '#d6e3df', low: '#dff0e8', high: '#4b8ac7', cloud: '#ffffff', sun: '#fff6e0', power: 4.3, soft: .92, thick: .0038, ground: ['#b8c98e', .42], grass: [1.05, 1.1, .92], water: false, flare: '#d94c38', mode: 'plains' },
  shiganshina: { haze: '#8c5244', low: '#ff8a48', high: '#3c253c', cloud: '#ff9a66', sun: '#ff9858', power: 3.4, soft: .62, thick: .0068, ground: ['#5a4944', .68], grass: [1.05, .48, .44], water: true, flare: '#342e2e', mode: 'district', falls: '#ffaa5e' },
  colossal: { haze: '#9e8e8a', low: '#cf9884', high: '#2f3240', cloud: '#d4c6c0', sun: '#ffd0b0', power: 2.9, soft: .72, thick: .0064, ground: ['#8f8783', .58], grass: [.75, .72, .7], water: true, flare: '#d94c38', mode: 'district', falls: '#efeae4' },
};

const rnd = (n: number) => (Math.random() - .5) * 2 * n, pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)], clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const V = new THREE.Vector3(), W = new THREE.Vector3(), D = new THREE.Vector3(), S = new THREE.Vector3(), Q = new THREE.Quaternion(), R = new THREE.Quaternion(), E = new THREE.Euler(), UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0), FWD = new THREE.Vector3(0, 0, 1);
type Bit = { plank: boolean; p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; ax: THREE.Vector3; w: number; s: THREE.Vector3; colour: string; life: number };
type Bolt = { x: number; z: number; life: number; max: number; seed: number };
type Shape = 'sinew' | 'slab' | 'lump' | 'hide' | 'branch' | 'kelp' | 'stone' | 'plank' | 'boulder' | 'bale' | 'tree' | 'cart' | 'boat' | 'house' | 'barrel' | 'bell' | 'spear';

/** Joints of a hand, as a share of its size: right hand, back towards you, wrist at the origin. x right, y up, z towards you. */
const OPEN: number[][] = [[0, 0, 0], [-.27, .2, -.04], [-.47, .43, -.1], [-.6, .64, -.14], [-.68, .83, -.18], [-.27, .86, 0], [-.33, 1.15, -.05], [-.36, 1.36, -.12], [-.37, 1.53, -.2], [-.07, .91, .03], [-.08, 1.25, -.03], [-.08, 1.48, -.1], [-.08, 1.66, -.2], [.13, .86, .02], [.17, 1.16, -.04], [.19, 1.37, -.11], [.2, 1.53, -.2], [.31, .76, -.02], [.39, .99, -.07], [.43, 1.15, -.13], [.46, 1.28, -.2]];
const SHUT = OPEN.map((p, i) => { if (i < 2) return p; if (i < 5) return [[-.42, .42, -.24], [-.38, .62, -.44], [-.22, .74, -.58]][i - 2]; const k = (i - 5) % 4, b = OPEN[i - k]; return [b[0] * (1 - k * .06), b[1] + [0, .3, .26, .03][k], b[2] - [0, .12, .44, .54][k]]; });
const FINGERS = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];

/** Draws the Attack on Titan battlefield from behind Eren's Attack Titan eyes. */
export class Scene implements Eye {
  private gl: THREE.WebGLRenderer; private scene = new THREE.Scene(); private camera = new THREE.PerspectiveCamera(CFG.fov, 1, .4, 520); private lens: Lens; private time = { value: 0 };
  private shapes: Record<Shape, Batch>; private eyes: Batch; private spots: Batch; private bars: Batch; private dust: Puffs; private glow: Puffs; private rings: Rings; private dome: THREE.Mesh; private env: THREE.WebGLRenderTarget; private sun = new THREE.DirectionalLight('#ffe3bd', 3.7); private flash = new THREE.PointLight('#ffdd66', 0, 110, 1.2); private lamp = new THREE.Vector3();
  private bits: Bit[] = []; private bolts: Bolt[] = []; private joints = [-1, 1].map(() => OPEN.map(() => new THREE.Vector3())); private wrists = [-1, 1].map(() => ({ at: new THREE.Vector3(), lunge: 0, live: false }));
  private trauma = 0; private slump = 0; private wide = CFG.fov; private slowed = 0; private rested = 9; private ratio: number; private level: number; private gaps = { sum: 0, n: 0, done: false, first: null as { mean: number; ratio: number; level: number } | null }; private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private fight: Fight; private seeing: boolean; private phone: boolean;
  /** Everything that belongs to the walled district / forest, hidden when playing in AR. */
  private outdoors: THREE.Object3D[] = []; private wallMesh!: THREE.Mesh; private districtMesh!: THREE.Mesh; private forestMesh!: THREE.Mesh; private woodsMesh!: THREE.Object3D; private canal!: THREE.Mesh; private ground!: THREE.Mesh; private fill!: THREE.DirectionalLight; private ar = false; private mask: THREE.DataTexture | null = null; private seen = 0;
  private wash = { value: new THREE.Vector4(1, 1, 1, 0) }; private turf!: THREE.MeshStandardMaterial; private meadow!: THREE.Object3D; private look = LOOKS.trost; private air: Air;
  /** True when something has changed that a paused picture does not show yet. */
  stale = true;

  constructor(canvas: HTMLCanvasElement, fight: Fight, seeing: boolean, phone: boolean, quality: Quality = 'auto') {
    this.fight = fight; this.seeing = seeing; this.phone = phone; this.gaps.done = quality === 'best'; const plain = phone || seeing, { scene } = this;
    this.gl = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'high-performance' }); this.gl.toneMapping = THREE.NoToneMapping; this.gl.info.autoReset = false; this.gl.shadowMap.enabled = true;
    this.ratio = Math.min(devicePixelRatio || 1, seeing ? 1 : phone ? 1.3 : 1.5); this.level = plain ? 1 : 2; this.lens = new Lens(this.gl, plain ? 2 : 4); this.lens.set.me.value.set(0, -999, 0); this.lens.set.split.value = .08; this.lens.set.ink.value = plain ? 1 : 1.25; this.lens.set.fold.value.set(1, 1, this.camera.near, this.camera.far);
    this.camera.rotation.order = 'YXZ'; scene.fog = new THREE.FogExp2(HAZE, .0048); this.air = { haze: { value: new THREE.Color(HAZE) }, low: { value: new THREE.Color() }, high: { value: new THREE.Color() }, cloud: { value: new THREE.Color() } };

    this.dome = new THREE.Mesh(new THREE.SphereGeometry(480, 32, 20), sky(this.time, this.air)); this.dome.renderOrder = -10; this.dome.frustumCulled = false;
    this.env = this.surround();
    const { sun } = this; sun.position.copy(SUN).multiplyScalar(95).add(V.set(0, 0, -40)); sun.target.position.set(0, 0, -40); sun.castShadow = true; sun.shadow.mapSize.setScalar(plain ? 1024 : 2048); Object.assign(sun.shadow.camera, { left: -54, right: 54, top: 48, bottom: -48, near: 5, far: 210 }); sun.shadow.bias = -.0005; sun.shadow.normalBias = .09;
    const back = new THREE.DirectionalLight('#b4cae0', .85); back.position.set(40, 34, -60); scene.add(this.dome, sun, sun.target, back, this.flash); this.fill = back;

    const rough = matter(.86), fleshMat = matter(.68), muscleMat = matter(.52), plateMat = matter(.36, .08), smooth = matter(.62);
    const batch = (g: THREE.BufferGeometry, most: number, m: THREE.Material = smooth, casts = true) => new Batch(g, m, most, scene, casts);
    this.shapes = {
      lump: batch(model.lump(!plain), 420, fleshMat),
      sinew: batch(model.sinew(!plain), 160, fleshMat), slab: batch(model.slab(!plain), 200, fleshMat),
      hide: batch(model.hide(!plain), 260, muscleMat),
      branch: batch(model.branch(), 220, plateMat),
      kelp: batch(model.kelp(), 220, rough, !plain),
      stone: batch(model.stone(), 140, fleshMat),
      plank: batch(model.plank(), 260, rough, !plain),
      boulder: batch(model.boulder(!plain), 420, rough),
      bale: batch(model.bale(), 24, rough), tree: batch(model.tree(), 90, rough), cart: batch(model.cart(), 24), boat: batch(model.boat(), 24), house: batch(model.house(), 24, rough), barrel: batch(model.barrel(), 24), bell: batch(model.bell(), 24, matter(.28, .85)), spear: batch(model.spear(), 24, matter(.32, .72)),
    };
    this.eyes = new Batch(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff').multiplyScalar(4.8), fog: false }), 220, scene, false);
    this.spots = new Batch(new THREE.TorusGeometry(1, .035, 6, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff').multiplyScalar(2.4), transparent: true, depthTest: false, fog: false }), 48, scene, false); this.spots.mesh.renderOrder = 6;
    this.bars = new Batch(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false }), 90, scene, false); this.bars.mesh.renderOrder = 7;
    this.dust = new Puffs(phone ? 190 : 380, false, scene); this.dust.light.value.set('#fff5ea'); this.glow = new Puffs(phone ? 180 : 340, true, scene); this.rings = new Rings(scene);

    const washed = matter(.86, 0, this.wash); this.turf = matter(.86);
    const earth = new THREE.Mesh(model.land(), washed), { wall, district, lamp } = model.fixtures();
    const wallMesh = new THREE.Mesh(wall, washed), districtMesh = new THREE.Mesh(district, washed), forestMesh = new THREE.Mesh(model.forestFixtures(), washed);
    this.lamp.copy(lamp); earth.receiveShadow = wallMesh.receiveShadow = wallMesh.castShadow = districtMesh.receiveShadow = districtMesh.castShadow = forestMesh.receiveShadow = forestMesh.castShadow = true;
    this.wallMesh = wallMesh; this.districtMesh = districtMesh; this.forestMesh = forestMesh;
    // Shallow Trost / Shiganshina district canal crossing the avenue between z = -47 and z = -69
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(240, 23, 1, 1).rotateX(-Math.PI / 2).translate(0, SEA, -58), water(this.time, this.air)); sea.renderOrder = 1; this.canal = sea;
    scene.add(earth, wallMesh, districtMesh, forestMesh, sea);

    const grass = new Batch(model.tuft(), this.turf, phone ? CFG.grassPhone : CFG.grass, scene, false); grass.start();
    for (let i = 0; i < (phone ? CFG.grassPhone : CFG.grass); i++) {
      const z = -7 - Math.random() ** 1.2 * 116, x = rnd(32 + Math.random() * 28);
      if (Math.abs(x - Math.sin(z * .05) * 2.2) < 18.5 || (z < RULES.shore + 1 && z > RULES.canalEnd - 1)) continue;
      grass.add(x, model.high(x, z) - .05, z, .85, .5 + Math.random() * .65, .85, pick(['#7d9640', '#8fa349', '#647d34']), Math.random() * 6);
    } grass.done();

    // Paradis forest trees flanking the district walls
    const woods = new Batch(model.tree(), washed, 76, scene); woods.start();
    for (let i = 0; i < 180; i++) {
      const x = (i % 2 ? 1 : -1) * (34 + Math.random() * 52), z = -14 - Math.random() * 112, y = model.high(x, z);
      if (y < -.1 || y > 16) continue; const k = 1.0 + Math.random() * .95;
      woods.add(x, y + k * 1.75, z, k, k, k, '#ffffff', Math.random() * 6);
    } woods.done();

    // In AR only shadows fall on the floor. The floor itself is whatever the camera sees.
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 170).rotateX(-Math.PI / 2).translate(0, .02, -70), new THREE.ShadowMaterial({ opacity: .42, fog: false, depthWrite: false })); this.ground.receiveShadow = true; this.ground.visible = false; scene.add(this.ground);
    this.meadow = grass.mesh; this.woodsMesh = woods.mesh; this.outdoors = [this.dome, earth, wallMesh, districtMesh, forestMesh, sea, grass.mesh, woods.mesh];
    this.travel('trost'); this.resize(); this.gl.compile(scene, this.camera);
  }
  /** The sky as light and reflections. */
  private surround() { const studio = new THREE.Scene(), maker = new THREE.PMREMGenerator(this.gl), copy = this.dome.clone(); copy.visible = true; studio.add(copy); const env = maker.fromScene(studio, .02, 1, 900); maker.dispose(); this.scene.environment = env.texture; return env; }
  /** Moves the battle to another district along the Walls. */
  travel(where: Place) {
    const k = (this.look = LOOKS[where]), { air } = this; air.haze.value.set(k.haze); air.low.value.set(k.low); air.high.value.set(k.high); air.cloud.value.set(k.cloud); this.scene.fog!.color.set(k.haze);
    const g = new THREE.Color(k.ground[0]); this.wash.value.set(g.r, g.g, g.b, k.ground[1]); if (k.grass) this.turf.color.setRGB(...k.grass); this.env.dispose(); this.env = this.surround(); this.clear = this.ar; this.stale = true;
  }
  /** AR: takes the walled district away, so the Titans advance across your own room. */
  set clear(on: boolean) {
    this.ar = on; for (const o of this.outdoors) o.visible = !on;
    if (!on) {
      const m = this.look.mode;
      this.wallMesh.visible = m !== 'forest';
      this.districtMesh.visible = m === 'district';
      this.forestMesh.visible = m === 'forest';
      this.woodsMesh.visible = m !== 'forest';
      if (!this.look.grass) this.meadow.visible = false;
      if (!this.look.water) this.canal.visible = false;
    }
    this.stale = true; this.ground.visible = on; (this.scene.fog as THREE.FogExp2).density = on ? 0 : this.look.thick; if (!on) this.match(null);
  }
  get clear() { return this.ar; }
  /** Puts people from the camera picture in front of whatever is further off. `vw` and `vh` are the size of the video. */
  crowd(m: Mask | null, vw: number, vh: number) {
    const u = this.lens.set; if (!m || !this.ar || !vw || !vh) { u.stand.value.z = 0; return; }
    if (!this.mask || this.mask.image.width !== m.w || this.mask.image.height !== m.h) { this.mask?.dispose(); this.mask = new THREE.DataTexture(m.data, m.w, m.h, THREE.RedFormat); this.mask.magFilter = this.mask.minFilter = THREE.LinearFilter; this.seen = 0; }
    if (this.seen !== m.n) { this.seen = m.n; this.mask.image.data = m.data; this.mask.needsUpdate = true; }
    const k = Math.max(innerWidth / vw, innerHeight / vh); u.crowd.value = this.mask; u.fold.value.set(innerWidth / (vw * k), innerHeight / (vh * k), this.camera.near, this.camera.far); u.stand.value.set(CFG.stand[0], CFG.stand[1], CFG.hide);
  }
  /** Lights the Titans like the room: how bright it is, what colour, and which side the light comes from. */
  match(room: Room | null) {
    const { sun, fill, scene } = this; if (!room) { sun.color.set(this.look.sun); sun.intensity = this.look.power; fill.intensity = .85; scene.environmentIntensity = this.look.soft; sun.position.copy(SUN).multiplyScalar(95).add(V.set(0, 0, -40)); return; }
    const top = Math.max(room.r, room.g, room.b, 1), level = clamp(room.level, .08, .8); sun.color.setRGB(.4 + .6 * room.r / top, .4 + .6 * room.g / top, .4 + .6 * room.b / top);
    sun.intensity = 1 + level * 4.4; fill.intensity = .3 + level; scene.environmentIntensity = .3 + level * .9; V.set(clamp(room.side, -1, 1) * .7, .75, .42).normalize(); sun.position.copy(V.multiplyScalar(90)); sun.position.z -= 34;
  }
  get tempo() { return this.slowed > 0 ? .3 : 1; }
  resize() { const w = innerWidth, h = innerHeight; this.gl.setPixelRatio(this.ratio); this.gl.setSize(w, h, false); this.lens.level = this.level; this.lens.resize(this.gl.domElement.width, this.gl.domElement.height); this.camera.aspect = w / h; this.wide = w < h ? 72 : CFG.fov; this.camera.fov = this.wide; this.camera.updateProjectionMatrix(); this.fight.fit(Math.tan(this.camera.fov * Math.PI / 360) * w / h); }

  ray(at: Pt): P3 { V.set(at.x / innerWidth * 2 - 1, 1 - at.y / innerHeight * 2, .5).unproject(this.camera).sub(this.camera.position).normalize(); return { x: V.x, y: V.y, z: V.z }; }
  /** A place in front of you, `deep` units along the way you face. */
  private place(at: Pt, deep: number, out: THREE.Vector3) { const { camera } = this, k = Math.tan(camera.fov * Math.PI / 360) * deep; return out.set((at.x / innerWidth * 2 - 1) * k * camera.aspect, (1 - at.y / innerHeight * 2) * k, -deep).applyQuaternion(camera.quaternion).add(camera.position); }
  hold(at: Pt, r: number): P3 { const p = this.place(at, CFG.hands + .9 + r, W); return { x: p.x, y: p.y, z: p.z }; }
  lunge(side: -1 | 1) { this.wrists[side < 0 ? 0 : 1].lunge = 1; }

  // Visual effects: rubble, billowing white Titan steam, crimson blood mist, golden transformation lightning
  private burst(at: P3, kind: Kind, r: number) {
    const [colours, n] = BITS[kind], much = this.phone ? .5 : 1; const wood = ['house', 'cart', 'boat', 'barrel'].includes(kind);
    for (let i = 0; i < n * much && this.bits.length < (this.phone ? CFG.bitsPhone : CFG.bits); i++) { const plank = wood && i % 3 > 0, s = r * (.1 + Math.random() * .22); this.bits.push({ plank, p: new THREE.Vector3(at.x + rnd(r * .6), at.y + rnd(r * .6), at.z + rnd(r * .6)), v: new THREE.Vector3(rnd(11), 3 + Math.random() * 13, 3 + rnd(10)), q: new THREE.Quaternion().random(), ax: new THREE.Vector3().randomDirection(), w: rnd(13), s: plank ? new THREE.Vector3(s * 3.4, s * 1.5, s * 1.6) : new THREE.Vector3(s, s * .8, s * .9), colour: pick(colours), life: 2.4 + Math.random() * 1.6 }); }
    this.cloud(at, r * 1.1, Math.ceil(8 * much), kind === 'bale' ? '#e8cf8a' : kind === 'abnormal' || kind === 'limb' ? STEAM : DUST);
  }
  private cloud(at: P3, size: number, n: number, colour: string, up = 2.5) { for (let i = 0; i < n; i++) this.dust.add({ x: at.x + rnd(size * .6), y: at.y + rnd(size * .4), z: at.z + rnd(size * .6), vx: rnd(7), vy: up + rnd(2.5), vz: rnd(6), size: size * (.8 + Math.random()), grow: size * 1.7, colour, alpha: .55, life: .9 + Math.random() * .9, drag: 2.4 }); }
  /** Towering white Titan steam venting upwards from wounds, severed limbs, and evaporating Titans. */
  private steam(at: P3, size: number, n: number) { for (let i = 0; i < n * (this.phone ? .55 : 1); i++) this.dust.add({ x: at.x + rnd(size * .7), y: at.y + rnd(size * .4), z: at.z + rnd(size * .6), vx: rnd(4), vy: 5.5 + Math.random() * 5, vz: rnd(4), size: size * (.9 + Math.random() * .9), grow: size * 2.2, colour: STEAM, alpha: .68, life: 1.2 + Math.random() * 1.1, drag: 1.6 }); }
  private drops(at: P3, size: number, n: number) { for (let i = 0; i < n * (this.phone ? .5 : 1); i++) this.dust.add({ x: at.x + rnd(size), y: at.y + .3, z: at.z + rnd(size * .5), vx: rnd(6) * size, vy: (5 + Math.random() * 11) * Math.sqrt(size), vz: rnd(5), size: .5 + size * .5, grow: 2.4, colour: SPRAY, alpha: .75, life: .7 + Math.random() * .6, drag: .9, fall: 22 }); this.rings.add(at.x, at.z, 5.5 * size, 1.3, '#f2fbf8', SEA + .12); }
  /** Speed lines closing on a place, and for the heaviest blows a two-tone frame. Those are at least a second apart, and never shown with reduced motion. */
  private strike(at: P3, rush: number, frame = false) {
    if (this.calm) return; V.set(at.x, at.y, at.z).project(this.camera); this.lens.set.focus.value.set(clamp(V.x * .5 + .5, .2, .8), clamp(V.y * .5 + .5, .25, .8)); this.rush = Math.max(this.rush, rush);
    if (frame && this.sinceFrame > 1) { this.sinceFrame = 0; this.frameLeft = .06; }
  }
  private rush = 0; private tall = 0; private sinceFrame = 9; private frameLeft = 0;
  private shake(v: number) { this.trauma = Math.min(1, this.trauma + v); }

  show(e: Happening) {
    const near = clamp(1 - (-e.z - 12) / 110, .1, 1);
    if (e.type === 'break') { this.burst(e, e.kind!, e.size); this.shake(.12 * near); }
    else if (e.type === 'hit') {
      for (let i = 0; i < 6; i++) this.glow.add({ x: e.x, y: e.y, z: e.z + 1, vx: rnd(14), vy: rnd(10) + 4, vz: 6 + rnd(6), size: .95, grow: -.6, colour: e.zone === 'nape' ? '#ffe280' : '#ff6b52', life: .4, drag: 1.5, fall: 14 });
      this.steam(e, e.zone === 'nape' ? 2.1 : 1.3, e.zone === 'nape' ? 12 : 6);
      this.cloud(e, .9, 4, e.zone === 'legs' ? DUST : '#8a2626', 2);
      this.shake(.1 + e.size * .05 * near); if (e.size > 3 && !this.calm) this.pause(.1);
      if (e.zone === 'nape') this.strike(e, 1, true); else this.strike(e, .4);
    }
    else if (e.type === 'far') this.cloud(e, .7, 3, DUST, 1.5);
    else if (e.type === 'fell') { this.steam(e, 3.2 * e.size, 22); this.burst(e, 'abnormal', 2.2 * e.size); this.shake(.35); this.pause(.22 * e.size); this.strike(e, .8, e.size > 1.35); }
    else if (e.type === 'crack') {
      this.burst(e, e.size > 2 ? 'spear' : 'boulder', 1 + e.size * .65); this.steam(e, 1.4 * e.size, e.size > 2 ? 16 : 7);
      if (e.size > 2) { this.flash.color.set('#ffe484'); this.flash.position.set(e.x, Math.max(4, e.y), e.z + 3); this.flash.intensity = 1200; this.rings.add(e.x, e.z, 18, .9, '#ffe280', Math.max(.3, floor(e.z) + .3)); }
      for (let i = 0; i < (e.size > 2 ? 18 : 6); i++) this.glow.add({ x: e.x, y: e.y, z: e.z + 1, vx: rnd(18), vy: rnd(14) + 5, vz: 6 + rnd(8), size: e.size > 2 ? 1.8 : 1.1, grow: -.5, colour: e.size > 2 ? '#ffe47a' : '#fff0c2', life: .4, drag: 1.5, fall: 14 });
      this.shake(.14 * e.size); if (e.size > 1) this.pause(.14);
    }
    else if (e.type === 'transform') {
      // Eren's Attack Titan transformation: golden lightning flash + billowing steam off your hands!
      this.flash.color.set('#ffdc64'); this.flash.position.set(0, 14, -6); this.flash.intensity = 1100;
      this.steam({ x: -3, y: 8, z: -8 }, 2.4, 12); this.steam({ x: 3, y: 8, z: -8 }, 2.4, 12);
      for (let i = 0; i < 14; i++) this.glow.add({ x: rnd(6), y: 5 + Math.random() * 10, z: -7 + rnd(3), vx: rnd(10), vy: 5 + Math.random() * 8, vz: rnd(6), size: 1.8 + Math.random() * 2, grow: 1, colour: pick(['#ffea75', '#ffbb38', '#ffffff']), alpha: .85, life: .45, drag: 2.2 });
      this.shake(.45);
    }
    else if (e.type === 'regen') {
      // Canonical Titan regeneration: dense scalding white steam venting from healing flesh!
      this.steam(e, 2.2 * e.size, 14);
    }
    else if (e.type === 'bolt') {
      // Iconic golden Attack on Titan Shifter transformation lightning!
      this.bolts.push({ x: e.x, z: e.z, life: .65, max: .65, seed: Math.random() * 100 });
      this.flash.color.set('#ffdc64'); this.flash.position.set(e.x, 22, e.z + 8); this.flash.intensity = 1500;
      this.steam({ x: e.x, y: 5, z: e.z }, 3.4 * e.size, 18);
      for (let i = 0; i < 18; i++) this.glow.add({ x: e.x + rnd(4), y: 2 + Math.random() * 28, z: e.z + rnd(4), vx: rnd(14), vy: rnd(10) + 6, vz: rnd(12), size: 2.5 + Math.random() * 3, grow: 2, colour: pick(['#ffea75', '#ffbb38', '#ffffff']), alpha: .85, life: .4 + Math.random() * .35, drag: 2.4 });
      this.rings.add(e.x, e.z, 22 * e.size, 1.1, '#ffe47a', .35); this.shake(.55 * e.size * near);
    }
    else if (e.type === 'roar') {
      // Colossal Titan Superheated Steam Blast!
      this.bolts.push({ x: e.x, z: e.z, life: .55, max: .55, seed: Math.random() * 100 });
      this.flash.color.set('#ffae52'); this.flash.position.set(e.x, 20, e.z + 6); this.flash.intensity = 1400;
      this.steam(e, 4.4, 30); this.rings.add(e.x, e.z, 32, 1.4, '#fff2dc', .35);
      this.shake(.85); this.pause(.3); V.set(e.x, e.y, e.z).project(this.camera); this.lens.set.shock.value.set(V.x * .5 + .5, V.y * .5 + .5, .01, .9);
    }
    else if (e.type === 'won') { this.steam({ x: 0, y: 6, z: -55 }, 4, 24); this.shake(.4); this.pause(.4); }
    else if (e.type === 'arm') { this.steam(e, 2 * e.size, 12); this.burst(e, 'limb', 1.6 * e.size); }
    else if (e.type === 'blast') { this.flash.color.set('#ff8838'); this.flash.position.set(e.x, Math.max(2, e.y), e.z + 2); this.flash.intensity = 950; for (let i = 0; i < 26; i++) this.glow.add({ x: e.x + rnd(1.5), y: e.y + rnd(1.5), z: e.z + rnd(1.5), vx: rnd(17), vy: rnd(12) + 5, vz: rnd(15), size: 3 + Math.random() * 3.5, grow: 3, colour: pick(['#ff7a2a', '#ffb347', '#ff4d1f']), alpha: .8, life: .35 + Math.random() * .5, drag: 3 }); this.cloud(e, 3.2, 14, '#4d4142', 6); this.rings.add(e.x, e.z, e.size, .7, '#ffd9a0', Math.max(0, floor(e.z)) + .3); this.shake(.55 * near); V.set(e.x, e.y, e.z).project(this.camera); this.lens.set.shock.value.set(V.x * .5 + .5, V.y * .5 + .5, .01, 1); }
    else if (e.type === 'land') { this.cloud(e, e.size * .8, 6, DUST); this.shake(.1 * near); }
    else if (e.type === 'step') { this.cloud({ x: e.x, y: .4, z: e.z }, 1.3 * e.size, 5, DUST, 1.5); this.shake(.13 * near * e.size); }
    else if (e.type === 'splash') this.drops(e, e.size, 9);
    else if (e.type === 'grab') this.cloud({ x: e.x, y: .5, z: e.z }, 1, 5, DUST);
    else if (e.type === 'catch') { this.shake(.25); this.pause(.12); this.cloud(e, 1.1, 6, DUST); }
    else if (e.type === 'punch') {
      // Attack Titan Hardened Punch impact: crystalline ice-blue burst + steam!
      for (let i = 0; i < 8; i++) this.glow.add({ x: e.x, y: e.y, z: e.z + 1, vx: rnd(16), vy: rnd(10) + 3, vz: 6 + rnd(6), size: 1.1, grow: -.6, colour: '#b8ecff', life: .35, drag: 1.5, fall: 12 });
      this.steam(e, 1.7, 9); this.shake(.32); this.pause(.08);
    }
    else if (e.type === 'counter') { this.strike(e, 1.2, true); this.shake(.6); this.pause(.3); this.rings.add(e.x, e.z, 16, .7, '#fff3d0', floor(e.z) + .3); this.cloud(e, 2, 10, DUST, 5); V.set(e.x, e.y, e.z).project(this.camera); this.lens.set.shock.value.set(V.x * .5 + .5, V.y * .5 + .5, .01, .8); }
    else if (e.type === 'fury') { this.strike({ x: 0, y: 11, z: -40 }, 1.3, true); this.shake(.6); this.pause(.25); this.flash.color.set('#ff5a30'); this.flash.position.set(0, 13, -7); this.flash.intensity = 700; }
    else if (e.type === 'sprint') { this.shake(.15); this.cloud({ x: e.x, y: .6, z: e.z }, 2.4, 9, DUST, 3); }
    else if (e.type === 'block') { this.shake(.5); this.pause(.12); }
    else if (e.type === 'struck') { this.shake(1); this.strike({ x: e.x, y: 11, z: -20 }, 1); this.cloud({ x: 0, y: 11, z: -7 }, 1.5, 9, DUST); }
    else if (e.type === 'down') { this.steam({ x: 0, y: 4, z: -8 }, 3.2, 22); this.shake(1); }
  }
  private pause(t: number) { if (!this.calm) this.slowed = Math.max(this.slowed, t); }

  /** One piece of a limb, from one joint to the next. */
  private bone(b: Batch, a: THREE.Vector3, z: THREE.Vector3, thick: number, colour: string, over = 1.16, flat = 1) { D.subVectors(z, a); const long = D.length() || .01; Q.setFromUnitVectors(UP, D.divideScalar(long)); b.pose(V.addVectors(a, z).multiplyScalar(.5), Q, S.set(thick, long * .5 * over, thick * flat), colour); }

  /** Draws one Attack on Titan enemy (Pure, Female, Beast, Armored, Aberrant, or Colossal Titan). */
  private giant(g: Giant) {
    const { lump, hide, branch, kelp } = this.shapes;
    const colossal = g.breed === 'colossal', armored = g.breed === 'armored', beast = g.breed === 'beast', female = g.breed === 'female', aberrant = g.breed === 'aberrant', pure = g.breed === 'pure';
    const whole = clamp(g.hp / BREEDS[g.breed].hp, 0, 1), h = g.h * (this.ar ? clamp(g.age / 1.4, .02, 1) : 1);
    // Subtle uncanny proportion variation on Pure Titans (just like the manga/anime)
    const quirk = pure ? (model.hash(g.id * 17) - .5) * .22 : 0;
    const thin = female ? .84 : beast ? .88 : colossal ? 1.16 : armored ? 1.08 : aberrant ? 1.1 : (.96 + quirk);
    const base = floor(g.z), now = this.time.value;
    const baseSkin = colossal ? COLOSSAL_MUSCLE : armored ? ARMORED_MUSCLE : female ? FEMALE_MUSCLE : beast ? BEAST_FUR : aberrant ? ABERRANT_SKIN : PURE_SKINS[g.colour];
    const skin = g.flash > .55 ? '#ffffff' : worn(baseSkin, whole);
    const bodyBatch = colossal || armored || female ? hide : lump;
    const hairCol = female ? '#edd27a' : armored ? '#dfc06e' : beast ? '#3b281c' : HAIR[g.colour % HAIR.length];

    let tilt = 0, bend = beast ? .22 : female ? .08 : .12 + (pure ? Math.max(0, quirk) * .45 : 0), drop = 0; const s = Math.sin(g.stride), c = Math.cos(g.stride), late = clamp(g.t, 0, 9);
    if (g.state === 'reel') bend = -.42 * Math.sin(clamp(g.t / .75, 0, 1) * Math.PI) + .1;
    if (g.state === 'trip') { const k = Math.sin(clamp(late / 2.1, 0, 1) * Math.PI) ** .5; bend = .75 * k; drop = h * .17 * k; }
    if (g.state === 'fall') { tilt = -Math.min(1.5, late * late * 1.5); drop = Math.max(0, late - 1.5) * h * .24; }
    if (g.state === 'walk') { drop += Math.abs(c) * h * (g.run ? .03 : .014); if (g.run) bend += .3; }
    if (g.state === 'windup') bend = -.12 - .1 * late; if (g.state === 'swing') bend = .55;
    R.setFromAxisAngle(RIGHT, tilt); const lean = R.clone();

    const twist = g.state === 'walk' ? s * (g.run ? .2 : .11) : 0, tc = Math.cos(twist), ts = Math.sin(twist);
    const at = (x: number, y: number, z: number) => {
      if (y > .5) { const k = x; x = k * tc + z * ts / thin; z = z * tc - k * thin * ts; }   // shoulders turn against the hips
      const up = Math.max(0, y - .44), b = bend;
      return new THREE.Vector3(x * h * thin, (y - up + up * Math.cos(b) - z * Math.sin(b) * (up ? 1 : 0)) * h - drop, (up ? z * Math.cos(b) + up * Math.sin(b) : z) * h).applyQuaternion(lean).add(W.set(g.x + Math.sin(g.stride * .5) * h * .012, base, g.z));
    };
    const walk = g.state === 'walk' ? (g.run ? 1.7 : 1) : .15, plain = pure || aberrant, { sinew } = this.shapes;

    // Torso: muscular upper chest, tapered waist, broad shoulders (ape belly for Beast, athletic cream skin patches for Female Titan)
    if (plain) this.torso(g, at, skin, h, thin, bend + tilt);
    else {
    this.bone(bodyBatch, at(0, .42, 0), at(0, .81, .02), h * (female ? .145 : .17) * thin, skin, 1.04, .76);
    bodyBatch.pose(at(0, .72, .03), R.setFromEuler(E.set(bend + tilt, 0, 0)), S.set(h * (female ? .185 : .21) * thin, h * .125, h * .125), skin);
    }
    if (beast) {
      // Beast Titan's iconic broad ape belly and pale bare chest patch
      lump.pose(at(0, .54, .09), R.setFromEuler(E.set(bend + tilt, 0, 0)), S.set(h * .22 * thin, h * .17, h * .17), skin);
      lump.pose(at(0, .71, .13), R.setFromEuler(E.set(bend + tilt, 0, 0)), S.set(h * .14 * thin, h * .11, h * .06), '#d9b49c');
    } else if (female) {
      // Female Titan's iconic pale cream skin overlays contrasting against crimson striated muscle
      const fSkin = g.flash > .55 ? '#ffffff' : worn(FEMALE_SKIN, whole);
      lump.pose(at(0, .715, .105), R.setFromEuler(E.set(bend + tilt, 0, 0)), S.set(h * .155 * thin, h * .09, h * .08), fSkin);
      lump.pose(at(0, .465, .025), R.setFromEuler(E.set(bend + tilt, 0, 0)), S.set(h * .165 * thin, h * .085, h * .105), fSkin);
    } else if (!plain) {
      bodyBatch.pose(at(0, .47, .01), R.setFromEuler(E.set(bend + tilt, 0, 0)), S.set(h * .155 * thin, h * .09, h * .11), skin);
    }

    // Colossal Titan's iconic pale white tendon/ribcage bands across its crimson flayed chest
    if (colossal) {
      for (let i = 0; i < 4; i++) {
        const y = .57 + i * .065;
        lump.pose(at(0, y, .14), R.setFromEuler(E.set(bend + tilt, 0, 0)), S.set(h * (.17 - i * .008) * thin, h * .017, h * .04), '#f2e6d4');
      }
      // Neck sinew pillars
      for (const side of [-1, 1]) this.bone(lump, at(side * .055, .79, .05), at(side * .035, .89, .07), h * .022, '#f2e6d4');
    } else {
      this.bone(bodyBatch, at(0, .79, .02), at(0, .89, .05), h * (female ? .05 : .062), skin);
    }

    // Head: anatomical Titan skull, sculpted cheekbones, recessed brow, exposed teeth grin & sculpted hair cap
    const head = at(Math.sin(now * 1.2 + g.id) * .008, .912, .055);
    const headCol = colossal ? COLOSSAL_MUSCLE : armored ? '#e8dbc2' : female ? (g.flash > .55 ? '#ffffff' : worn(FEMALE_SKIN, whole)) : skin;
    const headScale = pure ? 1 + (model.hash(g.id * 31) - .5) * .26 : 1;
    (female ? lump : bodyBatch).pose(head, R.setFromEuler(E.set(bend * .45 + tilt, 0, 0)), S.set(h * (colossal ? .068 : female ? .074 : .08 * headScale), h * .092 * headScale, h * .086 * headScale), headCol);
    // Lower jaw & chin + recessed grin of exposed teeth (Armored Titan wears an ivory jaw plate; Female Titan has crimson cheek muscle streaks)
    lump.pose(at(0, .858, .082), R.setFromEuler(E.set(bend * .45 + tilt, 0, 0)), S.set(h * (female ? .05 : .058), h * .036, h * .06), armored ? ARMOUR_IVORY[0] : headCol);
    lump.pose(at(0, .872, .122), R.setFromEuler(E.set(bend * .45 + tilt, 0, 0)), S.set(h * .044, h * .014, h * .02), '#2e1012');
    lump.pose(at(0, .873, .132), R.setFromEuler(E.set(bend * .45 + tilt, 0, 0)), S.set(h * .04, h * .008 + h * .003 * Math.sin(now * 4 + g.id), h * .012), '#f5ecdc');
    // Nose bridge & heavy brow ridge
    lump.pose(at(0, .912, .134), R.setFromEuler(E.set(bend * .45 + tilt, 0, 0)), S.set(h * .014, h * .022, h * .022), headCol);
    if (armored) branch.pose(at(0, .945, .12), R.setFromEuler(E.set(bend * .45 + tilt, 0, 0)), S.set(h * .062, h * .032, h * .05), ARMOUR_IVORY[0]);

    // Sculpted hair cap wrapping naturally over the cranium (Colossal Titan is skinless & hairless)
    if (!colossal) {
      kelp.pose(at(0, .932, .042), R.setFromEuler(E.set(bend * .45 + tilt, 0, 0)), S.set(h * (armored ? .082 : female ? .086 : .088 * headScale), h * (armored ? .078 : female ? .096 : .096 * headScale), h * .092 * headScale), hairCol);
      if (beast) {
        // Pointed ape ears + thick shaggy beard & mane
        for (const side of [-1, 1]) {
          lump.pose(at(side * .09, .91, .045), R, S.set(h * .024, h * .016, h * .016), '#cfa58c');
          lump.pose(at(side * .2, .77, .01), R.setFromEuler(E.set(bend + tilt, side, 0)), S.set(h * .085, h * .09, h * .085), BEAST_FUR);
        }
      }
    }

    // Deep hollow Titan eye sockets + fierce human-proportioned eyes (ice-blue for Annie's Female Titan!)
    const eyeLit = g.state === 'fall' ? '#2e1e1a' : g.state === 'windup' ? '#ff5522' : female ? '#8ce8ff' : colossal ? '#fff2a0' : armored || beast ? '#ffdd44' : aberrant ? '#ffe878' : '#efe6d5';
    for (const side of [-1, 1]) {
      const socket = at(side * .031, .924, .126);
      lump.pose(socket, Q.identity(), S.set(h * .019, h * .013, h * .012), '#241414');
      const pupil = at(side * .031, .924, .136);
      this.eyes.pose(pupil, Q.identity(), S.set(h * .0095, h * .0065, h * .006), eyeLit);
      if (g.state !== 'fall' && (colossal || armored || beast || female) && this.glow.list.length < 300 && Math.random() < .2)
        this.glow.add({ x: pupil.x, y: pupil.y, z: pupil.z + .3, size: h * .055, grow: 0, colour: eyeLit, alpha: .18, life: .2 });
    }

    // Raw crimson wounds venting continuous rising white Titan steam
    const woundCount = Math.floor((1 - whole) * 6);
    for (let i = 0; i < woundCount; i++) {
      const a = model.hash(g.id * 3 + i) - .5, b = model.hash(g.id + i * 7), p = at(a * .26, .52 + b * .28, .15 - Math.abs(a) * .06);
      hide.pose(p, R.setFromEuler(E.set(bend + tilt, 0, a * 4)), S.set(h * .038, h * .016, h * .02), '#7a1618');
      if (g.state !== 'fall' && Math.random() < .09 && this.dust.list.length < 340)
        this.dust.add({ x: p.x, y: p.y, z: p.z, vx: rnd(1.5), vy: 4 + Math.random() * 3, vz: rnd(1.5), size: h * .09, grow: h * .18, colour: STEAM, alpha: .42, life: .95, drag: 1.4 });
    }

    // Colossal Titan continuously vents billowing steam (heavier while Steam Guard is active); felled Titans evaporate in steam
    if ((colossal && g.state !== 'fall' && Math.random() < (g.plate > 0 ? .85 : .5)) || (g.state === 'fall' && Math.random() < .75)) {
      const sp = at(rnd(.18), .45 + Math.random() * .44, .06);
      this.dust.add({ x: sp.x, y: sp.y, z: sp.z, vx: rnd(3), vy: 5.5 + Math.random() * 4.5, vz: rnd(3), size: h * (g.plate > 0 ? .16 : .12), grow: h * .24, colour: STEAM, alpha: .55, life: 1.15, drag: 1.4 });
    }

    // Armored Titan contoured ivory armour plates, Female Titan ice-blue Hardening crystal guard, or Colossal Steam Guard
    if (armored) {
      const shown = Math.ceil((g.plate / PLATE) * 6);
      const chestLayout: [number, number, number, number, number][] = [
        [-.095, .735, .145, .092, .072], [.095, .735, .145, .092, .072],
        [-.078, .625, .14, .076, .062], [.078, .625, .14, .076, .062],
        [-.068, .53, .132, .068, .056], [.068, .53, .132, .068, .056],
      ];
      for (let i = 0; i < shown; i++) {
        const [px, py, pz, sx, sy] = chestLayout[i];
        branch.pose(at(px, py, pz), R.setFromEuler(E.set(bend + tilt, px * 2.1, -px * .8)), S.set(h * sx, h * sy, h * .09), ARMOUR_IVORY[i % 3]);
      }
      for (const k of [-1, 1]) {
        branch.pose(at(k * .215, .79, .02), R.setFromEuler(E.set(bend + tilt, k * .9, -k * .45)), S.set(h * .088, h * .072, h * .09), ARMOUR_IVORY[0]);
      }
    } else if (female && g.plate > 0) {
      // Annie's iconic ice-blue crystalline Titan Hardening encasing her collar/shoulders (plus forearms, fists & shins below)
      const shown = Math.ceil((g.plate / FEMALE_GUARD) * 2);
      for (let i = 0; i < shown; i++) {
        for (const k of [-1, 1]) {
          if (i === 0) branch.pose(at(k * .17, .79, .05), R.setFromEuler(E.set(bend + tilt, k * .8, -k * .4)), S.set(h * .068, h * .05, h * .065), CRYSTAL[0]);
          else branch.pose(at(k * .09, .76, .12), R.setFromEuler(E.set(bend + tilt, k * .45, -k * .25)), S.set(h * .058, h * .038, h * .05), CRYSTAL[1]);
        }
      }
    } else if (colossal && g.plate > 0) {
      // Colossal Titan Superheated Steam Guard: glowing superheated ribcage ribs + shimmering heat aura
      const shown = Math.ceil((g.plate / BOSS_PLATE) * 4);
      for (let i = 0; i < shown; i++) {
        const y = .54 + i * .07;
        for (const k of [-1, 1]) branch.pose(at(k * .11, y, .155), R.setFromEuler(E.set(bend + tilt, k * .45, -k * .2)), S.set(h * .085, h * .032, h * .06), '#fff4e0');
      }
    }

    // Legs & Arms
    for (const k of [-1, 1]) {
      const swing = s * k * walk, knee = at(k * .088, .24 + Math.max(0, c * k) * .035 * walk, .025 + swing * .09), foot = at(k * .095, Math.max(0, c * k) * .06 * walk + .02, swing * .17);
      if (plain) {
        this.bone(sinew, at(k * .082, .475, 0), knee, h * .088 * thin, skin, 1.1); this.bone(sinew, knee, foot, h * .066 * thin, skin, 1.08); lump.pose(knee, Q.identity(), S.setScalar(h * .046), skin);
      } else {
      this.bone(bodyBatch, at(k * .078, .45, 0), knee, h * (colossal ? .092 : female ? .064 : .074) * thin, skin);
      this.bone(bodyBatch, knee, foot, h * (colossal ? .086 : female ? .054 : .062) * thin, skin);
      }
      bodyBatch.pose(foot, Q.identity(), S.set(h * .068, h * .036, h * .105), skin);
      if (armored) branch.pose(V.lerpVectors(knee, foot, .45), R.setFromEuler(E.set(tilt, 0, 0)), S.set(h * .062, h * .1, h * .06), ARMOUR_IVORY[1]);
      if (female && g.plate > 0) branch.pose(V.lerpVectors(knee, foot, .45), R.setFromEuler(E.set(tilt, 0, 0)), S.set(h * .05, h * .09, h * .05), CRYSTAL[0]);

      // Arms (Beast Titan has famously long arms; severed arms leave a steaming crimson stump!)
      const shoulder = at(k * .195, .775, .01); bodyBatch.pose(shoulder, Q.identity(), S.setScalar(h * (female ? .054 : .062)), skin);
      if (!(k < 0 ? g.left : g.right)) {
        hide.pose(shoulder, Q.identity(), S.setScalar(h * .055), '#7a1618');
        if (Math.random() < .15 && this.dust.list.length < 340) this.dust.add({ x: shoulder.x, y: shoulder.y, z: shoulder.z, vx: rnd(1.5), vy: 4.5, vz: rnd(1.5), size: h * .09, grow: h * .18, colour: STEAM, alpha: .5, life: .9, drag: 1.4 });
        continue;
      }
      const reach = beast ? .07 : 0;
      let elbow = [k * (.25 + reach * .4), .58 - reach * .5, -.02 - swing * .08], fist = [k * (.26 + reach * .5), .40 - reach * 1.1, .07 - swing * .15];
      const lead = g.right ? k > 0 : true;
      if (g.state === 'windup' && lead) { const u = clamp(late / 1.1, 0, 1); elbow = [k * (.26 + .07 * u), .58 + .28 * u, -.02 - .1 * u]; fist = [k * (.26 + .02 * u), .4 + .68 * u, .07 - .14 * u]; }
      if (g.state === 'swing' && lead) { elbow = [k * .2, .76, .2]; fist = [k * .02, .7, .43]; }
      if (g.state === 'sling' && lead) {
        // Beast Titan iconic overhand baseball pitch / Colossal debris heave
        const u = clamp(late / .8, 0, 1), loose = late > 1.9;
        elbow = loose ? [k * .22, .84, .18] : [k * .31, .58 + .32 * u, -.06];
        fist = loose ? [k * .14, .74, .36] : [k * .32, .42 + .64 * u, .02 - .08 * u];
        if (late > .5 && late < 1.9) { const p = at(fist[0], fist[1] + .09, fist[2]); this.shapes.boulder.pose(p, Q.identity(), S.setScalar(KINDS.rock.r), '#9e978d'); }
      }
      if (g.state === 'fall' || g.state === 'reel') { elbow = [k * .35, .74, .05]; fist = [k * .45, .86, .08]; }
      if (g.run && g.state === 'walk') { elbow = [k * .27, .62, -.1 - swing * .08]; fist = [k * .3, .56, .06 - swing * .2]; }
      const e = at(elbow[0], elbow[1], elbow[2]), f = at(fist[0], fist[1], fist[2]);
      if (plain) { this.bone(sinew, shoulder, e, h * .06 * thin, skin, 1.12); this.bone(sinew, e, f, h * .053 * thin, skin, 1.08); this.fist(e, f, h, k, skin, g.state === 'windup' || g.state === 'swing'); }
      else {
      this.bone(bodyBatch, shoulder, e, h * (female ? .046 : .054) * thin, skin);
      this.bone(bodyBatch, e, f, h * (female ? .042 : .05) * thin, skin);
      lump.pose(f, R.setFromEuler(E.set(g.id, 0, k)), S.set(h * .054, h * .058, h * .054), beast ? '#d9b49c' : armored ? ARMOUR_IVORY[0] : female ? (g.plate > 0 ? CRYSTAL[2] : FEMALE_SKIN) : skin);
      }
      if (armored) branch.pose(V.lerpVectors(e, f, .5), R.setFromEuler(E.set(bend + tilt, k * .3, 0)), S.set(h * .056, h * .09, h * .052), ARMOUR_IVORY[1]);
      if (female && g.plate > 0) branch.pose(V.lerpVectors(e, f, .55), R.setFromEuler(E.set(bend + tilt, k * .3, 0)), S.set(h * .048, h * .085, h * .046), CRYSTAL[0]);
      if (beast) lump.pose(e, R.setFromEuler(E.set(Math.sin(now * 2 + k + g.stride) * .15, k, 0)), S.set(h * .068, h * .09, h * .068), BEAST_FUR);
    }

    // Canal splash when wading through the district canal
    if (this.look.water && !this.ar && g.z < RULES.shore - 2 && g.z > RULES.canalEnd + 2 && g.state !== 'fall' && Math.random() < .3)
      this.dust.add({ x: g.x + rnd(h * .16), y: SEA + .2, z: g.z + h * .1, vx: rnd(3), vy: 1.5, size: 1, grow: 2, colour: SPRAY, alpha: .5, life: .9 });
  }

  /** Chest, ribs, stomach and back of an ordinary giant, built up from slabs of muscle. */
  private torso(g: Giant, at: (x: number, y: number, z: number) => THREE.Vector3, skin: string, h: number, thin: number, lean: number) {
    const { slab, lump } = this.shapes, w = h * thin, plump = model.hash(g.id * 23) ** 2 * .05;
    const put = (b: Batch, x: number, y: number, z: number, sx: number, sy: number, sz: number, roll = 0, yaw = 0) => b.pose(at(x, y, z), R.setFromEuler(E.set(lean, yaw, roll)), S.set(sx * w, sy * h, sz * h), skin);
    put(slab, 0, .695, -.005, .165, .125, .095); put(slab, 0, .56, .005, .122 + plump, .1, .082 + plump); put(slab, 0, .465, 0, .135 + plump * .5, .062, .09);
    for (const k of [-1, 1]) {
      put(slab, k * .073, .728, .078, .079, .05, .036, k * .12, k * .3);        // chest
      put(lump, k * .128, .66, .015, .05, .105, .068, -k * .2);                // side of the back
      put(lump, k * .1, .805, -.005, .085, .034, .05, -k * .42);               // neck to shoulder
      if (plump < .02) for (let i = 0; i < 3; i++) put(slab, k * .034, .642 - i * .05, .083 - i * .002, .032, .022, .018);   // stomach
      put(lump, k * .062, .46, -.055, .07, .058, .058);
    }
  }
  /** A hand with fingers: loose while walking, clenched to strike. */
  private fist(e: THREE.Vector3, f: THREE.Vector3, h: number, k: number, skin: string, shut: boolean) {
    const { lump, sinew } = this.shapes, along = new THREE.Vector3().subVectors(f, e).normalize(), wide = new THREE.Vector3(0, .15, 1).addScaledVector(along, -along.z).normalize(), inward = new THREE.Vector3().crossVectors(along, wide).multiplyScalar(k);
    lump.pose(V.copy(f).addScaledVector(along, h * .028), Q.setFromUnitVectors(UP, along), S.set(h * .034, h * .042, h * .042), skin);
    for (let i = 0; i < 4; i++) {
      const root = f.clone().addScaledVector(along, h * .055).addScaledVector(wide, (i - 1.5) * h * .021), tip = root.clone().addScaledVector(along, h * (shut ? .012 : .05)).addScaledVector(inward, h * (shut ? .035 : .014));
      this.bone(sinew, root, tip, h * .0125, skin, 1.3);
    }
    const root = f.clone().addScaledVector(along, h * .02).addScaledVector(wide, h * .036); this.bone(sinew, root, root.clone().addScaledVector(along, h * .036).addScaledVector(inward, h * .02), h * .014, skin, 1.3);
  }

  /** Draws a 4-metre Abnormal Titan bounding erratically down the street (or thrashing in your grip). */
  private abnormal(x: number, y: number, z: number, age: number, held: boolean, q: THREE.Quaternion, colour: number) {
    const { lump, kelp } = this.shapes, turn = q.clone(), at = (a: number, b: number, c: number) => new THREE.Vector3(a, b, c).applyQuaternion(turn).add(W.set(x, y, z)), kick = Math.sin(age * (held ? 19 : 9));
    const skin = PURE_SKINS[colour % PURE_SKINS.length], hair = HAIR[colour % HAIR.length];
    // Compact muscular torso + oversized manic head
    lump.pose(at(0, -.15, 0), turn, S.set(.85, .95, .72), skin);
    lump.pose(at(0, .92, .12), turn, S.set(.74, .82, .76), skin);
    kelp.pose(at(0, 1.08, -.02), turn, S.set(.78, .8, .82), hair);
    // Wide unhinged Titan grin
    lump.pose(at(0, .55, .75), turn, S.set(.48, held ? .22 : .14, .22), '#331214');
    lump.pose(at(0, .56, .84), turn, S.set(.44, .1, .14), '#f5ecdc');
    for (const k of [-1, 1]) {
      lump.pose(at(k * .28, 1.0, .74), Q.identity(), S.setScalar(.15), '#241414');
      this.eyes.pose(at(k * .28, 1.0, .84), Q.identity(), S.setScalar(.09), '#ffe878');
      this.bone(lump, at(k * .42, -.85, 0), at(k * .48, -1.55, kick * k * .55), .27, skin);
      this.bone(lump, at(k * .82, .1, .05), at(k * 1.38, held ? .78 + kick * .3 : -.25, .35 - kick * k * .45), .22, skin);
    }
  }

  private things() {
    const { shapes, spots, fight } = this;
    for (const t of fight.things) {
      if (t.state === 'fly' || t.state === 'foe') Q.setFromAxisAngle(V.set(Math.cos(t.turn), .25, Math.sin(t.turn)).normalize(), t.tumble).multiply(R.setFromAxisAngle(UP, t.turn));
      else Q.setFromEuler(E.set(t.state === 'held' ? .16 : 0, t.turn, t.state === 'held' ? Math.sin(t.age * 3) * .05 : 0));
      V.set(t.x, t.y, t.z); const white = '#ffffff';
      if (t.kind === 'abnormal') {
        if (t.state === 'walk') Q.setFromAxisAngle(V.set(0, 0, 1), Math.sin(t.age * 7) * .16);
        else if (t.state === 'held') Q.setFromAxisAngle(UP, .4 + Math.sin(t.age * 9) * .35);
        this.abnormal(t.x, t.y, t.z, t.age, t.state === 'held', Q, t.colour);
      }
      else if (t.kind === 'limb') {
        const { hide, lump } = shapes, turn = Q.clone(), at = (x: number, y: number) => new THREE.Vector3(x, y, 0).applyQuaternion(turn).add(W.set(t.x, t.y, t.z));
        const skin = t.colour === 8 ? FEMALE_MUSCLE : t.colour === 5 ? COLOSSAL_MUSCLE : t.colour === 6 ? BEAST_FUR : t.colour === 7 ? ARMORED_MUSCLE : t.colour === 4 ? ABERRANT_SKIN : (PURE_SKINS[t.colour] ?? PURE_SKINS[0]);
        const muscled = t.colour === 5 || t.colour === 7 || t.colour === 8;
        this.bone(muscled ? hide : lump, at(-2.1, -.2), at(0, .35), .68, skin);
        this.bone(muscled ? hide : lump, at(0, .35), at(1.8, -.1), .62, skin);
        hide.pose(at(-2.2, -.22), turn, S.setScalar(.52), '#7a1618');   // severed crimson stump
        lump.pose(at(2.15, -.15), turn, S.setScalar(.7), t.colour === 8 ? FEMALE_SKIN : t.colour === 6 ? '#d9b49c' : t.colour === 7 ? ARMOUR_IVORY[0] : skin);
        if (Math.random() < .18 && this.dust.list.length < 340) this.dust.add({ x: t.x, y: t.y + .4, z: t.z, vx: rnd(1.5), vy: 3.5, vz: rnd(1.5), size: .9, grow: 1.5, colour: STEAM, alpha: .4, life: .8, drag: 1.4 });
      }
      else if (t.kind === 'spear') {
        // Survey Corps Thunder Spear: rocket-aligned along flight vector with blazing orange-white exhaust plume!
        if (t.state === 'fly' && Math.hypot(t.vx, t.vy, t.vz) > 1) {
          D.set(t.vx, t.vy, t.vz).normalize(); Q.setFromUnitVectors(FWD, D);
          this.glow.add({ x: t.x - D.x * 1.6, y: t.y - D.y * 1.6, z: t.z - D.z * 1.6, size: 2.1, grow: -1.6, colour: '#ffae38', alpha: .9, life: .2 });
          if (Math.random() < .85 && this.dust.list.length < 360) this.dust.add({ x: t.x - D.x * 2, y: t.y - D.y * 2, z: t.z - D.z * 2, vx: rnd(1), vy: 1, vz: rnd(1), size: .7, grow: 1.6, colour: '#f2f4f6', alpha: .55, life: .65, drag: 1.5 });
        } else {
          Q.setFromEuler(E.set(t.state === 'held' ? -.22 : -.14, t.turn, 0));
        }
        shapes.spear.pose(V, Q, S.setScalar(1.35 * (this.ar ? clamp(t.age * 2, .02, 1) : 1)), white);
      }
      else if (t.kind === 'rock') {
        shapes.boulder.pose(V, Q, S.setScalar(KINDS.rock.r), '#9e978d');
        if (t.state === 'foe') {
          this.glow.add({ x: t.x, y: t.y, z: t.z - 1, size: 2.5, grow: -2, colour: '#ff9640', alpha: .45, life: .38 });
          spots.pose(V, R.copy(this.camera.quaternion), S.setScalar(KINDS.rock.r * (1.5 + clamp((-t.z - 8) / 30, 0, 2))), '#ffcf5a');
        }
      }
      else { const k = (t.kind === 'boulder' ? KINDS.boulder.r * .95 : 1) * (this.ar ? clamp(t.age * 2, .02, 1) : 1); shapes[t.kind].pose(V, Q, S.setScalar(k), t.kind === 'house' ? WALLS[t.colour] : white); }
      if (t.state === 'fly' && Math.hypot(t.vx, t.vz) > 30 && Math.random() < .5) this.dust.add({ x: t.x, y: t.y, z: t.z, size: .8, grow: 1.6, colour: '#f4ead8', alpha: .28, life: .5 });
    }
  }

  /** Eren's Attack Titan hands: sculpted Titan flesh, crimson forearm sinew, and glowing crystalline Titan Hardening on the knuckles. */
  private hands(list: Shown[], dt: number) {
    const { stone, hide, branch } = this.shapes, { camera } = this;
    for (const [n, w] of this.wrists.entries()) {
      const side = n ? 1 : -1, h = list.find((o) => o.side === side); w.lunge = Math.max(0, w.lunge - dt * 3.4); if (!h) { w.live = false; continue; }
      const punch = Math.sin(w.lunge * Math.PI) * 6, fresh = !w.live, k = fresh ? 1 : ease(h.pts ? 40 : 26, dt), joints = this.joints[n]; w.live = true;
      if (h.pts) h.pts.forEach((p, i) => joints[i].lerp(this.place(p, CFG.hands + punch + (i > 4 && (i - 1) % 4 ? .1 * ((i - 1) % 4) : 0), V), k));
      else {
        this.place(h.at, CFG.hands + punch, W); if (fresh) w.at.copy(W); else w.at.lerp(W, k); const turn = Q.copy(camera.quaternion).multiply(R.setFromEuler(E.set(-.22 - h.shut * .3, side * .12, -side * .16))).clone();
        joints.forEach((j, i) => { const a = OPEN[i], b = SHUT[i]; j.set((a[0] + (b[0] - a[0]) * h.shut) * side, a[1] + (b[1] - a[1]) * h.shut - .95, a[2] + (b[2] - a[2]) * h.shut).multiplyScalar(CFG.size).applyQuaternion(turn).add(w.at); });
      }
      const j = joints, size = Math.max(.6, j[0].distanceTo(j[9]) / 1.55), hardened = h.shut > .72 || w.lunge > .05;
      const shade = (i: number) => ATTACK_FLESH[i % 3];
      for (const [f, line] of FINGERS.entries()) for (let i = 0; i < 3; i++) {
        // Hardened mineral crystal encases fingertips/knuckles when punching or clenching a fist
        const col = hardened && i >= 1 ? HARDEN : shade(f + i);
        this.bone(stone, j[line[i]], j[line[i + 1]], size * [.22, .195, .16][i] * (f === 4 ? .84 : f ? 1 : 1.12), col, 1.22);
      }
      for (const [f, i] of [[1, 5], [2, 9], [3, 13], [4, 17]]) {
        this.bone(stone, j[0], j[i], size * .26, shade(f), 1.05);
        // Crystalline Attack Titan Hardening plates over the knuckles
        branch.pose(j[i], R.copy(camera.quaternion).multiply(Q.setFromEuler(E.set(.3, f * .25, 0))), S.setScalar(size * (hardened ? .29 : .2)), hardened ? '#d8f4ff' : '#bfd8e6');
      }
      this.bone(stone, j[0], j[1], size * .29, shade(1), 1.2); stone.pose(j[0], Q.identity(), S.setScalar(size * .38), shade(2));

      // Muscular Attack Titan forearm running back past the view edge, laced with exposed crimson sinew ridges
      const elbow = new THREE.Vector3(side * 4.4, -6.6, -4).applyQuaternion(camera.quaternion).add(camera.position), arm = (t: number) => new THREE.Vector3().lerpVectors(j[0], elbow, t);
      for (let i = 0; i < 4; i++) this.bone(stone, arm(i * .24 - .03), arm(i * .24 + .28), size * (.42 + i * .1), shade(i), 1.12);
      for (let i = 0; i < 6; i++) {
        const p = arm(.08 + i * .14), r = size * (.4 + i * .04), a = model.hash(i + n * 9) * 2.2 - 1.1;
        hide.pose(p.add(V.set(Math.sin(a) * r * .78, Math.cos(a) * r * .78, .18 * r).applyQuaternion(camera.quaternion)), R.setFromEuler(E.set(i, a, 0)), S.set(size * .22, size * .42, size * .16), '#942828');
      }
      if (w.lunge > .25 && Math.random() < .6) this.dust.add({ x: j[9].x, y: j[9].y, z: j[9].z, vx: rnd(2), vy: 3, vz: rnd(2), size: .9, grow: 1.4, colour: STEAM, alpha: .42, life: .6, drag: 1.8 });
    }
  }

  /** Rings what a free hand would pick up, and the weak spot of every giant while you hold something. A bar shows how hurt each one is. */
  private marks(list: Shown[], now: number) {
    const { fight, spots, bars, camera } = this; if (fight.over || fight.won) return; const face = camera.quaternion, up = fight.giants.filter((g) => g.state !== 'fall');
    for (const h of list) {
      if (h.busy || h.idle) continue; const t = fight.pick(this.ray(h.at)); if (!t || t.state === 'foe') continue;
      spots.pose(V.set(t.x, t.y, t.z), face, S.setScalar(KINDS[t.kind].r * 1.3 + Math.sin(now * 7) * .08), '#fff0b8');
    }
    if (list.some((h) => h.busy)) for (const g of up) { const near = !fight.distant(g); spots.pose(V.set(g.x, floor(g.z) + g.h * .86, g.z + g.h * .12), face, S.setScalar(g.h * (near ? .125 + Math.sin(now * 6) * .012 : .07)), near ? '#ffd45e' : '#7d8794'); }
    for (const g of up) {
      const whole = BREEDS[g.breed].hp, most = g.breed === 'armored' ? PLATE : g.breed === 'colossal' ? BOSS_PLATE : g.breed === 'female' ? FEMALE_GUARD : 0, big = g.breed === 'colossal' || g.breed === 'aberrant';
      if (!big && (g.hp > whole - .01 && g.plate >= most || !g.regen && (g.hurtAt ?? 0) > 3.5)) continue;
      // Kept at one size on the screen, and never above the top of it.
      const away = Math.hypot(g.x, g.z), k = Math.max(away, 20) * .0125, wide = (big ? 15 : 7) * k, tall = .62 * k, y = Math.min(floor(g.z) + g.h * 1.1, camera.position.y + away * Math.tan(camera.fov * Math.PI / 360 + camera.rotation.x - .06)), side = V.set(1, 0, 0).applyQuaternion(face).clone();
      const bar = (at: number, w: number, dy: number, h: number, colour: string) => bars.pose(W.set(g.x, y + dy, g.z).addScaledVector(side, at), face, S.set(w, h, 1), colour);
      bar(0, wide + .5 * k, 0, tall + .5 * k, '#171311'); const full = clamp(g.hp / whole, 0, 1); if (full > 0) bar(-wide * (1 - full) / 2, wide * full, 0, tall, g.regen ? '#f2f6f7' : full < .34 ? '#ffb03a' : '#e8503a');
      if (g.breed === 'colossal') for (const n of [1, 2]) bar(wide * (n / 3 - .5), .16 * k, 0, tall, '#171311');
      for (let i = 0; i < Math.ceil(g.plate); i++) bar((i - (most - 1) / 2) * 1.5 * k, 1.2 * k, 1.05 * k, .5 * k, '#bfeaff');
    }
  }

  /** Ambient Survey Corps ODM Gear scouts zipping past the rooftops, Wall parapet, or Giant Tree trunks trailing white gas plumes. */
  private scouts(now: number) {
    if (this.ar) return;
    const { lump, plank } = this.shapes, forest = this.look.mode === 'forest';
    for (let i = 0; i < 5; i++) {
      const side = i % 2 ? 1 : -1, t = now * (.62 + i * .09) + i * 1.9;
      const x = side * (forest ? 22 : 28) + Math.sin(t) * (forest ? 14 : 18);
      const y = (forest ? 22 : 16) + Math.sin(t * 2.1 + i) * 7 + (i % 3) * 4;
      const z = -28 - ((i * 23 + now * 7) % 102);
      const vx = Math.cos(t) * 14, vy = Math.cos(t * 2.1 + i) * 10, vz = -7;
      D.set(vx, vy, vz).normalize(); Q.setFromUnitVectors(FWD, D);
      // Forest-green Survey Corps cloak + rider silhouette
      plank.pose(V.set(x, y, z), Q, S.set(.55, 1.35, 1.5), '#264d32');
      lump.pose(V.set(x + D.x * .35, y + .45, z + D.z * .35), Q, S.setScalar(.26), '#e6c5b0');
      // Compressed ODM gas plume trailing behind
      if (Math.random() < .42 && this.dust.list.length < 350) {
        this.dust.add({ x: x - D.x * .9, y: y - .2, z: z - D.z * .9, vx: -D.x * 3, vy: .6, vz: -D.z * 3, size: .45, grow: .95, colour: '#f2f7f8', alpha: .42, life: .65, drag: 1.8 });
      }
    }
  }

  /** Renders jagged vertical golden Attack on Titan Shifter lightning bolts slamming down from the clouds. */
  private lightning(dt: number) {
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i]; b.life -= dt; if (b.life <= 0) { this.bolts.splice(i, 1); continue; }
      const fade = b.life / b.max, thick = (.55 + fade * 1.35) * (Math.random() > .25 ? 1 : .45);
      let px = b.x, py = 0, pz = b.z;
      for (let s = 1; s <= 11; s++) {
        const ny = s * 8.6, nx = b.x + (s < 11 ? (model.hash(b.seed + s * 13 + Math.floor(b.life * 28)) - .5) * 7.5 : 0), nz = b.z + (model.hash(b.seed + s * 7) - .5) * 3;
        this.bone(this.eyes, V.set(px, py, pz), W.set(nx, ny, nz), thick * (1.1 - s * .04), fade > .5 ? '#fff3a8' : '#ffbb38', 1.15);
        if (s === 4 || s === 7) this.bone(this.eyes, V.set(nx, ny, nz), W.set(nx + (s === 4 ? -9 : 10), ny - 10, nz + 3), thick * .48, '#ffd24c', 1.1);
        px = nx; py = ny; pz = nz;
      }
    }
  }

  private pieces(dt: number) {
    const { stone, plank } = this.shapes; for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i]; b.life -= dt; if (b.life < 0) { this.bits[i] = this.bits[this.bits.length - 1]; this.bits.pop(); continue; }
      b.v.y -= 28 * dt; b.p.addScaledVector(b.v, dt); const low = floor(b.p.z) + b.s.y; if (b.p.y < low) { if (this.look.water && b.p.z < RULES.shore - 2 && b.p.z > RULES.canalEnd + 2) b.life = Math.min(b.life, .3); b.p.y = low; b.v.y *= -.36; b.v.x *= .66; b.v.z *= .66; b.w *= .5; }
      if (Math.abs(b.w) > .1) b.q.premultiply(Q.setFromAxisAngle(b.ax, b.w * dt)); (b.plank ? plank : stone).pose(b.p, b.q, S.copy(b.s).multiplyScalar(Math.min(1, b.life * 2.5)), b.colour);
    }
  }

  /** `real` is time passed on the clock; the fight itself may be running slower. */
  frame(real: number, hands: Shown[]) {
    const { fight, camera, lens } = this, dt = real * this.tempo, now = (this.time.value += dt); this.slowed -= real; this.rested += real;
    for (const e of fight.take()) this.show(e);
    this.trauma = Math.max(0, this.trauma - real * 1.5); this.slump += ((fight.over ? 1 : 0) - this.slump) * ease(fight.over ? 2.2 : 5, real); const k = this.calm ? 0 : this.trauma ** 2, { eye } = RULES;
    // Tips the view up for anything whose head would be off the top, since that is where its weak spot is.
    const need = fight.giants.reduce((n, g) => (g.state === 'fall' ? n : Math.max(n, Math.atan2(g.h * .97 - eye.y, Math.hypot(g.x, g.z)))), 0); this.tall += (clamp((need - .34) / .25, 0, 1) - this.tall) * ease(1.8, real); const fov = this.wide + this.tall * (this.wide > 70 ? 6 : CFG.widen); if (Math.abs(fov - camera.fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.position.set(eye.x + Math.sin(now * .5) * .12, eye.y + Math.sin(now * .9) * .1 - this.slump * 8.5, eye.z); camera.rotation.set(CFG.look + this.tall * CFG.tilt + this.slump * .5 + Math.sin(now * 31) * .022 * k, Math.sin(now * 27 + 1) * .022 * k, Math.sin(now * 23 + 2) * .03 * k + this.slump * .28); camera.updateMatrixWorld();
    for (const b of Object.values(this.shapes)) b.start(); this.eyes.start(); this.spots.start(); this.bars.start();
    for (const g of fight.giants) {
      this.giant(g);
      // A ring closes on a giant winding up, and turns white when a punch will counter it.
      if (g.state === 'windup') { const left = clamp(1 - g.t / fight.windup, 0, 1), now = fight.exposed(g); this.spots.pose(V.set(g.x, floor(g.z) + g.h * .66, g.z + g.h * .2), R.copy(camera.quaternion), S.setScalar(g.h * (.12 + left * .34)), now ? '#ffffff' : '#ff5a3c'); }
    }
    this.sinceFrame += real; this.frameLeft -= real; this.rush = Math.max(fight.raging > 0 && !this.calm ? .22 : 0, this.rush - real * 2.6); lens.set.rush.value = this.rush; lens.set.impact.value = this.frameLeft > 0 ? 1 : 0;
    if (this.rush < .3) lens.set.focus.value.lerp(CENTRE, ease(4, real));
    if (fight.raging > 0 && dt) for (const w of this.wrists) if (w.live && Math.random() < .5) this.glow.add({ x: w.at.x + rnd(1.2), y: w.at.y + rnd(1), z: w.at.z + rnd(.6), vx: rnd(1.5), vy: 4 + Math.random() * 3, vz: rnd(1), size: .5 + Math.random() * .5, grow: -.5, colour: pick(['#ff5a30', '#ff9a4a']), alpha: .6, life: .5 });
    this.things(); this.hands(hands, real); this.pieces(dt); this.lightning(real); this.scouts(now);
    for (const b of Object.values(this.shapes)) b.done(); this.eyes.done(); this.marks(hands, now); this.spots.done(); this.bars.done();

    // Survey Corps signal smoke flares rising past the 50m Wall + battle ash/embers
    if (dt && !this.ar) {
      if (Math.random() < .18 && this.dust.list.length < 340) {
        this.dust.add({ x: -58 + rnd(3), y: 44 + Math.random() * 14, z: -152, vx: 2.5 + rnd(1), vy: 7 + Math.random() * 3, vz: rnd(1), size: 3.4, grow: 2.8, colour: this.look.flare, alpha: .55, life: 3.4, drag: .5 });
      }
      const { falls } = this.look;
      if (falls) for (let i = Math.random() < .5 ? 1 : 2; i > 0; i--) {
        const deep = -9 - Math.random() * 44, ember = falls === '#ffaa5e';
        (ember ? this.glow : this.dust).add({ x: rnd(10 - deep * .8), y: ember ? 1 + Math.random() * 7 : 13 + Math.random() * 12, z: deep, vx: 2.2 + rnd(1.5), vy: ember ? 2.6 + rnd(1) : -3.4 + rnd(1), vz: rnd(1), size: ember ? .18 : .24, grow: 0, colour: falls, alpha: .85, life: 2.8 });
      }
    }
    this.rings.step(dt); this.dust.step(dt); this.glow.step(dt, (write) => { if (!this.ar && this.look.mode !== 'forest') write(this.lamp.x, this.lamp.y, this.lamp.z, 6.5 + Math.sin(now * 2.4) * 2.2, LAMP, .82); });
    this.flash.intensity *= Math.exp(-dt * 6.5); const { shock } = lens.set; shock.value.z += dt * 1.5; shock.value.w *= Math.exp(-dt * 4); lens.set.time.value = now; lens.set.bright.value = 1 + this.trauma * .1 + Math.min(.25, this.flash.intensity / 4500);
    this.gl.info.reset(); lens.render(this.scene, camera); this.adapt(real * 1000);
  }
  /** Lowers sharpness, then effects, while the picture cannot keep up. Puts it all back if none of it helped, as when a battery saver holds the screen at 30. */
  private adapt(gap: number) {
    const { gaps } = this; if (gaps.done || this.rested < 0 || !gap || gap > 90) return; gaps.sum += gap; if (++gaps.n < 100) return; const mean = gaps.sum / gaps.n; gaps.sum = gaps.n = 0;
    if (mean < (this.seeing ? CFG.slowCamera : CFG.slow)) return; gaps.first ??= { mean, ratio: this.ratio, level: this.level };
    if (this.ratio > .95) this.ratio *= .84; else if (this.level > 0) this.level--; else if (this.ratio > .7) this.ratio *= .84;
    else { gaps.done = true; if (mean < gaps.first.mean * .9) return; this.ratio = gaps.first.ratio; this.level = gaps.first.level; } this.resize();
  }
  load() { const { calls, triangles } = this.gl.info.render; return { calls, triangles, bits: this.bits.length, ratio: this.ratio, level: this.level }; }
  dispose() { this.scene.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; o.geometry.dispose(); for (const m of [o.material].flat()) { m.uniforms?.map?.value?.dispose(); m.dispose(); } if (o instanceof THREE.InstancedMesh) o.dispose(); }); this.mask?.dispose(); this.lens.dispose(); this.env.dispose(); this.sun.shadow.map?.dispose(); this.gl.dispose(); }
}
/** Flesh bruises slightly as a Titan weakens. */
const worn = (colour: string, whole: number) => `#${TINT.set(colour).lerp(BRUISE, (1 - whole) * .35).getHexString()}`, TINT = new THREE.Color(), BRUISE = new THREE.Color('#6b2828');
type Air = Record<'haze' | 'low' | 'high' | 'cloud', { value: THREE.Color }>;
const CENTRE = new THREE.Vector2(.5, .5);
const LAMP = new THREE.Color('#ffb854').multiplyScalar(2.2);

const NOISE = `float h3(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
/** A solid surface with grain and small bumps, so stone, flesh and timber never look like plastic. */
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
        float grain = n3(vGrain * 2.3) * .55 + n3(vGrain * 7.) * .3 + n3(vGrain * 21.) * .15; ${wash ? 'diffuseColor.rgb = mix(diffuseColor.rgb, wash.rgb * (.72 + .7 * dot(diffuseColor.rgb, vec3(.2126, .7152, .0722))), wash.a);' : ''} diffuseColor.rgb *= .88 + grain * .24;`)
      // Drawn light: it falls in flat steps with a crisp edge, highlights are held back, and a thin bright line runs along the lit rim.
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { vec3 tone = vec3(.2126, .7152, .0722); float lit = dot(reflectedLight.directDiffuse, tone) / max(.02, dot(material.diffuseColor, tone)), s = lit / .52, step_ = (floor(s) + smoothstep(.36, .54, fract(s))) * .52;
          reflectedLight.directDiffuse *= min(3., step_ / max(lit, .001)); reflectedLight.directSpecular *= .3; reflectedLight.indirectSpecular *= .55;
          float rim = pow(1. - max(0., dot(normal, normalize(vViewPosition))), 3.5); reflectedLight.directDiffuse += material.diffuseColor * smoothstep(.42, .55, rim) * smoothstep(.1, .5, lit) * .55; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (grain - .5) * .35, .08, 1.);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 px = dFdx(vViewPosition), py = dFdy(vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1), hx = dFdx(grain), hy = dFdy(grain); vec3 g = sign(det) * (hx * r1 + hy * r2); normal = normalize(abs(det) * normal + g * .006); }`);
  };
  return m;
}
/** Dramatic Paradis sky with towering cloud banks lit from the horizon. */
function sky(time: THREE.IUniform, air: Air) {
  return new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { time, sun: { value: SUN }, ...air }, vertexShader: 'varying vec3 v; void main() { v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float time; uniform vec3 sun, haze, low, high, cloud; varying vec3 v; ${NOISE} float puff(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * n3(vec3(p, time * .012 + float(i) * 3.)); p = p * 2.07 + 7.; a *= .5; } return s; }
      void main() { vec3 d = normalize(v); float y = max(d.y, 0.); vec3 c = mix(haze, low, smoothstep(0., .08, y) * smoothstep(.34, .06, y) * .75); c = mix(c, high, smoothstep(.07, .62, y)); vec2 p = d.xz / (y + .11);
        float k = puff(p * vec2(.55, 1.25) + vec2(time * .006, 0.)), dense = smoothstep(.47, .74, k) * smoothstep(.015, .16, y), under = puff(p * vec2(.55, 1.25) + sun.xz * .22); c = mix(c, mix(mix(high, haze, .5), cloud * 1.2, clamp(.55 + (k - under) * 3.5, 0., 1.)), dense * .88);
        float s = max(0., dot(d, sun)); c += vec3(1., .72, .42) * (pow(s, 12.) * .4 + pow(s, 900.) * 40.); gl_FragColor = vec4(d.y < 0. ? mix(haze, vec3(.32, .3, .28), min(1., -d.y * 3.)) : c, 1.); }` });
}
/** The Trost / Shiganshina district canal: flowing river ripples reflecting the Wall and sky. */
function water(time: THREE.IUniform, air: Air) {
  return new THREE.ShaderMaterial({ transparent: true, uniforms: { time, sun: { value: SUN }, ...air }, vertexShader: 'varying vec3 w; void main() { vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `uniform float time; uniform vec3 sun, haze, low, high; varying vec3 w; ${NOISE} float tide(vec2 p) { return n3(vec3(p * .22 + vec2(time * .25, 0.), time * .12)) * 1.4 + n3(vec3(p * .65 + vec2(time * .38, time * .1), time * .25)) * .5; }
      void main() { vec3 to = cameraPosition - w; float d = length(to); to /= d; float calm = 1. / (1. + d * .018), e = .12 + d * .004, h = tide(w.xz); vec3 n = normalize(vec3((h - tide(w.xz + vec2(e, 0.))) / e * calm, 1.8, (h - tide(w.xz + vec2(0., e))) / e * calm));
        float f = .04 + .96 * pow(1. - max(0., dot(n, to)), 5.), edge = min(abs(w.z + 47.), abs(w.z + 69.)); vec3 deep = mix(vec3(.24, .34, .32), vec3(.1, .2, .24), smoothstep(1., 7., edge)), up = mix(low, high, clamp(reflect(-to, n).y * 2., 0., 1.)); vec3 c = mix(deep * (.8 + h * .2), up, f * .78);
        c += vec3(1., .8, .55) * pow(max(0., dot(reflect(-to, n), sun)), 180.) * 4.; float foam = smoothstep(1.2, 0., edge) * .55; c = mix(c, vec3(.92, .94, .92), foam);
        c = mix(c, haze, 1. - exp(-d * d * .0048 * .0048)); gl_FragColor = vec4(c, smoothstep(.2, 2.2, edge) * .32 + .64); }` });
}
