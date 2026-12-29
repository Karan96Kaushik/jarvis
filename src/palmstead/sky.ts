import * as THREE from 'three';
import { chance, GROUND, N, sides, xz } from './city';
import type { Puffs } from './effects';
import { SKIN } from './materials';
import { Batch, px, tint } from './shapes';

const V = new THREE.Vector3();
type Mood = { name: string; top: string; mid: string; low: string; sun: string; bright: number; from: [number, number, number]; sky: string; ground: string; fill: number; cloud: string; night: number };
export const MOODS: Mood[] = [
  { name: 'Golden hour', top: '#7189a3', mid: '#cdb596', low: '#ecbb82', sun: '#ffbd7c', bright: 7.2, from: [-25, 12.5, 13], sky: '#c2c3c8', ground: '#8a745e', fill: .62, cloud: '#f0d6b8', night: .3 },
  { name: 'Night', top: '#0d1119', mid: '#1c222d', low: '#31343b', sun: '#9db4d8', bright: 1.15, from: [-16, 24, 12], sky: '#8493ad', ground: '#3a3a40', fill: .85, cloud: '#4d5a70', night: 1 },
  { name: 'Morning', top: '#8199b3', mid: '#c5c8c6', low: '#dfd6c6', sun: '#ffe2bf', bright: 4.2, from: [24, 17, 13], sky: '#c5d3e2', ground: '#8a8072', fill: 1, cloud: '#ece6dc', night: .08 },
  { name: 'Midday', top: '#5f87ad', mid: '#a9c0cd', low: '#d3dad8', sun: '#fff1dc', bright: 4.8, from: [-14, 27, 16], sky: '#c3d7ea', ground: '#8c8474', fill: 1, cloud: '#f1f0ec', night: 0 },
];

/** One whole day, for when time is left to run: when each look is reached, as a share of the day. The sun and the moon change places while neither gives any light. */
const like = (n: number, change: Partial<Mood>): Mood => ({ ...MOODS[n], ...change });
const DAWN = like(2, { top: '#5f7390', mid: '#c4a596', low: '#e6b390', sun: '#ffb184', bright: 2.2, from: [27, 6, 12], fill: .62, cloud: '#e5c4b2', night: .4 });
const DUSK = like(0, { top: '#3f4f6e', mid: '#8b7c88', low: '#cf906f', sun: '#ff8d55', bright: 1.6, from: [-27, 5.5, 12], fill: .55, cloud: '#b08f92', night: .72 });
const DAY: [number, Mood][] = [
  [0, DAWN], [.14, MOODS[2]], [.36, MOODS[3]], [.56, MOODS[0]], [.67, DUSK], [.71, { ...DUSK, bright: 0, night: .9 }], [.72, like(1, { bright: 0 })], [.77, MOODS[1]], [.92, MOODS[1]], [.96, like(1, { bright: 0, night: .8 })], [.97, { ...DAWN, bright: 0, night: .7 }], [1, DAWN],
];
const DAY_LENGTH = 240;   // seconds
const START = [.56, .84, .14, .36];   // where each look falls in the day
const A = new THREE.Color(), B = new THREE.Color(), mix = (a: string, b: string, k: number) => `#${A.set(a).lerp(B.set(b), k).getHexString()}`;
function moment(t: number): Mood {
  const n = Math.max(1, DAY.findIndex(([at]) => at >= t)), [t0, a] = DAY[n - 1], [t1, b] = DAY[n], k = (t - t0) / (t1 - t0), num = (x: number, y: number) => x + (y - x) * k;
  return {
    name: '', top: mix(a.top, b.top, k), mid: mix(a.mid, b.mid, k), low: mix(a.low, b.low, k), sun: mix(a.sun, b.sun, k), sky: mix(a.sky, b.sky, k), ground: mix(a.ground, b.ground, k), cloud: mix(a.cloud, b.cloud, k),
    bright: num(a.bright, b.bright), fill: num(a.fill, b.fill), night: num(a.night, b.night), from: [num(a.from[0], b.from[0]), num(a.from[1], b.from[1]), num(a.from[2], b.from[2])],
  };
}

/** What the camera sees of the room: average colour, brightness 0 to 1, and which side the light comes from, -1 to 1. */
export type Room = { r: number; g: number; b: number; level: number; side: number };
function roomMood({ r, g, b, level, side }: Room): Mood {
  const most = Math.max(r, g, b, 1), c = new THREE.Color().setRGB(r / most, g / most, b / most, THREE.SRGBColorSpace), white = new THREE.Color('#fff'), hex = (k: number, dim: number) => `#${c.clone().lerp(white, k).multiplyScalar(dim).getHexString()}`, dim = .18 + level * .8;
  return { name: '', top: hex(.35, dim), mid: hex(.25, dim), low: hex(.1, dim * .8), sun: hex(.45, 1), bright: .7 + level * 6, from: [side * 24, 20, 15], sky: hex(.4, 1), ground: hex(0, .55), fill: .35 + level * .9, cloud: hex(.5, 1), night: Math.max(0, 1 - level * 3.2) };
}

/** Sky, sun, clouds, water and the island itself: everything that is there before anything is built. */
export class Scenery {
  readonly sun = new THREE.DirectionalLight('#fff', 3);
  mood = 0;
  /** Time of day, 0 to 1, while it is running; null while the sky stays put. */
  private hour: number | null = null; private room: Room | null = null; private wanted: Mood = MOODS[0];
  /** Goes up when the sun has moved enough to bake its reflected light again. */
  sunVersion = 0; private baked = new THREE.Vector3();
  private hemi = new THREE.HemisphereLight('#fff', '#888', 1.5);
  private dome: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private now = { top: new THREE.Color(), mid: new THREE.Color(), low: new THREE.Color(), cloud: new THREE.Color(), from: new THREE.Vector3() };
  private bright = { value: new THREE.Color() };
  private clouds: { x: number; y: number; z: number; size: number; speed: number; puffs: [number, number, number, number, number][] }[] = [];
  private grass: Batch; private land: number[] = []; private heat = new Float32Array(N * N); private warm = false; private cooled = 0;
  private drift: { mesh: THREE.Object3D; x: number; y: number; z: number; r: number; a: number; speed: number }[] = [];
  private falls: [number, number, number, number][] = [];
  private changing = 1; private light3: THREE.PMREMGenerator; private env: THREE.WebGLRenderTarget | null = null; private relit = 0; private sinceLit = 0; private seeing = true;

  constructor(private scene: THREE.Scene, gl: THREE.WebGLRenderer, skin: THREE.Material, cube: () => THREE.BufferGeometry, readonly night: { value: number }, private time: { value: number }, fine: boolean, clouds: number) {
    this.light3 = new THREE.PMREMGenerator(gl); scene.environmentIntensity = .42;
    const { sun, now } = this;
    sun.castShadow = true; sun.shadow.mapSize.setScalar(fine ? 4096 : 1536); sun.shadow.normalBias = .025; sun.shadow.bias = -.0004; sun.shadow.radius = 2;
    Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 80 });
    scene.add(sun, sun.target, this.hemi);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(120, 32, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: { top: { value: now.top }, mid: { value: now.mid }, low: { value: now.low }, from: { value: now.from }, night: this.night, time: this.time },
      vertexShader: 'varying vec3 d; void main() { d = normalize(position); gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); }',
      // The island is seen from above, so the colours sit lower than a real horizon would.
      fragmentShader: `uniform vec3 top, mid, low, from; uniform float night, time; varying vec3 d;
        float dice(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        void main() { vec3 n = normalize(d); float h = clamp((n.y + .8) / 1.05, 0., 1.);
          vec3 c = mix(low, mid, smoothstep(0., .42, h)); c = mix(c, top, smoothstep(.3, .78, h));
          float glow = max(0., dot(normalize(n.xz), normalize(from.xz))); c += low * pow(glow, 5.) * .22 * (1. - night * .7) * (1. - h * .6);
          vec3 cell = floor(n * 170.); float s = dice(cell); vec3 f = fract(n * 170.) - .5;
          c += step(.982, s) * smoothstep(.32, .0, length(f)) * smoothstep(.45, 1., night) * smoothstep(.2, .5, h) * (.35 + .15 * sin(time * 2. + s * 900.));
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.dome.renderOrder = -10; this.dome.frustumCulled = false; scene.add(this.dome);

    // The island: grass on soil on rock, hanging deeper towards the middle.
    const land = GROUND.filter((g) => g !== 'none').length;
    this.grass = new Batch(cube(), skin, land, scene, false);
    const rock = new Batch(cube(), skin, land * 7 + 60, scene, false).start();
    const water: number[] = [], edges: number[] = [], edgeUv: number[] = [];
    GROUND.forEach((g, i) => {
      if (g === 'none') return;
      const [cx, cz] = xz(i), x = px(cx), z = px(cz), r = Math.hypot(x, z) / 12.6, deep = 1.2 + Math.max(0, 1 - r) ** .75 * 6.5 * (.75 + chance(i, 3) * .5) + chance(i, 4) * .9;
      const top = g === 'land' ? -.28 : -.4;
      if (g === 'land') this.land.push(i); else water.push(x, z);
      rock.add(x, top - .3, z, 1, .6, 1, ['#7b6350', '#725b4a', '#826a55'][Math.floor(chance(i, 5) * 3)], 0, SKIN.soil);
      rock.add(x, top - .6 - deep * .22, z, 1, deep * .44, 1, ['#8d8478', '#857b70', '#958b7d'][Math.floor(chance(i, 6) * 3)], 0, SKIN.soil);
      rock.add(x, top - .6 - deep * .72, z, .98, deep * .56, .98, ['#6c675f', '#64605a', '#757068'][Math.floor(chance(i, 7) * 3)], 0, SKIN.soil);
      if (g === 'land') for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (sides(i).some((s) => { const [a, b] = xz(s); return a - cx === dx && b - cz === dz && GROUND[s] === 'water'; }))
        rock.add(x + dx * .485, -.18, z + dz * .485, dx ? .07 : 1, .42, dz ? .07 : 1, '#c2b69f', 0, SKIN.ashlar);   // the river's stone embankment
      if (g !== 'water') return;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = sides(i).find((s) => { const [a, b] = xz(s); return a - cx === dx && b - cz === dz; });
        if (n !== undefined && GROUND[n] !== 'none') continue;
        // A waterfall over the edge.
        const ex = x + dx * .54, ez = z + dz * .54, tx = dz * .5, tz = dx * .5, y0 = -.14, y1 = -9;
        this.falls.push([ex, ez, dx, dz]);
        edges.push(ex - tx, y0, ez - tz, ex + tx, y0, ez + tz, ex + tx + dx * .7, y1, ez + tz + dz * .7, ex - tx, y0, ez - tz, ex + tx + dx * .7, y1, ez + tz + dz * .7, ex - tx + dx * .7, y1, ez - tz + dz * .7);
        edgeUv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
      }
    });
    rock.done(); this.grow();

    const wet = (falling: boolean) => new THREE.ShaderMaterial({
      transparent: falling, depthWrite: !falling, side: THREE.DoubleSide, uniforms: { time: this.time, light: this.bright, sky: { value: now.mid }, high: { value: now.top }, from: { value: now.from }, sun: { value: sun.color } },
      vertexShader: 'varying vec3 w; varying vec2 vUv; void main() { w = position; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float time; uniform vec3 light, sky, high, from, sun; varying vec3 w; varying vec2 vUv;
        float dice(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(dice(i), dice(i + vec2(1., 0.)), f.x), mix(dice(i + vec2(0., 1.)), dice(i + vec2(1., 1.)), f.x), f.y); }
        void main() { ${falling
          ? `float s = noise(vec2((w.x + w.z) * 7., w.y * 1.1 + time * 5.)) * .6 + noise(vec2((w.x - w.z) * 15., w.y * 2.6 + time * 8.)) * .4;
             vec3 c = mix(vec3(.2, .3, .33), vec3(.72, .78, .78), smoothstep(.35, .75, s)); float a = (1. - vUv.y) * (.3 + s * .5);`
          : `float a = 1.; vec2 p = w.xz; vec3 eye = normalize(cameraPosition - w);
             // Ripples only where they are big enough to see, or they would shimmer.
             float near = 1. - smoothstep(.02, .12, length(fwidth(p))); vec2 q1 = p * 7. + vec2(time * .3, time * .9), q2 = p * 15. - vec2(time * .5, -time * 1.1); float e = .35;
             vec2 slope = vec2(noise(q1 + vec2(e, 0.)) - noise(q1 - vec2(e, 0.)), noise(q1 + vec2(0., e)) - noise(q1 - vec2(0., e))) * .16 + vec2(noise(q2 + vec2(e, 0.)) - noise(q2 - vec2(e, 0.)), noise(q2 + vec2(0., e)) - noise(q2 - vec2(0., e))) * .1 * near;
             vec3 n = normalize(vec3(-slope.x, 1., -slope.y)), r = reflect(-eye, n); float shine = .04 + .96 * pow(1. - max(0., dot(eye, n)), 4.);
             vec3 c = mix(vec3(.03, .062, .06), vec3(.045, .085, .078), noise(p * 1.3)) + (mix(sky, high, smoothstep(.1, .8, r.y)) * .8 * shine) / max(light, vec3(.15)) * .9 + sun * pow(max(0., dot(r, normalize(from))), 90.) * .8;`}
          gl_FragColor = vec4(c * light, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const flat: number[] = [], shape = (at: number[], uv: number[]) => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    for (let i = 0; i < water.length; i += 2) { const [x, z] = [water[i], water[i + 1]], y = -.14, h = .54; flat.push(x - h, y, z - h, x - h, y, z + h, x + h, y, z + h, x - h, y, z - h, x + h, y, z + h, x + h, y, z - h); }
    scene.add(new THREE.Mesh(shape(flat, flat.slice(0, flat.length / 3 * 2)), wet(false)));
    const cascade = new THREE.Mesh(shape(edges, edgeUv), wet(true)); cascade.renderOrder = 2; scene.add(cascade);

    for (let i = 0; i < clouds; i++) {
      const a = chance(i, 1) * 6.3, far = 17 + chance(i, 2) * 40, size = 2 + chance(i, 3) * 3.4 + far * .06;
      this.clouds.push({ x: Math.cos(a) * far, y: -7 - chance(i, 4) * 9 - far * .1, z: Math.sin(a) * far, size, speed: .15 + chance(i, 5) * .3,
        puffs: Array.from({ length: 6 }, (_, k) => [(chance(i, 10 + k) - .5) * size * 2.2, (chance(i, 20 + k) - .4) * size * .4, (chance(i, 30 + k) - .5) * size, size * (.8 + chance(i, 40 + k) * .8), chance(i, 50 + k) * 6]) });
    }
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group(), colour = ['#a35a45', '#c9ac72', '#5b7470'][i];
      const part = (s: THREE.BufferGeometry, c: string, y: number) => { const m = new THREE.Mesh(s, new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: .05 })); m.position.y = y; g.add(m); };
      part(new THREE.SphereGeometry(.62, 20, 14).scale(1, 1.12, 1), colour, 0); part(new THREE.CylinderGeometry(.625, .55, .2, 20), '#fff4df', -.12); part(new THREE.CylinderGeometry(.36, .13, .42, 14), colour, -.66); part(new THREE.BoxGeometry(.2, .16, .2), '#7a4d39', -1.1);
      g.scale.setScalar(.5); scene.add(g); this.drift.push({ mesh: g, x: 0, y: 1.5 + i * 1.7, z: 0, r: 18.5 + i * 1.8, a: i * 2.2 + 2.4, speed: .022 + i * .006 });
    }
    this.set(1);
  }

  /** Over the live camera there is no sky, so whatever is behind the canvas shows through. */
  get visible() { return this.seeing; }
  set visible(on: boolean) { this.seeing = on; this.dome.visible = on; if (!on) this.scene.fog = null; }
  /** A little haze between the near and far sides of the island, and more beyond it. */
  haze(distance: number) {
    if (!this.seeing) return;
    const fog = (this.scene.fog ??= new THREE.Fog('#fff')) as THREE.Fog; fog.color.copy(this.now.mid).lerp(this.now.low, .5); fog.near = distance - 4; fog.far = distance + 105;
  }
  /** Lets the sky light the city and show in its windows. */
  private reflect() {
    const old = this.env, only = new THREE.Scene(), home = this.dome.parent, seen = this.dome.visible;
    this.dome.visible = true; only.add(this.dome); this.env = this.light3.fromScene(only, .02, .1, 300); this.dome.visible = seen; home?.add(this.dome);
    this.scene.environment = this.env.texture; old?.dispose();
  }
  dispose() { this.env?.dispose(); this.light3.dispose(); }
  next() { this.hour = null; this.mood = (this.mood + 1) % MOODS.length; this.wanted = MOODS[this.mood]; this.changing = 0; this.relit = 0; return MOODS[this.mood].name; }
  /** Lets the day run, or stops it where it is. */
  set running(on: boolean) { this.hour = on ? this.hour ?? START[this.mood] : null; }
  /** Lights the city like the room behind it. Null goes back to the chosen sky. */
  match(room: Room | null) {
    if (!room && !this.room) return;
    const was = this.room; this.room = room; this.wanted = room ? roomMood(room) : MOODS[this.mood];
    if (!room || !was || Math.abs(was.level - room.level) > .04 || Math.abs(was.side - room.side) > .12 || Math.abs(was.r - room.r) + Math.abs(was.b - room.b) > 14) { this.changing = 0; this.relit = 0; } else this.room = was;
  }
  private set(k: number) {
    const m = this.wanted, { now, sun, hemi } = this;
    now.top.lerp(A.set(m.top), k); now.mid.lerp(A.set(m.mid), k); now.low.lerp(A.set(m.low), k); now.cloud.lerp(A.set(m.cloud), k); now.from.lerp(V.set(...m.from), k);
    sun.color.lerp(A.set(m.sun), k); hemi.color.lerp(A.set(m.sky), k); hemi.groundColor.lerp(A.set(m.ground), k);
    sun.intensity += (m.bright - sun.intensity) * k; hemi.intensity += (m.fill - hemi.intensity) * k; this.night.value += (m.night - this.night.value) * k;
    sun.position.copy(now.from); if (V.copy(now.from).normalize().distanceTo(this.baked) > .06) { this.baked.copy(V); this.sunVersion++; }
    this.bright.value.copy(sun.color).multiplyScalar(sun.intensity * .22).add(new THREE.Color().copy(hemi.color).multiplyScalar(hemi.intensity * .32));
  }
  /** Sunlight reaching level ground, as light that a matt surface sends on. */
  sunUp(out: THREE.Color) { return out.copy(this.sun.color).multiplyScalar(this.sun.intensity * V.copy(this.now.from).normalize().y * .16); }
  /** Light falling on smoke and dust. */
  get light() { return this.bright.value; }

  /** Marks the ground as burnt. It grows back. */
  scorch(x: number, z: number, r: number, much: number) {
    for (const i of this.land) { const [cx, cz] = xz(i), d = Math.hypot(px(cx) - x, px(cz) - z); if (d < r) this.heat[i] = Math.min(1, Math.max(this.heat[i], much * (1.15 - d / r))); }
    this.warm = true; this.cooled = 1;
  }
  private grow() {
    const g = this.grass.start(), burnt = new THREE.Color('#4a433c'), c = new THREE.Color();
    this.warm = false;
    this.land.forEach((i, n) => {
      const [cx, cz] = xz(i), green = ['#838b57', '#7c8652', '#8a905d'][Math.floor(chance(i, 1) * 3)];
      g.add(px(cx), -.14, px(cz), 1, .28, 1, green, 0, SKIN.grass);
      if (this.heat[i] > .01) { this.warm = true; g.mesh.setColorAt(n, c.copy(tint(green)).lerp(burnt, Math.min(1, this.heat[i] * 1.3))); }
    });
    g.done();
  }

  step(dt: number) {
    this.time.value += dt;
    let relight = false;
    if (this.hour !== null) { this.hour = (this.hour + dt / DAY_LENGTH) % 1; this.wanted = moment(this.hour); this.set(1 - Math.exp(-dt * 3)); if ((this.sinceLit += dt) > 6) { this.sinceLit = 0; this.reflect(); } }
    if (!this.env || (this.changing < 2.5 && this.changing - this.relit > .45)) { this.relit = this.changing; this.reflect(); }
    if (this.changing < 2.5) { this.changing += dt; this.set(1 - Math.exp(-dt * 3)); relight = true; }
    if (this.warm && (this.cooled += dt) > .15) { for (const i of this.land) this.heat[i] = Math.max(0, this.heat[i] - this.cooled * .07); this.cooled = 0; this.grow(); }
    for (const d of this.drift) { d.a += d.speed * dt; d.mesh.position.set(Math.cos(d.a) * d.r, d.y + Math.sin(this.time.value * .5 + d.r) * .3, Math.sin(d.a) * d.r); }
    return relight;
  }
  drawClouds: Parameters<Puffs['step']>[1] = (write) => {
    const t = this.time.value;
    for (const c of this.clouds) {
      const x = ((c.x + t * c.speed + 58) % 116 + 116) % 116 - 58, edge = Math.min(1, (58 - Math.abs(x)) / 10);
      for (const [dx, dy, dz, s, a] of c.puffs) write(x + dx, c.y + dy, c.z + dz, s, this.now.cloud, .5 * edge, a + t * .01);
    }
    // Mist where the waterfalls fade out.
    this.falls.forEach(([x, z, dx, dz], i) => { for (let k = 0; k < 4; k++) { const p = (t * .35 + k / 4 + chance(i, k)) % 1; write(x + dx * (.6 + p), -6.5 - p * 3.5, z + dz * (.6 + p), 1 + p * 2, this.now.cloud, Math.sin(p * Math.PI) * .4, p * 2 + k); } });
  };
}
