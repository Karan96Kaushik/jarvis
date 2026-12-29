import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';

/**
 * Soft darkening where surfaces meet: under eaves, between buildings, round the foot of trees. Worked out from the depth
 * of the picture at half size and smoothed there without crossing edges. The result is left in `texture` for the lens to lay
 * over the picture in the same step as everything else, because one more full-size pass would cost more than all of this.
 * It needs a depth texture on the composer's targets.
 */
const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
/** `lens` holds what turns stored depth into distance (x, y) and a place on screen into a direction (z, w). */
const FAR = 'uniform vec4 lens; varying vec2 vUv; float away(float d) { return lens.x / (d * 2. - 1. + lens.y); }';
const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });

export class Occlusion extends Pass {
  private lens = { value: new THREE.Vector4() };
  // Red is how open a spot is; green is how far away, for telling edges apart.
  private a = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); private b = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false });
  readonly texture = this.b.texture;
  private find = pass(`${FAR} uniform sampler2D deep; uniform float reach;
      vec3 at(vec2 uv) { float z = away(texture2D(deep, uv).r); return vec3((uv * 2. - 1.) * lens.zw * -z, z); }
      void main() {
        float raw = texture2D(deep, vUv).r; if (raw > .99999) { gl_FragColor = vec4(1., -999., 0., 1.); return; }
        vec2 px = 1. / vec2(textureSize(deep, 0)); vec3 p = at(vUv);
        // The nearer neighbour on each side gives a clean normal at edges.
        vec3 r = at(vUv + vec2(px.x, 0.)) - p, l = p - at(vUv - vec2(px.x, 0.)), u = at(vUv + vec2(0., px.y)) - p, d = p - at(vUv - vec2(0., px.y));
        vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
        float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832, size = min(reach * .5 / lens.w / -p.z, .12), sum = 0.; vec2 shape = vec2(px.x / px.y, 1.);
        for (int i = 0; i < 8; i++) {
          float f = (float(i) + .5) / 8., a = spin + float(i) * 2.399; vec3 v = at(vUv + vec2(cos(a), sin(a)) * sqrt(f) * size * shape) - p; float q = dot(v, v), k = max(0., 1. - q / (reach * reach * 1.6));
          sum += max(0., dot(v, n) - .012 + p.z * .0006) / (q + .02) * k * k;
        }
        gl_FragColor = vec4(clamp(1. - sum * reach * .45, 0., 1.), p.z, 0., 1.);
      }`, { deep: { value: null }, lens: this.lens, reach: { value: .5 } });
  private smooth_ = pass(`uniform sampler2D map; varying vec2 vUv;
      void main() { vec2 px = 1. / vec2(textureSize(map, 0)), c = texture2D(map, vUv).rg; float sum = 0., total = 0.;
        for (int y = -1; y < 3; y++) for (int x = -1; x < 3; x++) { vec2 s = texture2D(map, vUv + vec2(x, y) * px).rg; float w = 1. / (.03 + abs(s.g - c.g)); sum += s.r * w; total += w; }
        gl_FragColor = vec4(sum / total, c.g, 0., 1.); }`, { map: { value: null } });
  private quad = new FullScreenQuad();
  constructor(private camera: THREE.PerspectiveCamera) { super(); this.needsSwap = false; }
  setSize(w: number, h: number) { for (const t of [this.a, this.b]) t.setSize(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2))); }
  render(gl: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
    const { find, quad } = this, e = this.camera.projectionMatrix.elements;
    // For this projection, z = -e14 / (depth + e10): e14 and e10 are both negative, depth is under 1, so z is negative, down the camera's own axis.
    this.lens.value.set(-e[14], e[10], 1 / e[0], 1 / e[5]);
    find.uniforms.deep.value = read.depthTexture; this.smooth_.uniforms.map.value = this.a.texture;
    const draw = (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget) => { quad.material = m; gl.setRenderTarget(to); quad.render(gl); };
    draw(find, this.a); draw(this.smooth_, this.b);
  }
  dispose() { this.a.dispose(); this.b.dispose(); this.find.dispose(); this.smooth_.dispose(); this.quad.dispose(); }
}
