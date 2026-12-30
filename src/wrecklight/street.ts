import * as THREE from 'three';
import { Puffs } from '../palmstead/effects';
import { Batch, tint } from '../palmstead/shapes';
import type { Quality } from '../quality';
import { Lens } from './lens';
import type { Kit } from './kit';
import { Mixed } from './mixed';
import * as model from './models';
import { CFG as ROAD, HOUSES, SIGNS, type Happening, type Race, type Thing } from './race';
import { facade, Flames, foliage, folk, glass, ground, jet, JUNCTIONS, lit, masonry, noise, ROOMS, sign, solid, type Shared } from './surfaces';

/** Values worth tuning. `shake` is how much of each knock reaches the camera, `kick` how much the view widens during a boost, `close` how many metres away the plainer models take over. `person` is the same for people: first the plainer ones, then the plainest, which have no shadow or reflection. `tall` is where buildings change, and `shade` how far off buildings and trees still cast shadows. */
const CFG = { shards: 420, shardsPhone: 200, bend: .00042, hill: .00008, fov: 54, slow: 20.5, slowCamera: 42, shutter: .0045, shake: .45, kick: 4, close: 70, closePhone: 18, person: [32, 60], personPhone: [12, 42], tall: 60, tallPhone: 30, shade: 84 };
/** The light shifts a little from one district to the next. */
const DISTRICTS = [{ haze: '#e9b88c', sky: '#ffffff' }, { haze: '#dfab93', sky: '#fff0ea' }, { haze: '#d8bd9d', sky: '#f4f6ff' }];
const EDGE = '#ffb46a', HERO = '#e8330f', PAINT = ['#d8d3c8', '#2c3a44', '#9c1f14', '#23607a', '#8f959a', '#1f4a34', '#d99a1c', '#191b1f'];
const WALLS = [['#94523c', '#7d4334', '#a5674a', '#8a5a48', '#b07a58'], ['#d9c9a8', '#cfae7c', '#e2d8c4', '#c98a6c', '#a9b5ae', '#dccb9c', '#bcc7cc'], ['#4b5a60', '#5c5a52', '#3d4a52'], ['#b5aea0', '#9a948a', '#c4b9a6']];
const COATS = ['#b8352a', '#2f5d8a', '#d9a520', '#e8e2d4', '#3b7a57', '#7a3f6d', '#d9713a', '#27303a', '#5fa3b0', '#c78fa0', '#8a8f3a', '#4a4f8f', '#efe9dc', '#96512f', '#1f6f6a', '#c9c2b2', '#a3262f', '#6d7f8c', '#e0b85a', '#31473a', '#d0573f', '#54789a', '#8b7a66', '#efd9b0'];
/** Which of those each building is painted from, in the order of HOUSES. */
const PAINTED = [0, 0, 1, 1, 1, 3, 3, 3], LEAVES = ['#4f7a24', '#5d8429', '#436b25', '#6d8a2c', '#7f8b2b', '#a8842a', '#56802f', '#4a7430'];
const AWNING = ['#b8352a', '#2d6a4f', '#24557a', '#c9872a'];
const SUN = new THREE.Vector3(.3, .52, -.8).normalize();
const rnd = (n: number) => (Math.random() - .5) * 2 * n, clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
/** The same number every time for the same input, so a building keeps its looks. */
const fixed = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
type Piece = 'chunk' | 'sheet' | 'wheel' | 'sliver';
type Shard = { kind: Piece; x: number; y: number; z: number; vx: number; vy: number; vz: number; s: THREE.Vector3; q: THREE.Quaternion; ax: THREE.Vector3; w: number; colour: string; life: number };
type Spark = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; colour: string };
const V = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler(), A = new THREE.Vector3(), X = new THREE.Vector3(0, 0, 1);
const STUFF = ['lamp', 'post', 'bin', 'bench', 'cone', 'barrier', 'table', 'shelf', 'stall'] as const;
/** What also comes as a plainer model for further away. Cars keep the better one for longer. */
const CARS = ['saloon', 'suv', 'taxi', 'bus'] as const, BUSY = [...CARS, 'lamp', 'bench', 'table', 'shelf', 'stall'] as const;
type Solid = typeof STUFF[number] | typeof CARS[number] | Piece | 'hero' | 'ship' | 'frame' | 'gable' | 'hall';
/** Slight differences in how the same clothes look on different people, as if washed more or less often. */
const WASH = ['#ffffff', '#c9c4bd', '#e6eaf2', '#a9a6a6', '#f2e2d2', '#cfd8cf'];

/** Draws a race. The city is straight; the shaders curve it with distance, so a bend costs nothing. */
export class Street {
  private gl: THREE.WebGLRenderer; private scene = new THREE.Scene(); private camera = new THREE.PerspectiveCamera(CFG.fov, 1, .3, 700); private lens: Lens;
  private shared: Shared = { bend: { value: new THREE.Vector2() }, flip: { value: 1 }, far: { value: 0 }, lamps: { value: 0 }, haze: { value: new THREE.Color(DISTRICTS[0].haze) }, edge: { value: new THREE.Color(EDGE) }, noise: { value: noise() }, rooms: { value: Array.from({ length: ROOMS }, () => new THREE.Vector4()) } };
  private heat = { value: 0 }; private time = { value: 0 }; private me = { value: new THREE.Vector3() }; private sides = { value: Array.from({ length: JUNCTIONS }, () => 9999) };
  private mirror = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); private road: THREE.Mesh; private own: Record<string, THREE.IUniform>;
  private solids: Record<Solid, Batch>; private plain: Record<typeof BUSY[number], Batch>; private folk: Batch[]; private moves: ReturnType<typeof folk>; private shade: Batch; private walls: Batch; private tall: Mixed[]; private trees: Mixed[]; private panes: Batch; private vaults: Batch; private signs: Batch; private sparks: Batch; private marks: Batch; private flames: Flames; private glow: Puffs;
  private dome: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; private env: THREE.WebGLRenderTarget; private sky: THREE.WebGLRenderTarget; private jets: THREE.Mesh[] = [];
  private shards: Shard[] = []; private hot: Spark[] = []; private scars: { x: number; z: number; w: number; l: number; turn: number }[] = [];
  private skyline: { x: number; z: number; hx: number; hz: number; h: number; style: number; colour: string }[] = [];
  private burn = new THREE.PointLight('#ff8a3c', 0, 14, 1.6); private sun = new THREE.DirectionalLight('#ffd2a0', 4.2);
  // Where the car sits on its springs, and where the camera is being carried.
  private roll = 0; private pitch = 0; private yaw = 0; private sink = 0; private sinking = 0; private spin = 0; private was = 0; private cam = { x: ROAD.home, y: 0, vx: 0 }; private trauma = 0; private wide = 0;
  private ratio: number; private most: number; private gaps = { sum: 0, n: 0, before: 0, undo: () => {}, done: false }; private level: number;
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(canvas: HTMLCanvasElement, private kit: Kit, private race: Race, private seeing: boolean, private phone: boolean, quality: Quality = 'auto') {
    this.gaps.done = quality === 'best';
    this.gl = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'high-performance' });
    this.gl.toneMapping = THREE.NoToneMapping; this.gl.info.autoReset = false; this.gl.shadowMap.enabled = true; this.gl.shadowMap.autoUpdate = false;
    this.most = this.ratio = Math.min(devicePixelRatio || 1, seeing ? 1 : phone ? 1.35 : 1.5); this.level = phone || seeing ? 1 : 2;
    const { scene, shared } = this, plain = phone || seeing;
    this.lens = new Lens(this.gl, plain ? 2 : 4); this.lens.level = this.level;

    // The sky, once, as a picture; then again, blurred, as the light and reflections on everything.
    this.sky = paintSky(this.gl, plain ? 1024 : 2048);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 20), new THREE.MeshBasicMaterial({ map: this.sky.texture, side: THREE.BackSide, depthWrite: false, transparent: true })); this.dome.renderOrder = -10; this.dome.frustumCulled = false;
    const studio = new THREE.Scene(), maker = new THREE.PMREMGenerator(this.gl), sky = this.dome.clone(), low = new THREE.Mesh(new THREE.SphereGeometry(20, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc890').multiplyScalar(26) })); sky.material = this.dome.material.clone(); sky.material.color.multiplyScalar(1.5); low.position.copy(SUN).multiplyScalar(300); studio.add(sky, low);
    this.env = maker.fromScene(studio, 0, .1, 800); maker.dispose(); low.geometry.dispose(); low.material.dispose(); sky.material.dispose();
    scene.environment = this.env.texture; scene.environmentIntensity = 1;
    const { sun } = this, back = new THREE.DirectionalLight('#b9cfe0', .9); sun.target.position.set(0, 0, -34); sun.position.copy(SUN).multiplyScalar(90).add(sun.target.position); back.position.set(-4, 9, 12);
    sun.castShadow = true; sun.shadow.mapSize.setScalar(plain ? 1024 : 2048); Object.assign(sun.shadow.camera, { left: -44, right: 44, top: 46, bottom: -30, near: 5, far: 190 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .06;
    scene.add(this.dome, sun, sun.target, back, this.burn);

    const m = solid(shared), batch = (g: THREE.BufferGeometry, most: number, casts = true) => new Batch(g, m, most, scene, casts);
    this.solids = {
      lamp: batch(kit.model('lamp'), 40), post: batch(kit.model('post'), 16), bin: batch(kit.model('bin'), 40), bench: batch(kit.model('bench'), 40), cone: batch(kit.model('cone'), 30), barrier: batch(kit.model('barrier'), 12), table: batch(model.table(kit), 60), shelf: batch(model.shelf(kit), 60), stall: batch(model.stall(kit), 40),
      saloon: batch(kit.model('saloon'), 16), suv: batch(kit.model('suv'), 16), taxi: batch(kit.model('taxi'), 16), bus: batch(kit.model('bus'), 8), hero: batch(kit.model('hero'), 1), ship: batch(model.ship(), 1), frame: batch(model.frame(), 160), gable: batch(model.gable(), 60), hall: batch(model.hall(), 2),
      chunk: batch(model.chunk(), 260, !plain), sheet: batch(model.sheet(), 90, !plain), wheel: batch(kit.model('wheel'), 40), sliver: batch(model.sliver(), 300, false),
    };
    // Everyone three times over: as they look close by, further off, and in the distance.
    this.moves = folk(shared, kit); this.folk = [0, 1, 2].flatMap((level) => kit.crowd.people.map((_, who) => { const b = new Batch(kit.person(who, level), this.moves.cloth, 50, scene, level < 2); b.mesh.customDepthMaterial = this.moves.shadow; return b; }));
    const { PLAIN } = model, far = (name: Parameters<Kit['model']>[0], most: number, casts = true) => batch(kit.model(name, true), most, casts);
    this.plain = { saloon: far('saloon', 16), suv: far('suv', 16), taxi: far('taxi', 16), bus: far('bus', 8), lamp: far('lamp', 40), bench: far('bench', 40, false), table: batch(PLAIN.table(kit), 60, false), shelf: batch(PLAIN.shelf(), 60, false), stall: batch(PLAIN.stall(kit), 40, false) };
    this.walls = new Batch(model.block(), facade(shared), 340, scene); this.signs = new Batch(new THREE.PlaneGeometry(1, 1), sign(shared, SIGNS), 24, scene, false); this.signs.mesh.receiveShadow = false;
    // Buildings and trees: a set with shadows, and one further off without.
    const stone = masonry(shared), leafy = foliage(shared, kit), { houses, trees } = kit.town, shapes = HOUSES.flatMap(({ name }) => { const { whole, above = whole } = houses[name]; return [...whole.levels, ...above.levels]; });
    this.tall = [true, false].map((cast) => new Mixed(shapes, stone, 70, scene, cast)); this.trees = [true, false].map((cast) => new Mixed(trees.flat(), leafy, 80, scene, cast));
    const clear = glass(shared); this.panes = new Batch(model.pane(), clear, 160, scene, false); this.vaults = new Batch(model.vault(), clear, 2, scene, false); this.panes.mesh.renderOrder = this.vaults.mesh.renderOrder = 3; this.panes.mesh.receiveShadow = this.vaults.mesh.receiveShadow = false;
    this.sparks = new Batch(new THREE.BoxGeometry(1, 1, 1), lit(shared, 6), 260, scene, false); this.sparks.mesh.receiveShadow = false; this.sparks.mesh.renderOrder = 4;
    this.flames = new Flames(phone ? 120 : 220, shared, scene); this.glow = new Puffs(phone ? 160 : 260, true, scene); this.glow.bend.value = shared.bend.value; this.glow.flip = shared.flip;

    this.own = { mirror: { value: this.mirror.texture }, me: this.me, screen: { value: new THREE.Vector2() }, heat: this.heat, mirrored: { value: 1 }, sides: this.sides };
    this.road = new THREE.Mesh(new THREE.PlaneGeometry(150, ROAD.ahead + 30, 1, 100).rotateX(-Math.PI / 2).translate(0, 0, -ROAD.ahead / 2 + 5), ground(shared, this.own)); this.road.receiveShadow = true; this.road.frustumCulled = false; this.road.renderOrder = 1; scene.add(this.road);
    // Tyre marks, which leave with the road.
    const stain = new THREE.MeshBasicMaterial({ color: '#000', map: blot(), transparent: true, depthWrite: false, opacity: .6 }); stain.customProgramCacheKey = () => 'wrecklight-stain'; const bend = shared.bend;
    stain.onBeforeCompile = (c) => { c.uniforms.bend = bend; c.vertexShader = c.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 bend;').replace('#include <project_vertex>', 'vec4 atW = instanceMatrix * vec4(transformed, 1.); vec4 mvPosition = viewMatrix * vec4(atW.xyz + vec3(bend * atW.z * atW.z, 0.), 1.); gl_Position = projectionMatrix * mvPosition;'); };
    this.marks = new Batch(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), stain, 90, scene, false); this.marks.mesh.renderOrder = 2; this.marks.mesh.receiveShadow = false;
    // The soft dark patch where something meets the ground, which sunlight alone leaves out in the shade.
    this.shade = new Batch(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), stain, 130, scene, false); this.shade.mesh.renderOrder = 2; this.shade.mesh.receiveShadow = false;
    const flame = jet(shared, this.heat, this.time);
    for (let k = 0; k < 2; k++) { const j = new THREE.Mesh(new THREE.CylinderGeometry(.03, .13, 1, 16, 8, true).rotateX(Math.PI / 2).translate(0, 0, .5), flame); j.frustumCulled = false; j.renderOrder = 4; this.jets.push(j); scene.add(j); }

    // Streets further back: a row behind the first, then taller blocks.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 16; i++) { const style = Math.floor(Math.random() * 2); this.skyline.push({ x: side * 36, z: 20 - i * 20, hx: 7, hz: 10, h: 13 + Math.random() * 12, style, colour: this.wall(style, i * 3 + side) }); }
      for (let i = 0; i < 13; i++) { const style = 2 + Math.floor(Math.random() * 2); this.skyline.push({ x: side * (56 + Math.random() * 34), z: 20 - i * 25, hx: 8 + Math.random() * 5, hz: 7 + Math.random() * 5, h: 26 + Math.random() ** 1.5 * 52, style, colour: this.wall(style, i * 7 + side) }); }
    }
    // Prepares the shaders now, so the first crash does not stutter.
    this.resize(); this.gl.compile(scene, this.camera);
  }
  private wall(style: number, n: number) { const c = WALLS[style]; return c[((n % c.length) + c.length) % c.length]; }

  /** How much of the camera picture the sky lets through: 0 is all city. */
  set through(k: number) { this.dome.material.opacity = 1 - k; }
  resize() {
    const w = innerWidth, h = innerHeight; this.gl.setPixelRatio(this.ratio); this.gl.setSize(w, h, false);
    const W = this.gl.domElement.width, H = this.gl.domElement.height, k = this.level > 1 ? .5 : .34; this.lens.level = this.level; this.lens.resize(W, H); this.mirror.setSize(Math.max(2, Math.round(W * k)), Math.max(2, Math.round(H * k)));
    this.own.screen.value.set(W, H); this.own.mirrored.value = this.level > 0 ? 1 : 0; this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  // Breaking things
  private spray(x: number, y: number, z: number, n: number, colour: string, speed: number, vz: number, up = 3) {
    for (let k = 0; k < n && this.hot.length < 240; k++) { const a = Math.random() * 6.3, s = speed * (.25 + Math.random()); this.hot.push({ x, y, z, vx: Math.cos(a) * s, vy: Math.abs(Math.sin(a)) * s * .7 + Math.random() * up, vz: vz * (.3 + Math.random() * .8), life: .3 + Math.random() * .5, colour }); }
  }
  private throw(kind: Piece, t: Pick<Thing, 'x' | 'y' | 'z' | 'hx' | 'hy' | 'hz'>, colour: string, vx: number, vy: number, vz: number, size: [number, number, number], bits: number) {
    const most = this.phone ? CFG.shardsPhone : CFG.shards; if (this.shards.length > most * .7) bits = Math.ceil(bits / 3);
    for (let k = 0; k < bits && this.shards.length < most; k++) { const s = kind === 'wheel' ? 1 : .35 + Math.random() ** 2 * .9; this.shards.push({ kind, x: t.x + rnd(t.hx), y: Math.max(.15, t.y + rnd(t.hy)), z: t.z + rnd(t.hz), vx: vx * (.6 + Math.random() * .7) + rnd(2.6), vy: vy + Math.random() * 3.4, vz: vz * (.45 + Math.random() * .6), s: new THREE.Vector3(size[0] * s, size[1] * s, size[2] * s * (.6 + Math.random() * .7)), q: new THREE.Quaternion().random(), ax: kind === 'wheel' ? new THREE.Vector3(1, rnd(.2), rnd(.2)).normalize() : new THREE.Vector3().randomDirection(), w: kind === 'wheel' ? -10 : rnd(9), colour, life: 2 + Math.random() * 1.4 }); }
  }
  private dust(x: number, y: number, z: number, vz: number, size: number, n = 1) { for (let k = 0; k < n; k++) this.flames.add({ x: x + rnd(size * .5), y: y + rnd(size * .2), z: z + rnd(size * .4), vx: rnd(1), vy: .5, vz: vz * .5, size, grow: size * 1.5, life: .9 + Math.random() * .5, heat: 0, thick: .26 }); }
  /** Shaking builds up with each hit and fades. Its square is used, so small knocks do not show at all and big ones only a little. */
  private hit(by: number) { if (!this.calm) this.trauma = Math.min(1, this.trauma + by); if (this.phone && !this.calm && by > .2 && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(Math.round(by * 60)); }

  private show(h: Happening) {
    const { race } = this, few = this.phone ? .5 : 1, some = (n: number) => Math.ceil(n * few);
    if (h.type === 'smash') {
      const t = h.thing;
      if (t.kind === 'glass') { this.throw('sliver', t, '#d5ecea', h.vx, 0, h.vz, [.55, .55, .55], some(13)); this.throw('sheet', t, '#1c2422', h.vx, 1, h.vz, [.12, .5, 1.6], 1); if (Math.random() < .3) this.dust(t.x, 1, t.z, h.vz, 1.2); this.hit(.05); }
      else { this.throw('sheet', t, t.kind === 'stall' ? AWNING[t.colour % 4] : '#8a6038', h.vx, 1.6, h.vz, [1, 1, .8], some(4)); for (const c of ['#d23a22', '#e8a52a', '#5e9a3c', '#2f7fa8']) this.throw('chunk', t, c, h.vx, 1.4, h.vz, [.2, .2, .2], some(3)); this.dust(t.x, .8, t.z, h.vz, 1.2); this.hit(.12); }
    } else if (h.type === 'knock') { this.hit(h.thing.hy > 1.5 ? .22 : .08); this.dust(h.thing.x, .3, h.thing.z, h.vz, .8); if (h.thing.kind === 'lamp') this.spray(h.thing.x, .6, h.thing.z, some(8), '#ffc070', 4, h.vz); if (h.thing.kind === 'tree') this.throw('chunk', { ...h.thing, y: 3.6, hx: 1.2, hy: .8, hz: 1.2 }, '#52702a', h.vx, 1, h.vz * .5, [.22, .06, .22], some(12)); this.sinking -= .4; }
    // No blood: a puff of dust, and whatever they were carrying goes flying.
    else if (h.type === 'bowl') { const t = h.thing; this.dust(t.x, .7, t.z, h.vz, .9, 2); this.throw('chunk', { ...t, hy: .4 }, COATS[(t.colour + 5) % 24], h.vx * 1.2, 3, h.vz, [.3, .34, .16], 1); this.throw('chunk', { ...t, y: 1.6, hy: .1 }, COATS[(t.colour + 11) % 24], h.vx, 4, h.vz * .8, [.24, .12, .24], 1); this.hit(.16); this.sinking -= .5; }
    else if (h.type === 'ram') {
      const t = h.thing, colour = t.kind === 'bus' ? '#c2140f' : PAINT[t.colour % 8], z = Math.min(t.z + t.hz, 0), at = { ...t, z, hx: .7, hy: .4, hz: .3 };
      this.spray(t.x, t.y, z, some(16), '#ffb45e', 6, h.vz, 3); this.throw('sheet', at, colour, h.vx * .5, 2, h.vz, [.8, .8, 1], some(3)); this.throw('chunk', at, '#2a3036', 0, 1.6, h.vz, [.22, .22, .22], some(5)); this.throw('sliver', at, '#d5ecea', 0, 1.5, h.vz, [.3, .3, .3], some(8)); if (h.power > .9) this.throw('wheel', { ...at, y: .5, hy: .1 }, '#ffffff', h.vx, 2, h.vz, [1, 1, 1], 1);
      this.dust(t.x, .7, z, h.vz, 1.3, 2); this.hit(.3 + Math.min(.3, h.power * .12)); this.sinking -= 1.2;
    } else if (h.type === 'crash') { this.spray(race.x, .7, -2.2, some(18), '#ffc070', 5, 4); this.throw('chunk', { x: race.x, y: .8, z: -2.2, hx: 1, hy: .6, hz: .2 }, '#b8a58c', 0, 1.5, 3, [.24, .24, .24], some(9)); this.dust(race.x, .8, -2.2, 3, 1.6, 3); this.hit(.35 + Math.min(.25, h.power * .15)); }
    else if (h.type === 'scrape') { this.spray(race.x + h.side, race.y + .5, -.5, some(5), '#ffc070', 3, race.speed * .4, 2); this.hit(.03 + h.power * .08); }
    else if (h.type === 'boost') this.sinking -= .5;
  }
  private district() { return DISTRICTS[Math.floor(this.race.far / 500) % DISTRICTS.length]; }

  /** Everything built. Shops are a shell: rooms above, a floor below, and nothing but glass between, with the glass drawn as things. */
  private town(go: number) {
    const { race, walls, solids, signs, shared } = this; walls.start(); signs.start(); this.vaults.start(); this.tall.forEach((t) => t.start()); let room = 0;
    const put = (x: number, y: number, z: number, w: number, h: number, l: number, colour: string, kind: number) => walls.add(x, y, z, w, h, l, colour, 0, kind), roof = (b: { x: number; z: number; hx: number; hz: number; h: number }, style: number, n: number) => {
      if (style > 1) { put(b.x, b.h, b.z, b.hx * 1.1, 2.6, b.hz * .9, '#8d8a84', 4); return; }
      if (b.h > 24) return; solids.gable.add(b.x, b.h, b.z, b.hx * 2 + .5, 3.4, b.hz * 2, '#ffffff'); for (const d of [-.7, .6]) put(b.x - Math.sign(b.x) * 2.4, b.h, b.z + b.hz * d + fixed(n), 1.1, 4, .8, '#7d4334', 4);
    };
    for (const b of this.skyline) { b.z += go; if (b.z > 40) b.z -= b.x * b.x > 1600 ? 325 : 320; if (b.z < -ROAD.ahead - 12) continue; put(b.x, 0, b.z, b.hx * 2, b.h, b.hz * 2 - .3, b.colour, b.style + fixed(b.h) * .98); roof(b, b.style, b.h); }
    for (const b of race.buildings) {
      if (b.z + b.hz < -ROAD.ahead) continue;
      if (b.place === 'house') { this.raise(b.style, false, b.x, 0, b.z, b.hz, b.h, b.colour); continue; }
      if (room < ROOMS) shared.rooms.value[room++].set(b.x, b.z, b.hx, b.hz);
      put(b.x, 0, b.z, b.hx * 2, .03, b.hz * 2, '#ffffff', 5);
      if (b.place === 'hall') { solids.hall.add(0, 0, b.z, 1, 1, 1, '#ffffff'); this.vaults.add(0, 0, b.z, 1, 1, 1, '#ffffff'); for (const d of [-1, 1]) signs.add(0, 6.9, b.z + d * (b.hz + .25), 8.6, 1.7, 1, '#ffd9a0', d > 0 ? 0 : Math.PI, b.word); continue; }
      const s = Math.sign(b.x), street = s * ROAD.front, dark = ['#24352f', '#23303d', '#47201b', '#33302b'][b.colour % 4], glowing = ['#ffd08a', '#ffe9c8', '#ffb09a'][b.colour % 3];
      const n = Math.round(b.hz * 2 / HOUSES[b.style].long), hz = b.hz / n; for (let i = 0; i < n; i++) this.raise(b.style, true, b.x, 4.6, b.z + b.hz - (i * 2 + 1) * hz, hz, b.h - 4.6, b.colour);
      put(b.x, 4.5, b.z, b.hx * 2 - .1, .2, b.hz * 2 - .1, '#8d8a84', 4); put(street, 4.42, b.z, .5, .95, b.hz * 2 + .1, dark, 4); put(s * (ROAD.front + 14.1), 0, b.z, .2, 4.5, b.hz * 2, '#cdbb9c', 4);
      for (const x of [0, 14]) for (const d of [-1, 1]) put(street + s * x, 0, b.z + d * (b.hz - .1), .4, 4.5, .4, dark, 4);
      for (const d of [-.5, .5]) signs.add(street - s * .27, 4.9, b.z + d * b.hz, 4.6, .8, 1, glowing, -s * Math.PI / 2, b.word);
      for (const d of [.96, -.1]) { signs.add(street - s * 1.45, 5.95, b.z + d * b.hz, 2.3, .8, 1, glowing, 0, b.word); put(street - s * 1.45, 5.5, b.z + d * b.hz - .08, 2.4, .9, .1, dark, 4); }
    }
    for (; room < ROOMS; room++) shared.rooms.value[room].set(0, 0, 0, 0);
    for (const p of race.parks) put(p.x, 0, p.z, p.hx * 2, .06, p.hz * 2, '#ffffff', 6);
    this.sides.value.fill(9999); race.junctions.slice(0, JUNCTIONS).forEach((j, i) => { this.sides.value[i] = j.z; });
    walls.done(); signs.done(); this.vaults.done(); this.tall.forEach((t) => t.done());
  }
  /** One of the downloaded buildings, fitted to its plot. `above` leaves out the ground floor. */
  private raise(style: number, above: boolean, x: number, y: number, z: number, hz: number, h: number, colour: number) {
    const { whole, above: upper = whole } = this.kit.town.houses[HOUSES[style].name], b = above ? upper : whole, front = z + hz, far = front < -(this.phone || this.seeing ? CFG.tallPhone : CFG.tall);
    this.tall[front > -CFG.shade ? 0 : 1].pose(style * 4 + (above ? 2 : 0) + (far ? 1 : 0), V.set(x, y, z), Q.setFromAxisAngle(A.set(0, 1, 0), -Math.sign(x) * Math.PI / 2), S.set(hz * 2 / b.long, h / b.tall, 1), this.wall(PAINTED[style], colour), fixed(colour + h));
  }

  private things(dt: number, go: number) {
    const { solids, plain, race, folk, panes, shade } = this, lights: [number, number, number, number, string, number][] = [], all = [...Object.values(solids), ...Object.values(plain), ...folk, panes, shade], light = this.phone || this.seeing, close = light ? CFG.closePhone : CFG.close, [clear, seen] = light ? CFG.personPhone : CFG.person;
    all.forEach((b) => b.start()); this.trees.forEach((t) => t.start()); this.town(go);
    for (const t of race.things) {
      if (t.z < -ROAD.ahead) continue;
      if (t.kind === 'person') {
        // Someone lying in the road keeps still. Otherwise their feet keep up with the ground, or they stand and breathe.
        const { people } = this.kit.crowd, who = t.colour % people.length, { stride } = people[who], how = t.loose ? (t.y > .45 || t.vy > 1 ? 3 : 4) : t.flee > 0 ? 2 : Math.hypot(t.vx, t.vz) > .1 ? 1 : 0;
        const step = t.loose ? race.time * 9 + t.colour : how ? t.stride * Math.PI * 2 / (how > 1 ? stride.run : stride.walk) : race.time * 2.3 + t.stride; Q.setFromEuler(E.set(t.turn, t.face, 0, 'YXZ'));
        if (t.z > -60 && t.y < 1.2) shade.add(t.x, .04, t.z, .8, 1, t.loose ? 1.5 : .8, '#ffffff', t.face);
        folk[who + (t.z > -clear ? 0 : t.z > -seen ? 1 : 2) * people.length].pose(V.set(t.x, t.y, t.z), Q, S.setScalar(.95 + fixed(t.colour + who) * .09), WASH[Math.floor(t.colour / people.length) % WASH.length], who * 100 + how * 10 + step % 6.28318);
      } else if (t.kind === 'car' || t.kind === 'bus') {
        const name = t.kind === 'bus' ? 'bus' : t.colour % 5 === 4 ? 'taxi' : t.colour % 2 ? 'suv' : 'saloon', b = (t.z < -close * 1.6 && !t.loose ? plain : solids)[name], near = t.z > -120, c = Math.cos(t.face), s = Math.sin(t.face); b.add(t.x, t.y, t.z, 1, 1, 1, PAINT[t.colour % 8], t.face, t.loose ? (t.kind === 'bus' ? .03 : .3) : 0); if (t.z > -110) shade.add(t.x, .04, t.z, t.kind === 'bus' ? 3.6 : 2.9, 1, t.kind === 'bus' ? 12 : 5.6, '#ffffff', t.face);
        if (!t.loose && near) { const bus = t.kind === 'bus', l = Math.max(t.hx, t.hz) + (bus ? .05 : -.08), w = bus ? .95 : .6; for (const d of [-w, w]) { lights.push([t.x + c * d + s * l, bus ? 1.1 : .78, t.z - s * d + c * l, .7, '#ff2a1c', .4]); if (c < .3) lights.push([t.x + c * d - s * l, bus ? .8 : .58, t.z - s * d - c * l, 1, '#fff0d8', .5]); } }
        else if (t.loose && t.z > -70 && Math.random() < dt * 9) this.dust(t.x + rnd(.4), t.y + .5, t.z - c, 0, .7);
      } else if (t.kind === 'glass') { const turn = t.hz > t.hx ? Math.PI / 2 : 0, wide = Math.max(t.hx, t.hz) / 1.36; solids.frame.add(t.x, t.y, t.z, wide, 1, 1, '#ffffff', turn); panes.add(t.x, t.y, t.z, wide, 1, 1, '#ffffff', turn); }
      else if (t.kind === 'tree') {
        const size = .85 + fixed(t.colour) * .3; Q.setFromEuler(E.set(t.turn, t.loose ? t.face : t.colour * 2.4, 0, t.loose ? 'XYZ' : 'YXZ')); A.set(0, -t.hy, 0).applyQuaternion(Q); if (t.z > -90) shade.add(t.x, .04, t.z, 3.4, 1, 3.4, '#ffffff');
        this.trees[t.z > -CFG.shade ? 0 : 1].pose(t.colour % 2 * 2 + (t.z < -close ? 1 : 0), V.set(t.x, t.y, t.z).add(A), Q, S.setScalar(size), LEAVES[t.colour % LEAVES.length]);
      } else {
        Q.setFromEuler(E.set(t.turn, t.face, 0, t.loose ? 'XYZ' : 'YXZ')); (t.z < -close && t.kind in plain ? plain[t.kind as keyof typeof plain] : solids[t.kind]).pose(V.set(t.x, t.y, t.z), Q, S.setScalar(1), t.kind === 'stall' ? AWNING[t.colour % 4] : COATS[t.colour % 24]);
        if (t.kind === 'lamp' && !t.loose && t.z > -170) lights.push([t.x - Math.cos(t.face) * 1.75, 6.42, t.z, 1.7, '#ffbf78', .5]);
      }
    }
    for (const b of this.shards) solids[b.kind].pose(V.set(b.x, b.y, b.z), b.q, S.copy(b.s).multiplyScalar(Math.min(1, b.life * 2.5, Math.max(.05, (5 - b.z) / 7))), b.colour);
    this.me.value.set(race.x, race.y, 0); this.hero(dt); shade.add(race.x, .04, 0, 3, 1, 5.8, '#ffffff', this.yaw);
    all.forEach((b) => b.done()); this.trees.forEach((t) => t.done());
    return lights;
  }
  /** The player's own car, leaning on its springs and pointing where it is going. */
  private hero(dt: number) {
    const { race, solids } = this, flying = race.craft === 'ship', push = (race.speed - this.was) / Math.max(dt, .004); this.was = race.speed;
    this.roll += (clamp(-race.vx * (flying ? .045 : -.007), -.5, .5) - this.roll) * ease(7, dt); this.pitch += (clamp(push * .0016, -.03, .03) - this.pitch) * ease(5, dt); this.yaw += (-Math.atan2(race.vx, Math.max(race.speed, 7)) * .85 - this.yaw) * ease(12, dt);
    this.sinking += (-this.sink * 190 - this.sinking * 17) * dt; this.sink = clamp(this.sink + this.sinking * dt, -.08, .08); this.spin -= race.speed * dt / .32;
    const y = race.y + (flying ? Math.sin(race.time * 1.7) * .05 : this.sink), rise = clamp(race.vy * (flying ? .05 : 0), -.3, .3) + this.pitch, { yaw } = this; Q.setFromEuler(E.set(rise, yaw, this.roll, 'YXZ')); const q = Q.clone(), at = new THREE.Vector3(race.x, y, 0);
    solids[flying ? 'ship' : 'hero'].pose(at, q, S.setScalar(1), HERO);
    if (!flying) for (const [x, z] of [[-.8, -1.37], [.8, -1.37], [-.8, 1.37], [.8, 1.37]]) {   // the wheel is a right-hand one, so the left ones are turned round
      const left = x < 0; V.set(x, .32 - this.sink, z).applyQuaternion(q).add(at);
      solids.wheel.pose(V, new THREE.Quaternion().setFromEuler(E.set(rise, yaw - (z < 0 ? race.vx * .025 : 0), 0, 'YXZ')).multiply(new THREE.Quaternion().setFromAxisAngle(A.set(1, 0, 0), this.spin)).multiply(new THREE.Quaternion().setFromAxisAngle(A.set(0, 1, 0), left ? Math.PI : 0)), S.setScalar(1), '#ffffff');
    }
    const heat = this.heat.value; this.jets.forEach((j, k) => { const d = k ? 1 : -1; j.visible = heat > .03; j.position.set(d * (flying ? .62 : .36), flying ? .56 : .46, flying ? 1.95 : 2.24).applyQuaternion(q).add(at); j.quaternion.copy(q); j.scale.set(flying ? 1.4 : .9, flying ? 1.4 : .9, .2 + heat * (.8 + Math.random() * .12)); });
    this.burn.position.set(race.x, y + .7, 3.6); this.burn.intensity = heat * 14;
  }
  private move(dt: number, go: number) {
    const { race } = this, list = this.shards;
    for (let n = list.length - 1; n >= 0; n--) {
      const b = list[n]; b.life -= dt; b.vy -= 15 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt + go; const low = b.kind === 'wheel' ? .32 : .07;
      if (b.y < low && b.vy < 0) { b.y = low; b.vy *= b.kind === 'wheel' ? -.5 : -.25; b.vx *= .7; b.vz *= .72; b.w *= b.kind === 'wheel' ? .98 : .55; }
      b.q.premultiply(Q.setFromAxisAngle(b.ax, b.w * dt)); if (b.life <= 0 || b.z > 5) { list[n] = list[list.length - 1]; list.pop(); }
    }
    const { hot } = this, sparks = this.sparks.start();
    for (let n = hot.length - 1; n >= 0; n--) {
      const p = hot[n]; p.life -= dt; p.vy -= 14 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt + go; if (p.y < .05 && p.vy < 0) { p.y = .05; p.vy *= -.4; p.vx *= .8; }
      if (p.life <= 0 || p.z > 6) { hot[n] = hot[hot.length - 1]; hot.pop(); continue; }
      V.set(p.vx, p.vy, p.vz + race.speed); const long = Math.max(.05, V.length() * .014), thin = .022 * Math.min(1, p.life * 3); sparks.pose(S.set(p.x, p.y, p.z), Q.setFromUnitVectors(X, V.normalize()), A.set(thin, thin, long), p.colour);
    }
    sparks.done();
    const marks = this.marks.start(); this.scars = this.scars.filter((m) => (m.z += go) < 14 && m.z > -230).slice(-85); for (const m of this.scars) marks.add(m.x, .015, m.z, m.w, 1, m.l, '#ffffff', m.turn); marks.done();
    if (race.craft === 'car' && Math.abs(race.vx) > 7.5) for (const d of [-.8, .8]) this.scars.push({ x: race.x + d, z: 1.4, w: .22, l: .6 + go * 1.6, turn: this.yaw });
    this.flames.step(dt, go);
  }

  /** `dt` is the time since the last picture, and `went` how far the car got in it. */
  frame(dt: number, gap: number, went = 0) {
    const { race, camera, shared, lens } = this;
    race.take().forEach((h) => this.show(h)); this.time.value = (this.time.value + dt) % 600; this.move(dt, went);
    shared.bend.value.set(race.bend * CFG.bend, race.hill * CFG.hill); shared.far.value = race.far % 72; shared.lamps.value = race.far % ROAD.lamps;
    const s = this.district(), k = ease(.5, dt); shared.haze.value.lerp(tint(s.haze), k); this.dome.material.color.lerp(tint(s.sky), k);
    this.heat.value += ((race.boosting ? 1 : 0) - this.heat.value) * ease(4, dt); const heat = this.heat.value, lights = this.things(dt, went);
    this.glow.step(dt, (write) => { for (const [x, y, z, size, c, a] of lights) write(x, y, z, size, tint(c), a); });

    // The camera follows at a steady distance. Within the road it swings less than the car does; in a shop it goes in after it, under the ceiling.
    const tall = clamp(1.25 / camera.aspect, 1, 2), c = this.cam, back = 7.6 * tall ** .85, inside = race.inside?.place === 'shop' ? 1 : 0; c.x += (race.x - clamp(race.x, -6, 6) * .16 - c.x) * ease(6, dt); c.y += (race.y - c.y) * ease(5, dt); c.vx += (race.vx - c.vx) * ease(3, dt);
    this.wide += ((this.calm ? 0 : heat * CFG.kick) - this.wide) * ease(2.5, dt);
    camera.position.set(c.x, (3 - inside * .25) * tall ** .6 + c.y * .7, back); V.set(c.x + c.vx * .12 + race.bend * .5, 1.55 + c.y * .62, -13); camera.up.set(0, 1, 0); camera.lookAt(V);
    this.trauma = Math.max(0, this.trauma - dt * 1.8); const shake = this.trauma ** 2 * CFG.shake, t = performance.now() / 1000, wave = (n: number) => Math.sin(t * 23 + n * 7) * .6 + Math.sin(t * 37 + n * 13) * .4;
    if (shake > .001) { camera.position.x += wave(1) * shake * .3; camera.position.y += wave(2) * shake * .3; camera.rotateZ(wave(3) * shake * .025); }
    camera.fov = CFG.fov + this.wide; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); this.dome.position.copy(camera.position); this.dome.rotation.y = -race.bend * .1;

    const u = lens.set; u.me.value.copy(this.me.value); u.time.value = t % 60; u.go.value = this.calm || !dt ? 0 : went / dt * CFG.shutter; u.split.value = 0; u.bright.value = 1.02;
    this.gl.info.reset();
    // The shadows are redrawn with the main view, as the reflection leaves some things out.
    if (this.level > 0) this.reflect(); this.gl.shadowMap.needsUpdate = true; lens.render(this.scene, camera); this.adapt(gap);
  }
  /** Draws everything above the road upside down, small, for the puddles to reflect. The shaders do the flipping, so it follows the bends exactly. */
  private reflect() {
    const { gl, shared, solids: s, plain: p } = this, hide = [this.road, this.dome, this.marks.mesh, this.shade.mesh, s.shelf.mesh, s.table.mesh, s.bench.mesh, s.bin.mesh, s.cone.mesh, s.chunk.mesh, s.sliver.mesh, s.stall.mesh, s.wheel.mesh, p.shelf.mesh, p.table.mesh, p.bench.mesh, p.stall.mesh, ...this.folk.slice(-this.kit.crowd.people.length).map((b) => b.mesh)], seen = hide.map((o) => o.visible); hide.forEach((o) => { o.visible = false; }); shared.flip.value = -1;
    gl.setRenderTarget(this.mirror); gl.setClearColor(0, 0); gl.autoClear = true; gl.render(this.scene, this.camera); gl.setRenderTarget(null);
    shared.flip.value = 1; hide.forEach((o, i) => { o.visible = seen[i]; });
  }
  /** Keeps the picture smooth: the costly effects go first, then sharpness. Goes back if a step did not help. */
  private adapt(gap: number) {
    const g = this.gaps; if (g.done || gap <= 0 || gap > 200 || document.hidden) return;
    g.sum += gap; if (++g.n < 80) return;
    const mean = g.sum / g.n; g.sum = g.n = 0;
    if (g.before && mean > g.before * .95) { g.undo(); g.done = true; this.resize(); return; }
    g.before = 0; if (mean < (this.seeing ? CFG.slowCamera : CFG.slow)) return;
    const { ratio, level } = this;
    if (ratio > this.most * .8) this.ratio = ratio * .84; else if (level > 0) this.level--; else if (ratio * .84 > .6) this.ratio = ratio * .84; else { g.done = true; return; }
    g.before = mean; g.undo = () => { this.ratio = ratio; this.level = level; }; this.resize();
  }
  load() { const { calls, triangles } = this.gl.info.render; return { calls, triangles, shards: this.shards.length, things: this.race.things.length, ratio: this.ratio, level: this.level }; }
  dispose() {
    this.scene.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; o.geometry.dispose(); for (const m of [o.material].flat()) { m.map?.dispose(); m.dispose(); } if (o instanceof THREE.InstancedMesh || o instanceof THREE.BatchedMesh) o.dispose(); });
    this.moves.shadow.dispose(); this.moves.frames.dispose(); this.lens.dispose(); this.mirror.dispose(); this.env.dispose(); this.sky.dispose(); this.shared.noise.value.dispose(); this.sun.shadow.map?.dispose(); this.gl.dispose();
  }
}
/** A soft dark smudge. */
function blot() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, f = g.createRadialGradient(32, 32, 4, 32, 32, 32); f.addColorStop(0, '#000000d0'); f.addColorStop(.5, '#00000080'); f.addColorStop(1, '#0000'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}

/** Paints a late afternoon sky once into a picture, with the sun low at the end of the street. Working it out for every frame would cost far more. */
function paintSky(gl: THREE.WebGLRenderer, wide: number) {
  const target = new THREE.WebGLRenderTarget(wide, wide / 2, { depthBuffer: false, colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), scene = new THREE.Scene();
  const m = new THREE.ShaderMaterial({ depthTest: false, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 vUv;
      float dice(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float noise(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(dice(i), dice(i + vec2(1, 0)), f.x), mix(dice(i + vec2(0, 1)), dice(i + vec2(1, 1)), f.x), f.y); }
      float cloud(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 6; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= .5; } return s; }
      void main() { float a = vUv.x * 6.28318, b = (vUv.y - .5) * 3.14159; vec3 d = vec3(-cos(a) * cos(b), sin(b), sin(a) * cos(b)), sun = normalize(vec3(.16, .17, -1.)); float h = max(0., d.y), s = max(0., dot(d, sun));
        vec3 c = mix(vec3(.88, .55, .3), vec3(.46, .5, .55), smoothstep(.0, .3, h)); c = mix(c, vec3(.13, .25, .44), smoothstep(.18, .85, h)); c = mix(c, vec3(.42, .44, .5), smoothstep(.2, -.9, dot(d, sun)) * .5);
        c += vec3(.5, .24, .07) * pow(s, 7.) + vec3(.6, .42, .22) * pow(s, 60.) + vec3(1., .9, .7) * smoothstep(.9988, .9994, s);
        vec2 p = d.xz / (h + .22) * vec2(1.1, 1.7); float n = cloud(p + cloud(p * .7) * .8), k = smoothstep(.5, .78, n) * smoothstep(.02, .2, h); c = mix(c, mix(vec3(.62, .47, .42), vec3(1., .8, .58), smoothstep(.75, .5, n) * .6 + s * s * .5), k * .8);
        c = mix(vec3(.2, .16, .13), c, smoothstep(-.05, .0, d.y)); gl_FragColor = vec4(c, 1.); }` });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); quad.frustumCulled = false; scene.add(quad);
  gl.setRenderTarget(target); gl.render(scene, new THREE.Camera()); gl.setRenderTarget(null); m.dispose(); quad.geometry.dispose();
  return target;
}
