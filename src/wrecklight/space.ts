import * as THREE from 'three';
import { Puffs } from '../palmstead/effects';
import { Batch, tint } from '../palmstead/shapes';
import { CFG as ROAD, type Craft, type Happening, type Race, type Thing } from './race';

/** Values worth tuning. */
const CFG = { shards: 1100, shardsPhone: 520, bend: .0011, hill: .00042, fov: 62, slow: 22 };
/** The colours change as you travel: [three block colours, road edge, light]. */
const STRETCHES = [
  { blocks: ['#ff7a4d', '#ffc857', '#fff1dc'], edge: '#58cbff' }, { blocks: ['#4fe0c0', '#f6f1e7', '#2f9bd8'], edge: '#ffb04a' },
  { blocks: ['#ff5d73', '#ffd1b8', '#8f7bff'], edge: '#6dffc4' }, { blocks: ['#c6f24e', '#fff6d8', '#38b6a0'], edge: '#ff7f6b' },
];
const PAINT = ['#ffb52e', '#f4ede2', '#ef5a3c', '#4fd0d9', '#a78bfa', '#7ddc6f'], ROCK = ['#8d7f8c', '#6f6a80', '#a08a7d'];
const rnd = (n: number) => (Math.random() - .5) * 2 * n;
type Shard = { x: number; y: number; z: number; vx: number; vy: number; vz: number; s: THREE.Vector3; q: THREE.Quaternion; ax: THREE.Vector3; w: number; colour: string; life: number };
const V = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler();

/** Draws a race. The world is straight; the shaders curve it with distance, so a bend costs nothing. */
export class Space {
  private gl: THREE.WebGLRenderer; private scene = new THREE.Scene(); private camera = new THREE.PerspectiveCamera(CFG.fov, 1, .3, 700);
  private bend = { value: new THREE.Vector2() };
  private boxes: Batch; private rocks: Batch; private streaks: Batch; private smoke: Puffs; private fire: Puffs;
  private road: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; private dome: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; private far = new THREE.Group();
  private craft: Record<Craft, THREE.Group>; private shadow: THREE.Mesh;
  private shards: Shard[] = []; private stars: [number, number, number][] = [];
  private flash = new THREE.PointLight('#ff9a50', 0, 60, 1.2);
  private shake = 0; private roll = 0; private wide = 0; private pace = 1; private ratio: number; private gaps = { sum: 0, n: 0, before: 0, done: false };
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private made: { dispose(): void }[] = [];

  constructor(canvas: HTMLCanvasElement, private race: Race, camera: boolean, private phone: boolean) {
    this.gl = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.gl.toneMapping = THREE.NeutralToneMapping; this.ratio = Math.min(devicePixelRatio || 1, camera ? 1 : phone ? 1.4 : 1.5);
    const { scene } = this, cube = () => new THREE.BoxGeometry(1, 1, 1);
    const sun = new THREE.DirectionalLight('#fff3e0', 2.4); sun.position.set(-6, 10, 8);
    scene.add(sun, new THREE.HemisphereLight('#cfe6ff', '#54406a', 1.7), this.flash);
    this.boxes = new Batch(cube(), this.curved(new THREE.MeshLambertMaterial(), true), phone ? 2600 : 4200, scene, false);
    this.rocks = new Batch(new THREE.DodecahedronGeometry(1, 0), this.curved(new THREE.MeshLambertMaterial({ flatShading: true })), 160, scene, false);
    this.streaks = new Batch(cube(), new THREE.MeshBasicMaterial({ transparent: true, opacity: .7 }), 170, scene, false);
    this.smoke = new Puffs(phone ? 260 : 520, false, scene); this.fire = new Puffs(phone ? 700 : 1500, true, scene);
    this.smoke.bend.value = this.fire.bend.value = this.bend.value;
    for (let i = 0; i < (phone ? 80 : 160); i++) { const a = Math.random() * 6.3, d = 16 + Math.random() * 46; this.stars.push([Math.cos(a) * d, Math.sin(a) * d * .8 + 4, -Math.random() * 260]); }

    this.road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD.half * 2 + 1, 262, 1, 90).rotateX(-Math.PI / 2).translate(0, 0, -119), new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide, uniforms: { bend: this.bend, far: { value: 0 }, edge: { value: new THREE.Color(STRETCHES[0].edge) }, me: { value: 0 }, heat: { value: 0 } },
      vertexShader: 'uniform vec2 bend; varying vec3 w; void main() { w = position; vec3 p = position + vec3(bend * position.z * position.z, 0.); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }',
      fragmentShader: `uniform float far, me, heat; uniform vec3 edge; varying vec3 w;
        float line(float d, float half_) { float a = fwidth(d) * 1.2; return 1. - smoothstep(half_, half_ + a, abs(d)); }
        void main() { float z = w.z - far, x = abs(w.x), near = 1. - smoothstep(60., 235., -w.z);
          vec3 c = mix(vec3(.018, .035, .06), vec3(.04, .07, .11), step(.5, fract(z / 24.)));
          float cross_ = line((fract(z / 6. + .5) - .5) * 6., .035) * .28 * near;
          float dash = (line(x - 1.65, .06) + line(x - 4.95, .06)) * step(.45, fract(z / 9.));
          float rim = line(x - ${ROAD.half}.05, .16), halo = exp(-(${ROAD.half}.2 - x) * 1.5) * .5;
          float under = exp(-(pow(w.x - me, 2.) * .35 + pow(w.z - .4, 2.) * .07));
          c += edge * (cross_ + rim * 2.2 + halo) + vec3(.8, .9, 1.) * dash * .55 + mix(edge, vec3(1., .5, .2), heat) * under * (.35 + heat * .6);
          gl_FragColor = vec4(c, max(.8, rim) * (1. - smoothstep(170., 240., -w.z)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.road.frustumCulled = false; this.road.renderOrder = 1; scene.add(this.road);

    const nebula = paintSky(this.gl); this.made.push(nebula);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 20), new THREE.MeshBasicMaterial({ map: nebula.texture, side: THREE.BackSide, depthWrite: false, transparent: true, toneMapped: false }));
    this.dome.renderOrder = -10; scene.add(this.dome, this.far); this.planets();
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: .28, depthWrite: false })); this.shadow.renderOrder = 2; scene.add(this.shadow);
    this.craft = { car: car(), ship: ship() }; scene.add(this.craft.car, this.craft.ship);
    this.resize();
  }

  /** Makes a material follow the road. `edged` also gives boxes bright edges and a glow of their own. */
  private curved<M extends THREE.Material>(m: M, edged = false): M {
    m.onBeforeCompile = (s) => {
      s.uniforms.bend = this.bend;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 bend; varying vec2 vFace;').replace('#include <project_vertex>', `#include <project_vertex>
        vFace = uv; vec4 at = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          at = instanceMatrix * at;
        #endif
        at = modelMatrix * at; mvPosition.xyz += mat3(viewMatrix) * vec3(bend * at.z * at.z, 0.); gl_Position = projectionMatrix * mvPosition;`);
      if (edged) s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFace;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec2 rim = min(vFace, 1. - vFace); float lit = 1. - smoothstep(.0, .07, min(rim.x, rim.y)); totalEmissiveRadiance += diffuseColor.rgb * (.16 + lit * .75);`);
    };
    return m;
  }
  private planets() {
    const ball = (r: number, colour: string, dark: string, x: number, y: number, z: number, ring?: string) => {
      const g = new THREE.Group(); g.position.set(x, y, z);
      g.add(new THREE.Mesh(new THREE.SphereGeometry(r, 40, 28), new THREE.ShaderMaterial({
        uniforms: { a: { value: new THREE.Color(colour) }, b: { value: new THREE.Color(dark) } },
        vertexShader: 'varying vec3 n, p, v; void main() { n = normalize(position); p = n; vec4 w = modelMatrix * vec4(position, 1.); v = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `uniform vec3 a, b; varying vec3 n, p, v; void main() { float sun = smoothstep(-.25, .8, dot(n, normalize(vec3(-.7, .45, .5)))), band = .5 + .5 * sin(p.y * 19. + sin(p.x * 5. + p.y * 9.) * .9);
          vec3 c = mix(b, a, band * .55 + .45) * (.05 + sun * 1.05); c += a * pow(1. - max(0., dot(n, v)), 3.) * (.2 + sun) * .9; gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
      })));
      if (ring) { const m = new THREE.Mesh(new THREE.RingGeometry(r * 1.35, r * 2.1, 90), new THREE.MeshBasicMaterial({ color: ring, transparent: true, opacity: .42, side: THREE.DoubleSide, toneMapped: false })); m.rotation.set(1.25, .35, 0); g.add(m); }
      this.far.add(g);
    };
    ball(74, '#f2a56b', '#8f3f4a', -190, 88, -400, '#ffd9b0'); ball(26, '#7fd6e8', '#27537f', 205, 120, -430); ball(9, '#d9d3e6', '#6a6385', 70, 62, -420);
  }

  /** How much of the camera picture the sky lets through: 0 is all space. */
  set through(k: number) { this.dome.material.opacity = 1 - k; }
  resize() {
    const w = innerWidth, h = innerHeight; this.gl.setPixelRatio(this.ratio); this.gl.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  private spray(x: number, y: number, z: number, n: number, colours: string[], speed: number, vz: number, size = .3) {
    for (let k = 0; k < n; k++) { const a = Math.random() * 6.3, s = speed * Math.random(); this.fire.add({ x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s + 2, vz: vz * (.4 + Math.random() * .6), size: size * (.5 + Math.random()), grow: -size * .5, colour: colours[k % colours.length], alpha: 1, life: .3 + Math.random() * .7, drag: .6, fall: 9 }); }
  }
  /** Breaks a box into smaller boxes. */
  private shatter(t: Thing, colour: string, vx: number, vy: number, vz: number, bits: number) {
    const most = this.phone ? CFG.shardsPhone : CFG.shards; if (this.shards.length > most * .7) bits = Math.ceil(bits / 3);
    for (let k = 0; k < bits && this.shards.length < most; k++) {
      const s = .25 + Math.random() * .4;
      this.shards.push({ x: t.x + rnd(t.hx), y: Math.max(.1, t.y + rnd(t.hy)), z: t.z + rnd(t.hz), vx: vx + rnd(7), vy: vy + 1 + Math.random() * 8, vz: vz * (.6 + Math.random() * .6), s: new THREE.Vector3(Math.min(1.1, t.hx) * s * 1.7, Math.min(1.1, t.hy) * s * 1.7, Math.min(1.1, t.hz) * s * 1.7),
        q: new THREE.Quaternion().random(), ax: new THREE.Vector3().randomDirection(), w: rnd(14), colour, life: 1.6 + Math.random() });
    }
  }
  private boom(x: number, y: number, z: number, r: number) {
    const v = -this.race.speed * .7;
    for (let k = 0; k < (this.phone ? 14 : 26); k++) this.fire.add({ x: x + rnd(1), y: y + rnd(.8), z: z + rnd(1), vx: rnd(r * 1.5), vy: Math.random() * r * 1.5, vz: v + rnd(r), size: 1 + Math.random() * r * .35, grow: 3, colour: ['#ff7a24', '#ffc15a', '#ff4a1a'][k % 3], alpha: .8, life: .3 + Math.random() * .5, drag: .8 });
    for (let k = 0; k < (this.phone ? 5 : 10); k++) this.smoke.add({ x: x + rnd(1), y, z: z + rnd(1), vx: rnd(r * .6), vy: 1 + Math.random() * r * .7, vz: v * .7, size: 1.5, grow: 3, colour: '#5a5468', alpha: .5, life: .8 + Math.random() * .8, drag: .8 });
    this.spray(x, y, z, this.phone ? 18 : 40, ['#ffe08a', '#ff9a4a', '#fff'], r * 3, v); this.flash.position.set(x, y + 2, z); this.flash.intensity = 260 * r;
  }
  private bump(by: number) { if (!this.calm) this.shake = Math.min(1, Math.max(this.shake, by)); if (this.phone && !this.calm && by > .3 && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(Math.round(by * 40)); }

  private show(h: Happening) {
    const { race } = this, blocks = this.stretch().blocks;
    if (h.type === 'smash') {
      const t = h.thing, colour = t.kind === 'rock' ? ROCK[t.colour] : blocks[t.colour];
      this.shatter(t, colour, h.vx, h.vy, h.vz, t.kind === 'pylon' ? 7 : t.kind === 'rock' ? 9 : 6); this.spray(t.x, t.y, t.z, this.phone ? 3 : 7, [colour, '#ffffff'], 9, h.vz, .35); this.bump(.16 + h.power * .13);
    } else if (h.type === 'ram') { const t = h.thing; this.spray(t.x, t.y, Math.min(t.z + t.hz, 0), this.phone ? 18 : 40, ['#ffe08a', '#ff9a4a', '#fff'], 15, -race.speed); this.shatter({ ...t, hx: .8, hy: .5, hz: .5 }, PAINT[t.colour], 0, 3, -race.speed * .7, 6); this.bump(.55 + h.power * .15); if (!this.calm) this.pace = .3; }
    else if (h.type === 'explode') { this.boom(h.x, h.y, h.z, h.r); this.bump(h.r * .07); }
    else if (h.type === 'scrape') { this.spray(race.x + h.side, race.y + .3, 0, 12, ['#ffd27a', '#fff'], 7, race.speed * .5, .22); this.bump(.2); }
    else if (h.type === 'ring') { this.spray(h.thing.x, race.y + 1, -2, 34, [this.stretch().edge, '#fff'], 16, -race.speed * .5, .4); }
    else if (h.type === 'land') { this.bump(Math.min(.5, h.hard * .025)); this.spray(race.x, .1, 1, 14, ['#ffd27a'], 8, race.speed * .4, .22); }
  }
  private stretch() { return STRETCHES[Math.floor(this.race.far / 1400) % STRETCHES.length]; }
  /** Slows the race for a moment after a big hit. */
  get tempo() { return this.pace; }

  private things() {
    const { boxes, rocks, race } = this, s = this.stretch(), glow: [number, number, number, number, string][] = [];
    boxes.start(); rocks.start();
    const put = (t: Thing, x: number, y: number, z: number, sx: number, sy: number, sz: number, c: string) => {
      if (!t.loose) { boxes.add(t.x + x, t.y + y, t.z + z, sx, sy, sz, c); return; }
      Q.setFromEuler(E.set(t.turn, t.turn * .35, t.turn * .6)); boxes.pose(V.set(x, y, z).applyQuaternion(Q).add(S.set(t.x, t.y, t.z)), Q, S.set(sx, sy, sz), c);
    };
    for (const t of race.things) {
      const pop = Math.min(1, (t.z + ROAD.ahead) / 26 + .05);   // things grow into view instead of appearing
      if (t.kind === 'rock') { Q.setFromEuler(E.set(t.turn, t.turn * .7, 0)); rocks.pose(V.set(t.x, t.y, t.z), Q, S.setScalar(t.hx * 1.12 * pop), ROCK[t.colour]); }
      else if (t.kind === 'car') {
        const c = PAINT[t.colour]; put(t, 0, -.18, 0, 2, .62, 4.2, c); put(t, 0, .36, .25, 1.62, .55, 2, '#152436'); put(t, 0, .66, .3, 1.5, .08, 1.7, c); put(t, 0, -.45, 0, 2.12, .3, 3.1, '#141a26'); put(t, 0, -.05, 2.1, 1.8, .14, .06, '#ff3b30');
        if (!t.loose) glow.push([t.x - .7, t.y, t.z + 2.2, 1, '#ff3b30'], [t.x + .7, t.y, t.z + 2.2, 1, '#ff3b30']);
      } else if (t.kind === 'tanker') { put(t, 0, .15, .7, 2.4, 2.1, 7, '#e9e2d4'); put(t, 0, .15, .7, 2.46, .5, 7.05, '#ef5a3c'); put(t, 0, -.1, -3.7, 2.3, 1.8, 1.7, '#ef5a3c'); put(t, 0, -1.1, 0, 2.2, .4, 8.6, '#141a26'); if (!t.loose) glow.push([t.x, t.y - .7, t.z + 4.4, 2, '#ff3b30']); }
      else if (t.kind === 'ramp') { Q.setFromEuler(E.set(Math.atan2(t.hy * 2, t.hz * 2), 0, 0)); boxes.pose(V.set(t.x, t.hy - .1, t.z), Q, S.set(t.hx * 2, .2, t.hz * 2.05), s.edge); boxes.add(t.x, t.hy * .8, t.z - t.hz + .3, t.hx * 1.9, t.hy * 1.6, .3, '#1b3347'); }
      else if (t.kind === 'pad') { for (let k = 0; k < 3; k++) for (const d of [-1, 1]) boxes.add(t.x + d * .6, .06, t.z - 1.4 + k * 1.4, 1.35, .04, .4, s.edge, d * .6); glow.push([t.x, .3, t.z, 3, s.edge]); }
      else if (t.kind === 'ring') { for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283 + race.time * 1.5; Q.setFromEuler(E.set(0, 0, a)); boxes.pose(V.set(t.x + Math.cos(a) * 2.7, t.y + Math.sin(a) * 2.7, t.z), Q, S.set(.3, .85, .3), k % 2 ? '#ffffff' : s.edge); if (k % 4 === 0) glow.push([t.x + Math.cos(a) * 2.7, t.y + Math.sin(a) * 2.7, t.z, 2.4, s.edge]); } }
      else boxes.add(t.x, t.y * pop, t.z, t.hx * 2 * pop, t.hy * 2 * pop, t.hz * 2 * pop, s.blocks[t.colour]);
    }
    // Marker posts, so speed can be felt at the edges.
    for (let k = 0; k < 15; k++) { const z = 8 - k * 16 + race.far % 16; for (const d of [-1, 1]) { boxes.add(d * (ROAD.half + .5), .5, z, .16, 1, .16, '#dff4ff'); glow.push([d * (ROAD.half + .5), 1.1, z, 1.5, s.edge]); } }
    for (const b of this.shards) boxes.pose(V.set(b.x, b.y, b.z), b.q, S.copy(b.s).multiplyScalar(Math.min(1, b.life * 2, Math.max(.05, (5 - b.z) / 7))), b.colour);
    boxes.done(); rocks.done();
    return glow;
  }
  private move(dt: number) {
    const go = this.race.speed * dt, list = this.shards;
    for (let n = list.length - 1; n >= 0; n--) {
      const b = list[n]; b.life -= dt; b.vy -= 24 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt + go;
      if (b.y < .12 && b.y > -.8 && b.vy < 0 && Math.abs(b.x) < ROAD.half + .6) { b.y = .12; b.vy *= -.42; b.vx *= .8; b.vz *= .8; b.w *= .7; }
      b.q.premultiply(Q.setFromAxisAngle(b.ax, b.w * dt));
      if (b.life <= 0 || b.z > 5) { list[n] = list[list.length - 1]; list.pop(); }
    }
    for (const p of this.smoke.list) p.z += go; for (const p of this.fire.list) p.z += go;
    const long = .3 + this.race.speed * .06, s = this.streaks.start();
    for (const p of this.stars) { p[2] += go * .8; if (p[2] > 20) p[2] -= 280; s.add(p[0], p[1], p[2], .06, .06, long, '#dbeeff'); }
    s.done();
  }

  frame(dt: number, gap: number) {
    const { race, camera } = this; this.pace = Math.min(1, this.pace + dt * 2.6);
    race.take().forEach((h) => this.show(h));
    dt *= this.pace; this.move(dt);
    this.bend.value.set(race.bend * CFG.bend, race.hill * CFG.hill);
    const s = this.stretch(), u = this.road.material.uniforms; u.far.value = race.far % 72; u.me.value = race.x; u.edge.value.lerp(tint(s.edge), 1 - Math.exp(-dt * 2)); u.heat.value += ((race.boosting ? 1 : 0) - u.heat.value) * Math.min(1, dt * 6);

    const heat = u.heat.value as number, me = this.craft[race.craft], flying = race.craft === 'ship';
    this.craft.car.visible = !flying; this.craft.ship.visible = flying;
    this.roll += (-race.vx * (flying ? .034 : .009) - this.roll) * Math.min(1, dt * 9);
    me.position.set(race.x, race.y, 0); me.rotation.set(clamp(race.vy * (flying ? .03 : .022), -.4, .4), -race.vx * .013, this.roll);
    this.shadow.position.set(race.x, .03, 0); this.shadow.scale.set(1.5 + race.y * .1, 1, 2.5 + race.y * .1); (this.shadow.material as THREE.MeshBasicMaterial).opacity = .28 / (1 + race.y * .5);
    const glow = this.things();
    if (race.speed > 5) for (const d of [-.55, .55]) this.fire.add({ x: race.x + d, y: race.y + .5, z: 2.1, vz: 6, size: .35 + heat * .5, grow: -.7, colour: heat > .5 ? '#ff8a3a' : s.edge, alpha: .75, life: .09 + heat * .1 });
    this.smoke.step(dt); this.fire.step(dt, (write) => {
      for (const [x, y, z, size, c] of glow) write(x, y, z, size, tint(c), .55);
      for (const d of [-.55, .55]) write(race.x + d, race.y + .5, 2.15, 1.1 + heat * 1.3, tint(heat > .5 ? '#ff9a4a' : s.edge), .8);
    });

    // Upright screens sit further back, so the whole road fits.
    const tall = clamp(1.25 / camera.aspect, 1, 2), back = 8.2 * tall ** .8 + heat * 1.6; this.wide += ((this.calm ? 0 : heat * 13) - this.wide) * Math.min(1, dt * 4);
    camera.position.set(race.x * (tall > 1.3 ? .8 : .66), 3.7 * tall ** .5 + race.y * .62, back); V.set(race.x * .72, 1.7 + race.y * .55, -12); camera.up.set(-this.roll * .16, 1, 0).normalize(); camera.lookAt(V);
    if (this.shake > .01) { this.shake *= Math.exp(-dt * 6.5); const k = this.shake * .42; camera.position.x += rnd(k); camera.position.y += rnd(k); }
    if (camera.fov !== CFG.fov + this.wide) { camera.fov = CFG.fov + this.wide; camera.updateProjectionMatrix(); }
    // The sky swings the other way in a bend.
    this.dome.position.copy(camera.position); this.dome.rotation.y -= race.bend * race.speed * dt * .0011; this.far.position.x = camera.position.x - race.bend * 95; this.far.position.y = -race.hill * 25;
    this.flash.intensity *= Math.exp(-dt * 7);
    this.gl.render(this.scene, camera); this.adapt(gap);
  }
  /** Draws less finely if the picture cannot keep up, and goes back if that did not help. */
  private adapt(gap: number) {
    const g = this.gaps; if (g.done || gap <= 0 || gap > 200) return;
    g.sum += gap; if (++g.n < 80) return;
    const mean = g.sum / g.n; g.sum = g.n = 0;
    if (g.before && mean > g.before * .93) { this.ratio /= .8; g.done = true; this.resize(); return; }
    g.before = 0; if (mean < CFG.slow) return;
    if (this.ratio * .8 < .6) { g.done = true; return; }
    g.before = mean; this.ratio *= .8; this.resize();
  }
  load() { const { calls, triangles } = this.gl.info.render; return { calls, triangles, shards: this.shards.length, things: this.race.things.length, ratio: this.ratio }; }
  dispose() {
    this.scene.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; o.geometry.dispose(); for (const m of [o.material].flat()) { (m as THREE.ShaderMaterial).uniforms?.map?.value?.dispose?.(); m.dispose(); } if (o instanceof THREE.InstancedMesh) o.dispose(); });
    this.made.forEach((m) => m.dispose()); this.gl.dispose();
  }
}
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Paints the nebula and stars once into a picture. Working it out for every frame would cost far more. */
function paintSky(gl: THREE.WebGLRenderer) {
  const target = new THREE.WebGLRenderTarget(2048, 1024, { depthBuffer: false, colorSpace: THREE.SRGBColorSpace }), scene = new THREE.Scene();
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

/** A box with its front pulled in and down. */
function wedge(w: number, h: number, l: number, colour: string, nose = .7, drop = .4, glow = 0) {
  const g = new THREE.BoxGeometry(w, h, l), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getZ(i) < 0) { p.setX(i, p.getX(i) * nose); if (p.getY(i) > 0) p.setY(i, p.getY(i) * drop); }
  g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: colour, emissive: colour, emissiveIntensity: glow, flatShading: true }));
}
const set = (m: THREE.Mesh, x: number, y: number, z: number, turn = 0) => { m.position.set(x, y, z); m.rotation.z = turn; return m; };
function car() {
  const g = new THREE.Group(), red = '#ff5638';
  g.add(set(wedge(2, .5, 4.3, red, .82, .3, .12), 0, .55, 0), set(wedge(1.5, .5, 2.2, '#0e2233', .8, .05), 0, 1, .35), set(wedge(1.28, .07, 1, red, .9, 1, .12), 0, 1.27, .85), set(wedge(.34, .05, 4.1, '#fff1dc', .8, 1, .3), 0, .82, -.1),
    set(wedge(2.1, .08, .55, '#152436', 1, 1), 0, 1.3, 1.95), set(wedge(.09, .5, .3, '#152436', 1, 1), -.8, 1.05, 1.95), set(wedge(.09, .5, .3, '#152436', 1, 1), .8, 1.05, 1.95), set(wedge(1.75, .12, .08, '#ff2d2d', 1, 1, 1.4), 0, .68, 2.16));
  for (const x of [-.98, .98]) for (const z of [-1.35, 1.4]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.42, .42, .34, 16).rotateZ(Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#10151f' })), hub = new THREE.Mesh(new THREE.CylinderGeometry(.24, .24, .36, 8).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#8fe0ff' })); w.position.set(x, .42, z); hub.position.set(x, .42, z); g.add(w, hub); }
  return g;
}
function ship() {
  const g = new THREE.Group(), white = '#eef3f7';
  g.add(set(wedge(1.05, .7, 5, white, .12, .2, .06), 0, .5, -.3), set(wedge(.62, .42, 1.7, '#123049', .3, .1), 0, .92, .1), set(wedge(.12, .95, 1.3, '#ff5638', 1, .1, .2), 0, 1.15, 1.7));
  for (const d of [-1, 1]) { const wing = wedge(1.9, .12, 2.1, white, .35, 1, .06); g.add(set(wing, d * 1.15, .42, 1, d * -.16), set(wedge(.42, .42, 2.3, '#ff5638', .6, .6, .15), d * .62, .5, 1.1), set(wedge(.12, .42, 1.6, '#58cbff', .5, .3, .9), d * 2.05, .42, 1.15)); }
  return g;
}
