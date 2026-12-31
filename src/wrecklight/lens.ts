import * as THREE from 'three';

/**
 * The camera. The scene is drawn in high dynamic range, then this adds what a real lens and shutter would: glow round
 * bright light, blur along the direction things really move, and a filmic response. It keeps see-through areas
 * see-through, so it also works over the live camera picture.
 */
const FULL = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
/** 0 is the plainest. Lower levels are used when the picture cannot keep up. */
const LEVELS = [{ glow: 4, samples: 0 }, { glow: 5, samples: 5 }, { glow: 6, samples: 9 }];

export class Lens {
  private target!: THREE.WebGLRenderTarget; private chain: THREE.WebGLRenderTarget[] = [];
  private scene = new THREE.Scene(); private flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private down = this.pass(`uniform sampler2D map; uniform float first; varying vec2 vUv;
    vec3 get(vec2 o) { vec3 c = min(texture2D(map, vUv + o / vec2(textureSize(map, 0))).rgb, vec3(40.)); return c; }
    float weigh(vec3 c) { return first > .5 ? 1. / (1. + max(c.r, max(c.g, c.b))) : 1.; }   // stops single bright dots from flickering
    void main() { vec3 s = vec3(0.); float t = 0.;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 c = get(vec2(x, y) * 1.9); float w = weigh(c) * (2. - abs(float(x))) * (2. - abs(float(y))); s += c * w; t += w; }
      s /= t; if (first > .5) { float b = max(s.r, max(s.g, s.b)); s *= smoothstep(.75, 1.9, b); }
      gl_FragColor = vec4(s, 1.); }`, { map: { value: null }, first: { value: 0 } });
  private up = this.pass(`uniform sampler2D map; varying vec2 vUv; void main() { vec2 p = 1. / vec2(textureSize(map, 0)); vec3 s = vec3(0.);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += texture2D(map, vUv + vec2(x, y) * p).rgb * (2. - abs(float(x))) * (2. - abs(float(y))); gl_FragColor = vec4(s / 16. * .85, 1.); }`, { map: { value: null } }, true);
  private last = this.pass(`uniform sampler2D map, deep, glow; uniform mat4 back, onto; uniform vec3 me, shift; uniform vec2 head; uniform vec4 shock; uniform vec2 wide; uniform float go, split, bright, time, samples, frame; uniform sampler2D crowd; uniform vec4 fold; uniform vec3 stand; uniform float ink, rush, impact; uniform vec2 focus; varying vec2 vUv;
    vec3 world(vec2 uv, float d) { vec4 p = back * vec4(vec3(uv, d) * 2. - 1., 1.); return p.xyz / p.w; }
    // The player's own car keeps pace with the camera, so it stays sharp.
    float mine(vec3 p) { vec3 q = p - me; q.xz = vec2(head.x * q.x - head.y * q.z, head.y * q.x + head.x * q.z); q = abs(q - vec3(0., .65, .1)); return step(q.x, 2.4) * step(q.y, 1.05) * step(q.z, 3.1) * step(.03, p.y - me.y); }
    vec3 film(vec3 x) { x *= .72; return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
    // How much of what is drawn here lies behind a person in the camera picture. The picture is mirrored, and its first row is the top.
    float behind(vec2 uv, float d) { vec2 q = (uv - .5) * fold.xy; q = vec2(.5 - q.x, .5 - q.y); float z = fold.z * fold.w / (fold.w - d * (fold.w - fold.z)); return smoothstep(.35, .75, texture2D(crowd, q).r) * smoothstep(stand.x, stand.y, z) * stand.z; }
    float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
    // Drawn outlines. Depth is straight across a flat surface, so only a bend or a gap in it leaves a line.
    float outline(vec2 uv, float d) { vec2 p = ink * max(1., float(textureSize(deep, 0).y) / 900.) / vec2(textureSize(deep, 0)); float n = 1. - d; if (n < .00001) n = .00001;
      float a = 1. - texture2D(deep, uv + vec2(p.x, 0.)).r, b = 1. - texture2D(deep, uv - vec2(p.x, 0.)).r, e = 1. - texture2D(deep, uv + vec2(0., p.y)).r, f = 1. - texture2D(deep, uv - vec2(0., p.y)).r;
      float bend = max(abs(a + b - 2. * n), abs(e + f - 2. * n)) / max(n, max(max(a, b), max(e, f))), z = fold.z * fold.w / (fold.w - d * (fold.w - fold.z)); return smoothstep(.035, .12, bend) * smoothstep(190., 60., z); }
    float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
    // Lines racing in from the edges, redrawn twelve times a second like drawn frames.
    float streaks(vec2 uv) { vec2 q = (uv - focus) * wide; float a = atan(q.y, q.x) * 38., i = floor(a), beat = floor(time * 12.), h = hash1(i + beat * 17.), w = abs(fract(a) - .5); return step(.62, h) * smoothstep(.5 * hash1(i + 3.), 0., w) * smoothstep(.34 + h * .3, 1.05, length(q)); }
    void main() { vec2 uv = vUv, from = (uv - shock.xy) * wide; float r = length(from), ring = exp(-pow((r - shock.z) * 9., 2.)) * shock.w; uv -= from / max(r, .001) / wide * ring * .05;
      vec4 c; float d = texture2D(deep, uv).r;
      if (samples < .5) c = texture2D(map, uv);
      else {
        vec3 p = world(uv, d); vec2 move = vec2(0.); float still = mine(p);
        if (d < .99999 && still < .5) { vec4 was = onto * vec4(p - vec3(0., 0., go) + shift, 1.); move = (uv - (was.xy / was.w * .5 + .5)); float l = length(move); move *= min(1., .055 / max(l, .0001)); }
        vec2 fringe = (uv - .5) * split * dot(uv - .5, uv - .5) * .11;
        if (dot(move, move) + dot(fringe, fringe) < 4e-7) c = texture2D(map, uv);
        else { float j = grain(gl_FragCoord.xy + frame * 5.588) - .5; vec4 s = vec4(0.); vec3 t = vec3(0.); float ta = 0.;
          for (float i = 0.; i < samples; i++) { float k = (i + .5 + j * .9) / samples - .5; vec2 q = clamp(uv + move * k + fringe * k * 2., .001, .999); float keep = still > .5 ? 1. : 1. - mine(world(q, texture2D(deep, q).r));
            vec4 v = texture2D(map, q); v.rgb = min(v.rgb, vec3(30.)); vec3 w = mix(vec3(1.), max(vec3(0.), vec3(1. - k * 2., 1.2 - abs(k) * 2.4, 1. + k * 2.)), min(1., split)) * (keep + .0001); s.rgb += v.rgb * w; t += w; s.a += v.a * (keep + .0001); ta += keep + .0001; }
          c = vec4(s.rgb / t, s.a / ta); }
      }
      c.rgb = (c.rgb + texture2D(glow, uv).rgb * .3) * bright;
      float a = clamp(max(c.a, max(c.r, max(c.g, c.b))), 0., 1.); vec3 g = film(c.rgb / max(a, .0001));
      g = mix(vec3(dot(g, vec3(.2126, .7152, .0722))), g, 1.1); g = mix(g, g * g * (3. - 2. * g), .18); g += vec3(.0, .006, .014) * (1. - g);
      g = mix(g * 12.92, 1.055 * pow(max(g, vec3(.0001)), vec3(1. / 2.4)) - .055, step(.0031308, g));
      if (ink > 0.) g = mix(g, g * vec3(.1, .075, .09), outline(uv, d) * .88 * (1. - .92 * smoothstep(.6, .76, min(g.r, min(g.g, g.b)))));   // pale steam has no depth, so it hides lines by its colour
      if (rush > .004) { float l = streaks(vUv) * min(1., rush); g = mix(g, vec3(1., .985, .95), l * .8); a = max(a, l * .8); }
      if (impact > .5) { float l = dot(g, vec3(.3, .59, .11)), k = smoothstep(.36, .4, l + streaks(vUv) * .5); g = mix(vec3(.07, .05, .06), vec3(.97, .94, .88), k); }
      g += (grain(gl_FragCoord.xy + fract(time) * 91.) - .5) * .02;
      if (stand.z > 0.) a *= 1. - behind(uv, d);
      vec2 v = vUv - .5; float dark = 1. - dot(v, v) * .55; gl_FragColor = vec4(g * a * dark, 1. - (1. - a) * dark); }`,
    { map: { value: null }, deep: { value: null }, glow: { value: null }, back: { value: new THREE.Matrix4() }, onto: { value: new THREE.Matrix4() }, me: { value: new THREE.Vector3() }, shift: { value: new THREE.Vector3() }, head: { value: new THREE.Vector2(1, 0) }, shock: { value: new THREE.Vector4(.5, .5, 0, 0) }, wide: { value: new THREE.Vector2(1, 1) }, go: { value: 0 }, split: { value: 0 }, bright: { value: 1 }, time: { value: 0 }, samples: { value: 9 }, frame: { value: 0 },
      crowd: { value: null }, fold: { value: new THREE.Vector4(1, 1, .1, 100) }, stand: { value: new THREE.Vector3(0, 1, 0) },
      ink: { value: 0 }, rush: { value: 0 }, impact: { value: 0 }, focus: { value: new THREE.Vector2(.5, .5) } });
  level = 2;
  /** `crowd` is a mask of people, `fold` how much of it is in view and the near and far limits, `stand` the depths they stand between and how much they hide. */
  /** `ink` is the outline width in pixels, `rush` the strength of the speed lines round `focus`, and `impact` turns the picture into two flat tones. */
  /** Values the scene sets: speed of the road along z, or how far the player moved in any direction (`shift`) and the cosine and sine of their heading (`head`), colour fringing, exposure, the player's place, and a shockwave (x, y, size, strength). */
  readonly set = this.last.uniforms;

  constructor(private gl: THREE.WebGLRenderer, private aa: number) { this.quad.frustumCulled = false; this.scene.add(this.quad); }
  private pass(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, add = false) {
    return new THREE.ShaderMaterial({ vertexShader: FULL, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: add ? THREE.CustomBlending : THREE.NoBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  }
  resize(w: number, h: number) {
    this.clear();
    const deep = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.aa, depthTexture: deep });
    for (let i = 0; i < LEVELS[this.level].glow && Math.min(w, h) >> (i + 1) > 4; i++) this.chain.push(new THREE.WebGLRenderTarget(w >> (i + 1), h >> (i + 1), { type: THREE.HalfFloatType, depthBuffer: false }));
    this.set.wide.value.set(w / h, 1);
  }
  private draw(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.gl.setRenderTarget(to); this.gl.render(this.scene, this.flat); }
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const { gl, target, chain, down, up, last } = this, clear = gl.autoClear;
    gl.setRenderTarget(target); gl.setClearColor(0, 0); gl.autoClear = true; gl.render(scene, camera); gl.autoClear = false;
    chain.forEach((t, i) => { down.uniforms.map.value = i ? chain[i - 1].texture : target.texture; down.uniforms.first.value = i ? 0 : 1; this.draw(down, t); });
    for (let i = chain.length - 1; i > 0; i--) { up.uniforms.map.value = chain[i].texture; this.draw(up, chain[i - 1]); }
    const u = last.uniforms; u.map.value = target.texture; u.deep.value = target.depthTexture; u.glow.value = chain[0].texture; u.samples.value = LEVELS[this.level].samples; u.frame.value = (u.frame.value + 1) % 64;
    u.back.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); u.onto.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.draw(last, null); gl.autoClear = clear;
  }
  private clear() { this.target?.depthTexture?.dispose(); this.target?.dispose(); this.chain.forEach((t) => t.dispose()); this.chain = []; }
  dispose() { this.clear(); this.quad.geometry.dispose(); [this.down, this.up, this.last].forEach((m) => m.dispose()); }
}
