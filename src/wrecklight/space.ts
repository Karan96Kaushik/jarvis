import * as THREE from 'three';
import { Puffs } from '../palmstead/effects';
import { Batch, tint } from '../palmstead/shapes';
import type { Quality } from '../quality';
import { Lens } from './lens';
import * as model from './models';
import { CFG as ROAD, type Happening, type Race, type Thing } from './race';
import { Flames, jet, LAMPS, lit, noise, road, solid, trail, type Shared } from './surfaces';

/** Values worth tuning. */
const CFG = { shards: 700, shardsPhone: 320, bend: .0011, hill: .00042, fov: 58, slow: 20.5, slowCamera: 42, gate: 520, shutter: .0105 };
/** The colours change as you travel: things in the way, road lights, haze in the distance, tint of the sky. */
const STRETCHES = [
  { blocks: ['#d8431c', '#f0a323', '#e6ddcb'], edge: '#58cbff', haze: '#1b3440', sky: '#ffffff' }, { blocks: ['#14a58c', '#ece5d6', '#1f7fbd'], edge: '#ffa63d', haze: '#40301f', sky: '#ffdcbd' },
  { blocks: ['#c62f45', '#f0b48f', '#5c51c9'], edge: '#5dffc0', haze: '#1c3a37', sky: '#cfe9ff' }, { blocks: ['#8fbf22', '#f3e7bd', '#1c8c78'], edge: '#ff6f58', haze: '#3b2430', sky: '#ffd3cc' },
];
const PAINT = ['#e08a12', '#dcd6ca', '#b72c14', '#127f8c', '#4a36a8', '#3c8a34'], ROCK = ['#7d6f70', '#625d68', '#8c7768'], HERO = '#f0350f', SUN = new THREE.Vector3(.6, .62, -.5).normalize();
const rnd = (n: number) => (Math.random() - .5) * 2 * n, pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
type Piece = 'chunk' | 'sheet' | 'wheel';
type Shard = { kind: Piece; x: number; y: number; z: number; vx: number; vy: number; vz: number; s: THREE.Vector3; q: THREE.Quaternion; ax: THREE.Vector3; w: number; colour: string; life: number };
type Spark = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; colour: string };
const V = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler(), A = new THREE.Vector3(), X = new THREE.Vector3(0, 0, 1), HOT = new THREE.Color();
type Solid = 'block' | 'crate' | 'pylon' | 'ramp' | 'ring' | 'coupe' | 'van' | 'tanker' | 'rock' | 'chunk' | 'sheet' | 'wheel' | 'hero' | 'ship' | 'gantry' | 'gate' | 'rail';

/** Draws a race. The world is straight; the shaders curve it with distance, so a bend costs nothing. */
export class Space {
  private gl: THREE.WebGLRenderer; private scene = new THREE.Scene(); private camera = new THREE.PerspectiveCamera(CFG.fov, 1, .3, 700); private lens: Lens;
  private shared: Shared = { bend: { value: new THREE.Vector2() }, flip: { value: 1 }, far: { value: 0 }, lamps: { value: 0 }, haze: { value: new THREE.Color(STRETCHES[0].haze) }, edge: { value: new THREE.Color(STRETCHES[0].edge) }, noise: { value: noise() } };
  private heat = { value: 0 }; private time = { value: 0 }; private me = { value: new THREE.Vector3() };
  private mirror = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); private road: THREE.Mesh; private own: Record<string, THREE.IUniform>;
  private solids: Record<Solid, Batch>; private streaks: Batch; private sparks: Batch; private marks: Batch; private flames: Flames; private glow: Puffs;
  private dome: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; private far = new THREE.Group(); private env: THREE.WebGLRenderTarget; private nebula: THREE.WebGLRenderTarget;
  private jets: THREE.Mesh[] = []; private trails: THREE.Mesh[] = []; private path: [number, number, number][] = [];
  private shards: Shard[] = []; private hot: Spark[] = []; private stars: [number, number, number][] = []; private belt: { x: number; y: number; z: number; r: number; turn: number; spin: number; colour: string }[] = []; private scars: { x: number; z: number; w: number; l: number; turn: number; life: number }[] = [];
  private flash = new THREE.PointLight('#ff8a3c', 0, 55, 1.4); private burn = new THREE.PointLight('#58cbff', 0, 16, 1.6); private sun = new THREE.DirectionalLight('#ffe9cf', 3.4);
  // Where the car sits on its springs, and where the camera is being carried.
  private roll = 0; private pitch = 0; private sink = 0; private sinking = 0; private spin = 0; private was = 0; private cam = { x: 0, y: 0, vx: 0, tilt: 0 };
  private trauma = 0; private wide = 0; private stop = 0; private pace = 1; private rested = 9; private shock = { at: new THREE.Vector3(), age: 9, strength: 0 };
  private ratio: number; private most: number; private gaps = { sum: 0, n: 0, before: 0, undo: () => {}, done: false }; private level: number;
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(canvas: HTMLCanvasElement, private race: Race, private seeing: boolean, private phone: boolean, quality: Quality = 'auto') {
    this.gaps.done = quality === 'best';
    this.gl = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'high-performance' });
    this.gl.toneMapping = THREE.NoToneMapping; this.gl.info.autoReset = false; this.gl.shadowMap.enabled = true; this.gl.shadowMap.autoUpdate = false;
    this.most = this.ratio = Math.min(devicePixelRatio || 1, seeing ? 1 : phone ? 1.35 : 1.5); this.level = phone || seeing ? 1 : 2;
    const { scene, shared } = this, plain = phone || seeing;
    this.lens = new Lens(this.gl, plain ? 2 : 4); this.lens.level = this.level;

    // The sky, once, as a picture; then again, blurred, as the light and reflections on everything.
    this.nebula = paintSky(this.gl, plain ? 2048 : 4096);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 20), new THREE.MeshBasicMaterial({ map: this.nebula.texture, side: THREE.BackSide, depthWrite: false, transparent: true }));
    this.dome.renderOrder = -10; this.dome.frustumCulled = false;
    const studio = new THREE.Scene(), maker = new THREE.PMREMGenerator(this.gl), light = (colour: string, power: number, r: number, at: THREE.Vector3) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(power) })); m.position.copy(at); studio.add(m); };
    const sky = this.dome.clone(); sky.material = this.dome.material.clone(); sky.material.color.multiplyScalar(2.4); studio.add(sky);
    light('#ffe2bd', 60, 24, SUN.clone().multiplyScalar(300)); light('#7ec4e6', 5, 70, new THREE.Vector3(170, 90, 260)); light('#e8a07a', 2.5, 80, new THREE.Vector3(-220, 60, 200));
    this.env = maker.fromScene(studio, 0, .1, 800); maker.dispose(); studio.traverse((o) => { if (o instanceof THREE.Mesh && o !== sky) { o.geometry.dispose(); o.material.dispose(); } }); sky.material.dispose();
    scene.environment = this.env.texture; scene.environmentIntensity = 1.15;
    const { sun } = this, back = new THREE.DirectionalLight('#a9d4ea', 1.15); sun.position.copy(SUN).multiplyScalar(60).add(V.set(0, 0, -26)); sun.target.position.set(0, 0, -26); back.position.set(5, 7, 12);
    sun.castShadow = true; sun.shadow.mapSize.setScalar(plain ? 1024 : 2048); Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 26, bottom: -26, near: 5, far: 130 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .05;
    scene.add(this.dome, this.far, sun, sun.target, back, this.flash, this.burn); this.planets();

    const m = solid(shared), batch = (g: THREE.BufferGeometry, most: number, casts = true) => new Batch(g, m, most, scene, casts);
    this.solids = {
      block: batch(model.block(), 170), crate: batch(model.crate(), 110), pylon: batch(model.pylon(), 60), ramp: batch(model.ramp(), 8), ring: batch(model.ring(), 8, false),
      coupe: batch(model.coupe(), 40), van: batch(model.van(), 40), tanker: batch(model.tanker(), 16), rock: batch(model.rock(plain ? 5 : 9), 130, false),
      chunk: batch(model.chunk(), phone ? 320 : 700, !plain), sheet: batch(model.sheet(), 160, !plain), wheel: batch(model.wheel(), 60), hero: batch(model.hero(), 1), ship: batch(model.ship(), 1),
      gantry: batch(model.gantry(ROAD.half), 8), gate: batch(model.gate(), 2, false), rail: batch(model.rail(), 2, false),
    };
    this.streaks = new Batch(new THREE.BoxGeometry(1, 1, 1), lit(shared, 1.3, .7), 170, scene, false); this.sparks = new Batch(new THREE.BoxGeometry(1, 1, 1), lit(shared, 9), 420, scene, false);
    this.streaks.mesh.receiveShadow = this.sparks.mesh.receiveShadow = false; this.streaks.mesh.renderOrder = this.sparks.mesh.renderOrder = 4;
    this.flames = new Flames(phone ? 190 : 380, shared, scene); this.glow = new Puffs(phone ? 260 : 420, true, scene); this.glow.bend.value = shared.bend.value; this.glow.flip = shared.flip;

    this.own = { mirror: { value: this.mirror.texture }, me: this.me, screen: { value: new THREE.Vector2() }, heat: this.heat, mirrored: { value: 1 } };
    this.road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD.half * 2 + .8, 262, 1, 90).rotateX(-Math.PI / 2).translate(0, 0, -119), road(shared, ROAD.half, this.own)); this.road.receiveShadow = true; this.road.frustumCulled = false; this.road.renderOrder = 1; scene.add(this.road);
    // Tyre marks and burns, which leave with the road.
    const stain = new THREE.MeshBasicMaterial({ color: '#000', map: blot(), transparent: true, depthWrite: false, opacity: .75 }); stain.customProgramCacheKey = () => 'wrecklight-stain'; const bend = shared.bend;
    stain.onBeforeCompile = (c) => { c.uniforms.bend = bend; c.vertexShader = c.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 bend;').replace('#include <project_vertex>', 'vec4 atW = instanceMatrix * vec4(transformed, 1.); vec4 mvPosition = viewMatrix * vec4(atW.xyz + vec3(bend * atW.z * atW.z, 0.), 1.); gl_Position = projectionMatrix * mvPosition;'); };
    this.marks = new Batch(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), stain, 90, scene, false); this.marks.mesh.renderOrder = 2; this.marks.mesh.receiveShadow = false;

    const flame = jet(shared, this.heat, this.time), line = trail(shared, this.heat);
    for (let k = 0; k < 2; k++) {
      const j = new THREE.Mesh(new THREE.CylinderGeometry(.03, .13, 1, 16, 8, true).rotateX(Math.PI / 2).translate(0, 0, .5), flame); j.frustumCulled = false; j.renderOrder = 4; this.jets.push(j);
      const g = new THREE.PlaneGeometry(1, 1, 39, 1), t = new THREE.Mesh(g, line); t.frustumCulled = false; t.renderOrder = 4; this.trails.push(t); scene.add(j, t);
    }
    for (let i = 0; i < (phone ? 70 : 150); i++) { const a = Math.random() * 6.3, d = 17 + Math.random() * 46; this.stars.push([Math.cos(a) * d, Math.sin(a) * d * .8 + 4, -Math.random() * 260]); }
    for (let i = 0; i < (phone ? 24 : 54); i++) { const big = i % 6 === 0; this.belt.push({ x: 0, y: 0, z: 30 - Math.random() * 290, r: big ? 5 + Math.random() * 9 : 1 + Math.random() * 2.6, turn: Math.random() * 6, spin: rnd(.4), colour: pick(ROCK) }); this.place(this.belt[i]); }
    // Prepares the shaders now, so the first crash does not stutter.
    this.resize(); this.gl.compile(scene, this.camera);
  }
  private place(b: { x: number; y: number; r: number }) { const side = Math.random() < .5 ? -1 : 1, d = ROAD.half + 9 + b.r * 1.6 + Math.random() ** 1.6 * 80; b.x = side * d; b.y = rnd(10 + d * .35) - 5; }

  private planets() {
    const uniforms = { noise: this.shared.noise, sun: { value: new THREE.Vector3(.72, .3, .6).normalize() } };
    const ball = (r: number, a: string, b: string, x: number, y: number, z: number, ring?: string) => {
      const g = new THREE.Group(); g.position.set(x, y, z);
      g.add(new THREE.Mesh(new THREE.SphereGeometry(r, 64, 44), new THREE.ShaderMaterial({ uniforms: { ...uniforms, a: { value: new THREE.Color(a) }, b: { value: new THREE.Color(b) }, ringed: { value: ring ? 1 : 0 } },
        vertexShader: 'varying vec3 n, v; void main() { n = normalize(position); vec4 w = modelMatrix * vec4(position, 1.); v = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
        // Bands of cloud that swirl into each other, a soft edge between day and night, and air glowing at the rim.
        fragmentShader: `uniform sampler2D noise; uniform vec3 a, b, sun; uniform float ringed; varying vec3 n, v; void main() { vec3 q = normalize(n); float lon = atan(q.z, q.x) / 6.28318, lat = q.y; vec2 swirl = texture2D(noise, vec2(lon * 3., lat * 1.3)).rg - .5;
          float band = texture2D(noise, vec2(lon * .5 + swirl.x * .1, lat * 1.05 + swirl.y * .09)).r * .55 + texture2D(noise, vec2(.37, lat * 1.9 + swirl.x * .06)).g * .6; vec3 c = mix(b, a, smoothstep(.3, .8, band)); c = mix(c, c * 1.5 + .06, smoothstep(.62, .85, texture2D(noise, vec2(lon * 5. + swirl.y * .3, lat * 6.)).g) * .35);
          float s = dot(q, sun), day = smoothstep(-.12, .55, s), rim = pow(1. - max(0., dot(q, v)), 3.); float shade = 1. - ringed * .55 * smoothstep(.05, .0, abs(lat - s * .16 - .1)); gl_FragColor = vec4(c * (day * 1.9 * shade + .015) + mix(a, vec3(.6, .8, 1.), .5) * rim * smoothstep(-.35, .5, s) * 1.6, 1.); }` })));
      if (ring) { const m = new THREE.Mesh(new THREE.RingGeometry(r * 1.32, r * 2.25, 128, 1), new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, uniforms: { ...uniforms, c: { value: new THREE.Color(ring) }, r: { value: r } }, vertexShader: 'varying vec3 p; varying vec3 o; void main() { p = position; o = mat3(modelMatrix) * position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `uniform sampler2D noise; uniform vec3 c, sun; uniform float r; varying vec3 p, o; void main() { float d = length(p) / r, k = (d - 1.32) / .93, g = texture2D(noise, vec2(k * 1.7, .2)).r * .6 + texture2D(noise, vec2(k * 6., .7)).g * .6; float gap = smoothstep(.0, .012, abs(k - .62) - .02);
          float along = dot(o, sun), off = length(o - sun * along) / r, dark = along < 0. ? smoothstep(.92, 1.06, off) : 1.; float a = smoothstep(.28, .85, g) * smoothstep(0., .04, k) * smoothstep(1., .9, k) * gap; gl_FragColor = vec4(c * (.35 + g * .9) * (dark * .95 + .05), a * .8); }` })); m.rotation.set(1.28, .3, 0); m.renderOrder = -5; g.add(m); }
      this.far.add(g);
    };
    ball(80, '#e8a873', '#6d3034', -205, 92, -400, '#e8cfae'); ball(26, '#7cc6d6', '#1c3f63', 205, 118, -430); ball(9, '#cfc8d6', '#514b66', 72, 66, -420);
    const star = new THREE.Mesh(new THREE.SphereGeometry(5, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff0d8').multiplyScalar(22) })); star.position.set(118, 34, -440); this.far.add(star);
  }

  /** How much of the camera picture the sky lets through: 0 is all space. */
  set through(k: number) { this.dome.material.opacity = 1 - k; }
  resize() {
    const w = innerWidth, h = innerHeight; this.gl.setPixelRatio(this.ratio); this.gl.setSize(w, h, false);
    const W = this.gl.domElement.width, H = this.gl.domElement.height, k = this.level > 1 ? .5 : .34; this.lens.level = this.level; this.lens.resize(W, H); this.mirror.setSize(Math.max(2, Math.round(W * k)), Math.max(2, Math.round(H * k)));
    this.own.screen.value.set(W, H); this.own.mirrored.value = this.level > 0 ? 1 : 0; this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  // Breaking things
  private spray(x: number, y: number, z: number, n: number, colour: string, speed: number, vz: number, up = 3) {
    for (let k = 0; k < n && this.hot.length < 400; k++) { const a = Math.random() * 6.3, s = speed * (.25 + Math.random()); this.hot.push({ x, y, z, vx: Math.cos(a) * s, vy: Math.abs(Math.sin(a)) * s * .7 + Math.random() * up, vz: vz * (.3 + Math.random() * .8), life: .35 + Math.random() * .75, colour: k % 4 ? colour : '#ffffff' }); }
  }
  private throw(kind: Piece, t: Thing, colour: string, vx: number, vy: number, vz: number, size: [number, number, number], bits: number) {
    const most = this.phone ? CFG.shardsPhone : CFG.shards; if (this.shards.length > most * .7) bits = Math.ceil(bits / 3);
    for (let k = 0; k < bits && this.shards.length < most; k++) { const s = kind === 'wheel' ? 1 : .35 + Math.random() ** 2 * .9; this.shards.push({ kind, x: t.x + rnd(t.hx), y: Math.max(.15, t.y + rnd(t.hy)), z: t.z + rnd(t.hz), vx: vx * (.6 + Math.random() * .7) + rnd(6), vy: vy + 1 + Math.random() * 8, vz: vz * (.55 + Math.random() * .6), s: new THREE.Vector3(size[0] * s, size[1] * s, size[2] * s * (.6 + Math.random() * .7)), q: new THREE.Quaternion().random(), ax: kind === 'wheel' ? new THREE.Vector3(1, rnd(.2), rnd(.2)).normalize() : new THREE.Vector3().randomDirection(), w: kind === 'wheel' ? -12 - Math.random() * 10 : rnd(15), colour, life: 1.8 + Math.random() }); }
  }
  private boom(x: number, y: number, z: number, r: number) {
    const v = -this.race.speed * .72, n = Math.round(r * (this.phone ? 1.6 : 3.2));
    for (let k = 0; k < n; k++) { const a = Math.random() * 6.3, s = Math.random() * r * .9; this.flames.add({ x: x + rnd(r * .14), y: y + rnd(.6), z: z + rnd(1), vx: Math.cos(a) * s, vy: Math.random() * r * .9, vz: v + Math.sin(a) * s, size: r * (.28 + Math.random() * .3), grow: r * .42, life: .7 + Math.random() * .9, heat: .85 + Math.random() * .3, thick: .75 }); }
    this.flames.add({ x, y, z, vz: v, size: r * 1.1, grow: r * 1.6, life: .22, heat: 1.1, thick: 0 });
    this.spray(x, y, z, this.phone ? 16 : 38, '#ffb15a', r * 2.6, v, 9); this.scars.push({ x, z, w: r * 1.1, l: r * 1.7, turn: rnd(1), life: 9 });
    this.flash.position.set(x, y + 2, z); this.flash.intensity = 260 * r; this.shock = { at: new THREE.Vector3(x, y, z), age: 0, strength: Math.min(1, r / 8) };
  }
  /** Shaking builds up with each hit and fades. Its square is used, so small knocks barely show and big ones really do. */
  private hit(by: number) { if (!this.calm) this.trauma = Math.min(1, this.trauma + by); if (this.phone && !this.calm && by > .3 && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(Math.round(by * 45)); }

  private show(h: Happening) {
    const { race } = this, blocks = this.stretch().blocks, v = -race.speed;
    if (h.type === 'smash') {
      const t = h.thing, colour = t.kind === 'rock' ? ROCK[t.colour] : blocks[t.colour], big = t.kind === 'rock' ? t.hx * .8 : .62;
      this.throw('chunk', t, colour, h.vx, h.vy, h.vz, [big, big, big], t.kind === 'rock' ? 10 : 7); if (t.kind !== 'rock') this.throw('sheet', t, t.kind === 'pylon' ? '#59636c' : colour, h.vx, h.vy + 2, h.vz, [1, 1, .8], 1);
      this.spray(t.x, t.y, t.z, this.phone ? 3 : 7, t.kind === 'rock' ? '#ffcf9a' : this.stretch().edge, 9, h.vz); if (Math.random() < .5) this.flames.add({ x: t.x, y: t.y, z: t.z, vz: h.vz * .6, size: 1.2, grow: 3.4, life: .8, heat: 0, thick: .3 });
      this.hit(.07 + h.power * .05); this.sinking -= .5;
    } else if (h.type === 'ram') {
      const t = h.thing, colour = t.kind === 'tanker' ? '#d8492a' : PAINT[t.colour], z = Math.min(t.z + t.hz, 0);
      this.spray(t.x, t.y, z, this.phone ? 18 : 44, '#ffb45e', 13, v * .8, 6); this.throw('sheet', { ...t, z, hz: .4 }, colour, 0, 4, v * .75, [1.1, 1, 1.3], 5); this.throw('wheel', { ...t, y: .5, hy: .1 }, '#ffffff', t.vx * .5, 3, v * .8, [1, 1, 1], 2); this.throw('chunk', { ...t, z, hz: .4 }, '#2a3036', 0, 3, v * .7, [.3, .3, .3], 6);
      this.flames.add({ x: t.x, y: t.y, z, vz: v * .7, size: 1.4, grow: 4, life: .35, heat: 1.1, thick: .2 }); this.hit(.42 + h.power * .1); this.sinking -= 2.2; this.flash.position.set(t.x, 1.5, z + 1); this.flash.intensity = 500;
      if (!this.calm) this.stop = Math.max(this.stop, t.kind === 'tanker' ? .1 : .055);   // the picture holds still for an instant, which the eye reads as weight
    } else if (h.type === 'explode') {
      this.boom(h.x, h.y, h.z, h.r); this.hit(h.r * .06 * clamp(1.4 + h.z / 60, .3, 1)); this.throw('chunk', { x: h.x, y: h.y, z: h.z, hx: 1, hy: .6, hz: 1.5 } as Thing, '#22252a', 0, 6, v * .7, [.5, .4, .5], 8);
      if (h.r > 8 && h.z > -70 && this.rested > 5 && !this.calm) { this.pace = .32; this.rested = 0; }   // the largest explosions get a moment of slow motion
    } else if (h.type === 'scrape') { this.spray(race.x + h.side, race.y + .35, 0, 16, '#ffc070', 6, race.speed * .45, 4); this.hit(.18); }
    else if (h.type === 'ring') { this.spray(h.thing.x, race.y + 1, -2, 30, this.stretch().edge, 16, v * .5); this.shock = { at: new THREE.Vector3(race.x, race.y + 1, -3), age: 0, strength: .5 }; }
    else if (h.type === 'land') { this.hit(Math.min(.4, h.hard * .02)); this.sinking -= Math.min(6, h.hard * .32); for (const d of [-.8, .8]) { this.spray(race.x + d, .1, 1.4, 9, '#ffc070', 6, race.speed * .35, 2); this.scars.push({ x: race.x + d, z: 1.4, w: .5, l: 5, turn: 0, life: 6 }); } }
    else if (h.type === 'boost') { this.hit(.12); this.sinking -= 1; if (race.craft === 'car' && race.y < .1) for (const d of [-.8, .8]) this.scars.push({ x: race.x + d, z: 1.6, w: .42, l: 7, turn: 0, life: 6 }); }
  }
  private stretch() { return STRETCHES[Math.floor(this.race.far / 1400) % STRETCHES.length]; }
  /** How fast time runs: 1, less for a moment after a big explosion, and almost nothing at the instant of a crash. */
  get tempo() { return this.stop > 0 ? .04 : this.pace; }

  private things(dt: number) {
    const { solids, race, glow } = this, s = this.stretch(), lights: [number, number, number, number, string, number][] = []; void glow;
    for (const b of Object.values(solids)) b.start();
    for (const t of race.things) {
      if (t.kind === 'rock') { Q.setFromEuler(E.set(t.turn, t.turn * .7, 0)); solids.rock.pose(V.set(t.x, t.y, t.z), Q, S.setScalar(t.hx * 1.1), ROCK[t.colour]); }
      else if (t.kind === 'car' || t.kind === 'tanker') {
        const wrecked = t.loose > 0, b = t.kind === 'tanker' ? solids.tanker : t.colour % 3 === 1 ? solids.van : solids.coupe; Q.setFromEuler(E.set(wrecked ? t.turn : 0, wrecked ? t.turn * .35 : 0, wrecked ? t.turn * .6 : 0));
        b.pose(V.set(t.x, t.y, t.z), Q, S.setScalar(1), PAINT[t.colour], wrecked ? 1 : 0);
        if (!wrecked) lights.push([t.x - .72, t.y - .05, t.z + t.hz + .1, 1.1, '#ff2a1c', .6], [t.x + .72, t.y - .05, t.z + t.hz + .1, 1.1, '#ff2a1c', .6]);
        else if (Math.random() < dt * (this.phone ? 26 : 55)) this.flames.add({ x: t.x + rnd(.5), y: t.y + .2, z: t.z + rnd(1), vx: t.vx * .3, vy: 1.5, vz: t.vz * .8, size: .9, grow: 2.2, life: .55 + Math.random() * .5, heat: .75, thick: .6 });
      }
      else if (t.kind === 'ramp') solids.ramp.add(t.x, 0, t.z, 1, 1, 1, s.edge);
      else if (t.kind === 'pad') { for (let k = 0; k < 3; k++) for (const d of [-1, 1]) solids.chunk.pose(V.set(t.x + d * .55, .03, t.z - 1.4 + k * 1.4), Q.setFromAxisAngle(A.set(0, 1, 0), d * .6), S.set(1.5, .05, .4), s.edge); lights.push([t.x, .25, t.z, 4.5, s.edge, .8]); }
      else if (t.kind === 'ring') { Q.setFromAxisAngle(X, race.time * 1.4); solids.ring.pose(V.set(t.x, t.y, t.z), Q, S.setScalar(1), s.edge); }
      else solids[t.kind].add(t.x, t.y, t.z, 1, 1, 1, s.blocks[t.colour]);
    }
    for (const b of this.belt) { Q.setFromEuler(E.set(b.turn, b.turn * .6, b.turn * .3)); solids.rock.pose(V.set(b.x, b.y, b.z), Q, S.setScalar(b.r), b.colour); }
    const lamps = race.far % LAMPS; this.shared.lamps.value = lamps; for (let k = 0; k < 6; k++) solids.gantry.add(0, 0, 8 - (k * LAMPS + 8 - lamps), 1, 1, 1, s.edge);
    const gate = CFG.gate - race.far % CFG.gate; if (gate < 235) solids.gate.pose(V.set(0, 0, -gate), Q.setFromAxisAngle(X, race.time * .05), S.setScalar(1), s.edge); else if (gate > CFG.gate - 30) solids.gate.pose(V.set(0, 0, CFG.gate - gate), Q.setFromAxisAngle(X, race.time * .05), S.setScalar(1), s.edge);
    for (const d of [-1, 1]) solids.rail.add(d * (ROAD.half + .55), 0, 0, 1, 1, 1, s.edge);
    for (const b of this.shards) solids[b.kind].pose(V.set(b.x, b.y, b.z), b.q, S.copy(b.s).multiplyScalar(Math.min(1, b.life * 2.5, Math.max(.05, (5 - b.z) / 7))), b.colour);
    this.me.value.set(race.x, race.y, 0); this.hero(dt);
    for (const b of Object.values(solids)) b.done();
    return lights;
  }
  /** The player's own car, leaning on its springs. */
  private hero(dt: number) {
    const { race, solids } = this, flying = race.craft === 'ship', push = (race.speed - this.was) / Math.max(dt, .004); this.was = race.speed;
    this.roll += (clamp(-race.vx * (flying ? .032 : -.0055), -.6, .6) - this.roll) * ease(8, dt); this.pitch += (clamp(push * .0011, -.05, .05) - this.pitch) * ease(6, dt);
    this.sinking += (-this.sink * 190 - this.sinking * 15) * dt; this.sink = clamp(this.sink + this.sinking * dt, -.1, .1); this.spin -= race.speed * dt / .41;
    const shiver = this.calm || flying ? 0 : Math.sin(race.time * 61) * .004 * race.speed / ROAD.boost, y = race.y + (flying ? Math.sin(race.time * 1.7) * .05 : this.sink + shiver);
    const rise = clamp(race.vy * (flying ? .03 : .022), -.4, .4) + this.pitch, yaw = -race.vx * .016; Q.setFromEuler(E.set(rise, yaw, this.roll)); const q = Q.clone(), at = new THREE.Vector3(race.x, y, 0);
    solids[flying ? 'ship' : 'hero'].pose(at, q, S.setScalar(1), HERO);
    if (!flying) for (const [x, z] of [[-.8, -1.35], [.8, -1.35], [-.81, 1.4], [.81, 1.4]]) { V.set(x, .41 - this.sink, z).applyQuaternion(q).add(at); solids.wheel.pose(V, new THREE.Quaternion().setFromEuler(E.set(rise, yaw - (z < 0 ? race.vx * .017 : 0), 0)).multiply(new THREE.Quaternion().setFromAxisAngle(A.set(1, 0, 0), this.spin)), S.setScalar(1), '#ffffff'); }
    const long = .5 + race.speed * .008 + this.heat.value * (1.5 + Math.random() * .3); this.jets.forEach((j, k) => { const d = k ? 1 : -1; j.position.set(d * (flying ? .62 : .36), flying ? .56 : .46, flying ? 1.95 : 2.24).applyQuaternion(q).add(at); j.quaternion.copy(q); j.scale.set(flying ? 1.5 : 1, flying ? 1.5 : 1, long); });
    this.burn.position.set(race.x, y + .7, 3.6); this.burn.color.copy(HOT.set('#ff7a30')).lerp(tint(this.stretch().edge), 1 - this.heat.value); this.burn.intensity = 5 + this.heat.value * 46;
    // The lines of light run back along the path actually driven.
    this.path.unshift([race.far, race.x, y]); while (this.path.length > 2 && race.far - this.path[this.path.length - 1][0] > 26) this.path.pop();
    this.trails.forEach((t, k) => {
      const p = t.geometry.attributes.position, side = (k ? 1 : -1) * (flying ? 2.1 : .72), high = flying ? .5 : .7; let n = 0;
      for (let i = 0; i < 40; i++) { const back = i / 39 * 22, want = race.far - back; while (n < this.path.length - 2 && this.path[n + 1][0] > want) n++; const [fa, xa, ya] = this.path[n], [fb, xb, yb] = this.path[Math.min(n + 1, this.path.length - 1)], f = fa > fb ? clamp((fa - want) / (fa - fb), 0, 1) : 0, x = xa + (xb - xa) * f + side, h = ya + (yb - ya) * f + high; p.setXYZ(i, x, h + .035, 2.2 + back); p.setXYZ(i + 40, x, h - .035, 2.2 + back); }
      p.needsUpdate = true;
    });
  }
  private move(dt: number) {
    const { race } = this, go = race.speed * dt, list = this.shards;
    for (let n = list.length - 1; n >= 0; n--) {
      const b = list[n]; b.life -= dt; b.vy -= 24 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt + go; const low = b.kind === 'wheel' ? .4 : .1;
      if (b.y < low && b.y > -.8 && b.vy < 0 && Math.abs(b.x) < ROAD.half + .4) { b.y = low; b.vy *= b.kind === 'wheel' ? -.6 : -.4; b.vx *= .8; b.vz *= .82; b.w *= b.kind === 'wheel' ? .98 : .7; }
      b.q.premultiply(Q.setFromAxisAngle(b.ax, b.w * dt)); if (b.life <= 0 || b.z > 5) { list[n] = list[list.length - 1]; list.pop(); }
    }
    const { hot } = this, sparks = this.sparks.start();
    for (let n = hot.length - 1; n >= 0; n--) {
      const p = hot[n]; p.life -= dt; p.vy -= 17 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt + go; if (p.y < .05 && p.vy < 0 && Math.abs(p.x) < ROAD.half) { p.y = .05; p.vy *= -.5; p.vx *= .8; }
      if (p.life <= 0 || p.z > 6) { hot[n] = hot[hot.length - 1]; hot.pop(); continue; }
      // Drawn as long as the shutter would make it.
      V.set(p.vx, p.vy, p.vz + race.speed); const long = Math.max(.06, V.length() * .02), thin = .035 * Math.min(1, p.life * 3); sparks.pose(S.set(p.x, p.y, p.z), Q.setFromUnitVectors(X, V.normalize()), A.set(thin, thin, long), p.colour);
    }
    sparks.done();
    const long = .3 + race.speed * .07, s = this.streaks.start(); for (const p of this.stars) { p[2] += go * .8; if (p[2] > 20) p[2] -= 280; s.add(p[0], p[1], p[2], .05, .05, long, '#cfe6ff'); } s.done();
    for (const b of this.belt) { b.z += go; b.turn += b.spin * dt; if (b.z > 30) { b.z -= 290; this.place(b); } }
    const marks = this.marks.start(); this.scars = this.scars.filter((m) => (m.z += go) < 14 && m.z > -230).slice(-85); for (const m of this.scars) marks.add(m.x, .015, m.z, m.w, 1, m.l, '#ffffff', m.turn); marks.done();
    if (race.craft === 'car' && race.y < .05 && Math.abs(race.vx) > 15) for (const d of [-.8, .8]) this.scars.push({ x: race.x + d, z: 1.4, w: .26, l: 1 + go * 1.6, turn: -race.vx / Math.max(20, race.speed), life: 5 });
    this.flames.step(dt, go);
  }

  frame(dt: number, gap: number) {
    const { race, camera, shared, lens } = this, real = dt;
    race.take().forEach((h) => this.show(h)); this.stop = Math.max(0, this.stop - real); if (this.stop <= 0) this.pace = Math.min(1, this.pace + real * (this.pace < .5 ? .35 : 1.6)); this.rested += real;
    dt *= this.tempo; this.time.value = (this.time.value + dt) % 600; this.move(dt);
    shared.bend.value.set(race.bend * CFG.bend, race.hill * CFG.hill); shared.far.value = race.far % 72;
    const s = this.stretch(), k = ease(1.2, dt); shared.edge.value.lerp(tint(s.edge), k); shared.haze.value.lerp(tint(s.haze), k); this.dome.material.color.lerp(tint(s.sky), k);
    this.heat.value += ((race.boosting ? 1 : 0) - this.heat.value) * ease(6, dt); const heat = this.heat.value, lights = this.things(dt);
    this.glow.step(dt, (write) => { for (const [x, y, z, size, c, a] of lights) write(x, y, z, size, tint(c), a); });

    // The camera is on a spring: it trails the car, then catches up, and looks into the turn.
    const tall = clamp(1.25 / camera.aspect, 1, 2), c = this.cam, back = 7.4 * tall ** .85 + heat * 1.3; c.x += (race.x * (tall > 1.3 ? .86 : .78) - c.x) * ease(11, dt); c.y += (race.y - c.y) * ease(9, dt); c.vx += (race.vx - c.vx) * ease(4, dt); c.tilt += (-race.vx * .0042 - race.bend * .035 - c.tilt) * ease(5, dt);
    this.wide += ((this.calm ? 0 : heat * 17 + Math.max(0, race.speed - ROAD.cruise) * .05) - this.wide) * ease(4, dt);
    camera.position.set(c.x, 2.9 * tall ** .6 + c.y * .7, back); V.set(c.x * .92 + c.vx * .07 + race.bend * 1.2, 1.5 + c.y * .62, -13); camera.up.set(Math.sin(c.tilt), Math.cos(c.tilt), 0); camera.lookAt(V);
    this.trauma = Math.max(0, this.trauma - real * 1.5); const shake = this.trauma ** 2 + (this.calm ? 0 : heat * .012), t = performance.now() / 1000, wave = (n: number) => Math.sin(t * 31 + n * 7) * .6 + Math.sin(t * 53 + n * 13) * .4;
    if (shake > .001) { camera.position.x += wave(1) * shake * .5; camera.position.y += wave(2) * shake * .4; camera.rotateZ(wave(3) * shake * .06); camera.rotateX(wave(4) * shake * .03); }
    camera.fov = CFG.fov + this.wide; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    this.dome.position.copy(camera.position); this.dome.rotation.y -= race.bend * race.speed * dt * .0011; this.far.position.x = camera.position.x - race.bend * 95; this.far.position.y = -race.hill * 25;
    this.flash.intensity *= Math.exp(-dt * 7); if (this.flash.intensity < 1) this.flash.intensity = 0;

    const u = lens.set, w = this.shock; w.age += dt; const p = w.at.clone(); p.z += race.speed * .28 * Math.min(w.age, 1); p.add(V.set(shared.bend.value.x * p.z * p.z, shared.bend.value.y * p.z * p.z, 0)).project(camera);
    u.shock.value.set(p.x * .5 + .5, p.y * .5 + .5, w.age * 1.7, this.calm || p.z > 1 ? 0 : w.strength * Math.max(0, 1 - w.age * 1.7)); u.me.value.copy(this.me.value); u.time.value = t % 60;
    u.go.value = this.calm ? 0 : race.speed * CFG.shutter * this.tempo; u.split.value = this.calm ? 0 : heat * .16 + this.trauma ** 2 * 1.1; u.bright.value += (1.02 - Math.min(.3, this.flash.intensity / 9000) - u.bright.value) * ease(10, real);

    this.gl.info.reset(); this.gl.shadowMap.needsUpdate = true;
    if (this.level > 0) this.reflect(); lens.render(this.scene, camera); this.adapt(gap);
  }
  /** Draws everything above the road upside down, small, for the road to reflect. The shaders do the flipping, so it follows the bends exactly. */
  private reflect() {
    const { gl, shared } = this, hide = [this.road, this.dome, this.far, this.marks.mesh, this.solids.rail.mesh], seen = hide.map((o) => o.visible); hide.forEach((o) => { o.visible = false; }); shared.flip.value = -1;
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
    this.scene.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; o.geometry.dispose(); for (const m of [o.material].flat()) { m.map?.dispose(); m.dispose(); } if (o instanceof THREE.InstancedMesh) o.dispose(); });
    this.lens.dispose(); this.mirror.dispose(); this.env.dispose(); this.nebula.dispose(); this.shared.noise.value.dispose(); this.sun.shadow.map?.dispose(); this.gl.dispose();
  }
}
/** A soft dark smudge. */
function blot() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, f = g.createRadialGradient(32, 32, 4, 32, 32, 32); f.addColorStop(0, '#000000d0'); f.addColorStop(.5, '#00000080'); f.addColorStop(1, '#0000'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}

/** Paints the nebula and stars once into a picture. Working it out for every frame would cost far more. */
function paintSky(gl: THREE.WebGLRenderer, wide: number) {
  const target = new THREE.WebGLRenderTarget(wide, wide / 2, { depthBuffer: false, colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), scene = new THREE.Scene();
  const m = new THREE.ShaderMaterial({ depthTest: false, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 vUv;
      float dice(vec3 p) { p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float noise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(dice(i), dice(i + vec3(1, 0, 0)), f.x), mix(dice(i + vec3(0, 1, 0)), dice(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(dice(i + vec3(0, 0, 1)), dice(i + vec3(1, 0, 1)), f.x), mix(dice(i + vec3(0, 1, 1)), dice(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
      float cloud(vec3 p) { float a = .5, s = 0.; for (int i = 0; i < 6; i++) { s += a * noise(p); p = p * 2.03 + 3.1; a *= .5; } return s; }
      void main() { float a = vUv.x * 6.28318, b = (vUv.y - .5) * 3.14159; vec3 d = vec3(cos(a) * cos(b), sin(b), sin(a) * cos(b));
        float warp = cloud(d * 2.2 + 4.), n = cloud(d * 3. + warp * 2.2), k = cloud(d * 5.5 - warp * 1.6 + 9.), belt = exp(-pow((d.y - .12 - (warp - .5) * .5) * 2.6, 2.));
        vec3 c = vec3(.012, .022, .045); c += vec3(.04, .3, .42) * pow(smoothstep(.36, .8, n), 1.4) * (.35 + belt * 1.1); c += vec3(.75, .27, .2) * pow(smoothstep(.45, .82, k), 1.6) * belt * .95; c += vec3(.95, .75, .5) * pow(smoothstep(.5, .85, n * k * 2.1), 3.) * belt * .7;
        c *= 1. - .6 * smoothstep(.5, .72, cloud(d * 7. + 20.)) * belt;
        for (int i = 0; i < 2; i++) { float g = i == 0 ? 95. : 170.; vec3 q = d * g, cell = floor(q); float s = dice(cell + 7.); vec3 off = fract(q) - .5; c += step(.975, s) * smoothstep(.3, .0, length(off)) * mix(vec3(1., .85, .7), vec3(.75, .88, 1.), fract(s * 91.)) * (i == 0 ? 1. : .55); }
        gl_FragColor = vec4(c, 1.); }` });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); quad.frustumCulled = false; scene.add(quad);
  gl.setRenderTarget(target); gl.render(scene, new THREE.Camera()); gl.setRenderTarget(null); m.dispose(); quad.geometry.dispose();
  return target;
}
