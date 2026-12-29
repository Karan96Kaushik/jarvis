import * as THREE from 'three';
import { tint } from './shapes';

export type Puff = {
  x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; grow: number; colour: string;
  alpha: number; life: number; drag: number; fall: number; age: number; turn: number;
};
type Write = (x: number, y: number, z: number, size: number, colour: THREE.Color, alpha: number, turn?: number) => void;

/** A soft cloud of noise, used for smoke, dust and clouds. */
function smoke() {
  const n = 128, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 46; i++) {
    const a = Math.random() * 6.3, d = Math.sqrt(Math.random()) * n * .27, r = n * (.09 + Math.random() * .13), x = n / 2 + Math.cos(a) * d, y = n / 2 + Math.sin(a) * d;
    const f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, '#ffffff4d'); f.addColorStop(1, '#fff0');
    g.fillStyle = f; g.fillRect(0, 0, n, n);
  }
  return new THREE.CanvasTexture(c);
}

/** Soft squares that always face the viewer, all in one draw call. `glow` adds light instead of covering what is behind. */
export class Puffs {
  list: Puff[] = [];
  readonly light = { value: new THREE.Color('#fff') };
  /** Bends everything with distance, for a road that curves. None by default. */
  readonly bend = { value: new THREE.Vector2() };
  /** -1 while drawing an upside-down copy for a reflection. */
  flip = { value: 1 };
  private mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private at: THREE.InstancedBufferAttribute; private col: THREE.InstancedBufferAttribute; private turn: THREE.InstancedBufferAttribute;
  private n = 0;
  constructor(private most: number, private glow: boolean, parent: THREE.Object3D) {
    const g = new THREE.InstancedBufferGeometry(), square = new THREE.PlaneGeometry(1, 1);
    g.index = square.index; g.setAttribute('position', square.attributes.position); g.setAttribute('uv', square.attributes.uv);
    g.setAttribute('at', this.at = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4));
    g.setAttribute('col', this.col = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4));
    g.setAttribute('turn', this.turn = new THREE.InstancedBufferAttribute(new Float32Array(most), 1));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { map: { value: glow ? null : smoke() }, light: this.light, bend: this.bend, flip: this.flip },
      vertexShader: `uniform vec2 bend; uniform float flip; attribute vec4 at, col; attribute float turn; varying vec2 vUv; varying vec4 vCol; varying float vHigh;
        void main() { vUv = uv; vCol = col; vHigh = position.y; float c = cos(turn), s = sin(turn);
          vec4 p = viewMatrix * vec4(at.xyz * vec3(1., flip, 1.) + vec3(bend * at.z * at.z, 0.), 1.); p.xy += mat2(c, s, -s, c) * position.xy * at.w; vHigh = (mat2(c, s, -s, c) * position.xy).y; gl_Position = projectionMatrix * p; }`,
      fragmentShader: glow
        ? `varying vec2 vUv; varying vec4 vCol; void main() { float d = max(0., 1. - length(vUv - .5) * 2.); gl_FragColor = vec4(vCol.rgb * (1. + d * d * 2.), d * d * vCol.a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          }`
        : `uniform sampler2D map; uniform vec3 light; varying vec2 vUv; varying vec4 vCol; varying float vHigh; void main() { float a = texture2D(map, vUv).a * vCol.a; if (a < .004) discard;
          gl_FragColor = vec4(vCol.rgb * light * (.88 + vHigh * .5), a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          }`,
    });
    // Adds light without making the canvas itself more solid, so it also works over the camera picture.
    if (glow) Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = glow ? 4 : 3; parent.add(this.mesh);
  }
  add(p: Partial<Puff> & { x: number; y: number; z: number; colour: string }) {
    if (this.list.length < this.most * .9) this.list.push({ vx: 0, vy: 0, vz: 0, size: .5, grow: 1, alpha: .6, life: 1, drag: 1.5, fall: 0, age: 0, turn: Math.random() * 6.3, ...p });
  }
  /** Moves everything on and refills the buffers. `also` can add things that are placed afresh every frame. */
  step(dt: number, also?: (write: Write) => void) {
    this.n = 0;
    const { list } = this;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.age += dt;
      if (p.age >= p.life) { list[i] = list[list.length - 1]; list.pop(); continue; }
      const k = Math.exp(-p.drag * dt); p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.fall * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt;
      const t = p.age / p.life;
      this.write(p.x, p.y, p.z, p.size, tint(p.colour), p.alpha * Math.min(1, t * 10) * (1 - t) ** (this.glow ? .7 : 1.3), p.turn + p.age * .3);
    }
    also?.(this.write);
    for (const [a, size] of [[this.at, 4], [this.col, 4], [this.turn, 1]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * size); a.needsUpdate = true; }
    this.mesh.geometry.instanceCount = this.n; this.mesh.visible = this.n > 0;
  }
  private write: Write = (x, y, z, size, c, alpha, turn = 0) => {
    if (this.n >= this.most) return;
    const i = this.n++;
    this.at.setXYZW(i, x, y, z, size); this.col.setXYZW(i, c.r, c.g, c.b, alpha); this.turn.setX(i, turn);
  };
}

/** Rings that race outwards along the ground. */
export class Rings {
  private pool: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; age: number; life: number; to: number }[] = [];
  constructor(parent: THREE.Object3D) {
    const shape = new THREE.RingGeometry(.93, 1, 72).rotateX(-Math.PI / 2);
    for (let i = 0; i < 10; i++) {
      const mesh = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      mesh.visible = false; mesh.renderOrder = 4; parent.add(mesh); this.pool.push({ mesh, age: 1, life: 1, to: 1 });
    }
  }
  add(x: number, z: number, to: number, life: number, colour: string, y = .12) {
    const r = this.pool.reduce((a, b) => (a.age / a.life > b.age / b.life ? a : b));
    r.age = 0; r.life = life; r.to = to; r.mesh.position.set(x, y, z); r.mesh.material.color.set(colour);
  }
  step(dt: number) {
    for (const r of this.pool) {
      r.age += dt; const t = r.age / r.life;
      r.mesh.visible = t < 1; if (t >= 1) continue;
      r.mesh.scale.setScalar(Math.max(.01, r.to * (1 - (1 - t) ** 3))); r.mesh.material.opacity = (1 - t) ** 1.8 * .7;
    }
  }
}
