import * as THREE from 'three';

/** Shared by everything drawn: how the road bends, whether this is the upside-down copy for the reflection, and the light passing overhead. */
export type Shared = { bend: { value: THREE.Vector2 }; flip: { value: number }; far: { value: number }; lamps: { value: number }; haze: { value: THREE.Color }; edge: { value: THREE.Color }; noise: { value: THREE.Texture } };
export const LAMPS = 48;   // metres between the lights over the road

/** Repeating noise: broad, medium, fine, and scratches. One small picture gives every surface its wear. */
export function noise() {
  const n = 256, data = new Uint8Array(n * n * 4);
  const layer = (cells: number, seed: number) => { const g = Float32Array.from({ length: cells * cells }, (_, i) => { const v = Math.sin((i + 1) * 127.1 + seed * 311.7) * 43758.5453; return v - Math.floor(v); }); return (x: number, y: number) => { const u = x / n * cells, v = y / n * cells, i = Math.floor(u), j = Math.floor(v), f = (t: number) => t * t * (3 - 2 * t), a = f(u - i), b = f(v - j), q = (p: number, r: number) => g[(r % cells) * cells + p % cells]; return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b; }; };
  const l = [4, 8, 16, 32, 64, 128].map((c, i) => layer(c, i + 1));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = l.map((f) => f(x, y)), p = (y * n + x) * 4, line = Math.max(0, 1 - Math.abs(v[2] - .5) * 22) * v[4];
    data[p] = 255 * (v[0] * .5 + v[1] * .28 + v[2] * .14 + v[3] * .08); data[p + 1] = 255 * (v[2] * .45 + v[3] * .3 + v[4] * .25); data[p + 2] = 255 * (v[4] * .4 + v[5] * .6); data[p + 3] = 255 * line;
  }
  const t = new THREE.DataTexture(data, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

export const PLACE = 'uniform vec2 bend; uniform float flip; vec3 place(vec3 p) { p.y *= flip; return p + vec3(bend * p.z * p.z, 0.); }';
/** Adds light without making the canvas more solid, so it also works over the camera picture. */
const SHINE = { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
const FADE = `float speck(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }`;
/** Paint, metal, glass and lights. The finish comes with each corner of the model; `aSeed` says how badly a vehicle is damaged. */
export function solid(s: Shared) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, envMapIntensity: 1 });
  m.customProgramCacheKey = () => 'wrecklight-solid';
  m.onBeforeCompile = (c) => {
    Object.assign(c.uniforms, s);
    c.vertexShader = c.vertexShader.replace('#include <common>', `#include <common>\n${PLACE} attribute vec4 aMat; attribute float aSeed; varying vec4 vMat; varying vec3 vW, vO, vN; varying float vHurt;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        vec3 own = vec3(1.);
        #ifdef USE_INSTANCING_COLOR
          own = instanceColor.rgb;
        #endif
        vColor.rgb = color.rgb * mix(vec3(1.), own, aMat.x); vMat = aMat;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vHurt = aSeed; vO = position; vN = abs(normal);
        transformed += aSeed * (vec3(.3, .26, .42) * sin(position.zxy * vec3(2.7, 3.9, 3.1) + aSeed * 3.) * sin(position.yzx * vec3(5.3, 2.1, 4.7)) - position * vec3(.05, .16, .1));`)
      .replace('#include <project_vertex>', `vec4 atW = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          atW = instanceMatrix * atW;
        #endif
        atW = modelMatrix * atW; vW = atW.xyz; vec4 mvPosition = viewMatrix * vec4(place(atW.xyz), 1.); gl_Position = projectionMatrix * mvPosition;`);
    c.fragmentShader = c.fragmentShader.replace('#include <common>', `#include <common>\nuniform float flip, lamps; uniform vec3 haze; uniform sampler2D noise; varying vec4 vMat; varying vec3 vW, vO, vN; varying float vHurt; ${FADE}`)
      // Far things fade in as a fine dither, which needs no sorting.
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (flip < 0. && vW.y < 0.) discard; if (smoothstep(-228., -178., vW.z) <= speck(gl_FragCoord.xy)) discard;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 on = vN.y > .6 ? vO.xz : vN.x > vN.z ? vO.zy : vO.xy; vec4 wear = texture2D(noise, on * .33); vec4 fine = texture2D(noise, on * 1.7); float soot = smoothstep(.1, .8, vHurt + wear.r - .5) * step(.01, vHurt);
        diffuseColor.rgb *= .8 + .32 * wear.g; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.018, .015, .014), soot * .85);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vMat.y + (wear.r - .45) * .22 + fine.a * .3 + soot * .5, .05, 1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.z * (1. - soot * .6);')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= flip;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vColor.rgb * vMat.w * (1. - step(.01, vHurt) * .92);')
      // The lights overhead slide along the bodywork as you pass under them. Worked out directly instead of drawn into a reflection.
      .replace('#include <aomap_fragment>', `vec3 eyeW = normalize(cameraPosition - vec3(vW.x, vW.y, vW.z)), nW = inverseTransformDirection(normal, viewMatrix), rW = reflect(-eyeW, nW); if (rW.y > .02) {
          vec3 hit = vW + rW * (7.7 - vW.y) / rW.y; float dz = abs(mod(hit.z - lamps + ${LAMPS / 2}., ${LAMPS}.) - ${LAMPS / 2}.), soft = .5 + roughnessFactor * 9.;
          float strip = smoothstep(soft + .5, 0., dz) * smoothstep(9. + soft, 6., abs(hit.x)) * smoothstep(120., 20., abs(hit.z - vW.z)) / (1. + roughnessFactor * 14.);
          reflectedLight.indirectSpecular += vec3(.85, .94, 1.) * strip * 5. * mix(vec3(.05 + .5 * pow(1. - max(0., dot(eyeW, nW)), 4.)), diffuseColor.rgb, metalnessFactor); }
        reflectedLight.indirectDiffuse *= .55 + .45 * smoothstep(-.2, 1.6, vW.y);`)
      .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, haze, smoothstep(35., 230., -vW.z) * .6 * (1. - min(1., vMat.w))); \n#include <opaque_fragment>');
  };
  return m;
}
/** Things that only shine: streaks and sparks. */
export function lit(s: Shared, strength: number, opacity = 1) {
  const m = new THREE.MeshBasicMaterial({ transparent: true, opacity, ...SHINE, depthWrite: false }); m.color.multiplyScalar(strength); m.customProgramCacheKey = () => 'wrecklight-lit';
  m.onBeforeCompile = (c) => { Object.assign(c.uniforms, s); c.vertexShader = c.vertexShader.replace('#include <common>', `#include <common>\n${PLACE}`).replace('#include <project_vertex>', 'vec4 atW = modelMatrix * instanceMatrix * vec4(transformed, 1.); vec4 mvPosition = viewMatrix * vec4(place(atW.xyz), 1.); gl_Position = projectionMatrix * mvPosition;'); };
  return m;
}

/** The road: wet panels with paint and studs set into them, reflecting the sky and an upside-down drawing of everything on it. */
export function road(s: Shared, half: number, own: Record<string, THREE.IUniform>) {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, envMapIntensity: 1 });
  m.customProgramCacheKey = () => 'wrecklight-road';
  m.onBeforeCompile = (c) => {
    Object.assign(c.uniforms, s, own);
    c.vertexShader = c.vertexShader.replace('#include <common>', `#include <common>\n${PLACE} varying vec3 vW;`).replace('#include <project_vertex>', 'vW = transformed; vec4 mvPosition = viewMatrix * vec4(place(transformed), 1.); gl_Position = projectionMatrix * mvPosition;');
    c.fragmentShader = c.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D noise, mirror; uniform vec3 edge, haze, me; uniform vec2 screen; uniform float far, lamps, heat, mirrored; varying vec3 vW;
      float line(float d, float w) { float a = fwidth(d) * 1.2; return 1. - smoothstep(w, w + a, abs(d)); }`)
      .replace('#include <color_fragment>', `float z = vW.z - far, x = abs(vW.x), near = smoothstep(150., 10., -vW.z);
        vec4 broad = texture2D(noise, vec2(vW.x, z) / 24.), mid = texture2D(noise, vec2(vW.x, z) / 6.), fine = texture2D(noise, vec2(vW.x, z) / 1.5);
        float seam = max(line((fract(z / 12.) - .5) * 12., .035), line(x - 3.3, .025) * .7) * near, plate = step(.5, fract(z / 24.)) * step(.5, fract((vW.x + 9.) / 6.6)) * .012;
        float wet = smoothstep(.34, .62, broad.r + (mid.r - .5) * .2), worn = smoothstep(.25, .55, mid.g);
        diffuseColor.rgb = vec3(.034, .038, .044) + plate + (fine.b - .5) * .022 + (mid.g - .5) * .008; diffuseColor.rgb *= (1. - seam * .75) * mix(1., .6, wet);
        float dash = (line(x - 1.65, .07) + line(x - 4.95, .07)) * step(.5, fract(z / 9.)), solidLine = line(x - ${(half - .75).toFixed(2)}, .08); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72, .74, .74), (dash + solidLine) * (.45 + .55 * worn));
        diffuseColor.a = smoothstep(240., 165., -vW.z);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.46 + fine.g * .2, .07 + mid.g * .1, wet) + seam * .2;')
      .replace('#include <normal_fragment_maps>', `vec2 tilt = (vec2(mid.g, texture2D(noise, vec2(vW.x, z) / 6. + .013).g) - mid.g) * (1. - wet * .8) * .55 * near; normal = normalize(normal + (viewMatrix * vec4(tilt.y, 0., -tilt.y * .7, 0.)).xyz);`)
      .replace('#include <emissivemap_fragment>', `float stud = smoothstep(.13, .05, length(vec2(x - ${(half - .35).toFixed(2)}, (fract(z / 3.) - .5) * 3.)));
        totalEmissiveRadiance = edge * (stud * 5. + exp(-(${half}. + .3 - x) * 1.25) * .12);
        float pool = exp(-pow((abs(fract((vW.z - lamps) / ${LAMPS}. + .5) - .5) * ${LAMPS}.) / 5.5, 2.)); totalEmissiveRadiance += (diffuseColor.rgb + .012) * vec3(.8, .92, 1.) * pool * 1.5;
        vec2 ahead = vec2(vW.x - me.x, -vW.z - 2.); totalEmissiveRadiance += (diffuseColor.rgb + .008) * vec3(.85, .94, 1.) * exp(-pow(ahead.x / (1.1 + ahead.y * .16), 2.)) * smoothstep(0., 3., ahead.y) * exp(-ahead.y * .05) * 2.6 / (1. + me.y);
        vec2 under = vec2(vW.x - me.x, vW.z - 2.6); totalEmissiveRadiance += mix(edge * .1, vec3(1., .42, .12) * .8, heat) * exp(-(under.x * under.x * .5 + under.y * under.y * .16)) / (1. + me.y * me.y);`)
      .replace('#include <aomap_fragment>', `float facing = max(0., dot(normal, normalize(vViewPosition))), shine = (.05 + .95 * pow(1. - facing, 4.)) * mix(.3, 1., wet) * mirrored; vec2 q = gl_FragCoord.xy / screen; q += tilt * .12 + (fine.gb - .5) * .006 * (1.2 - wet);
        // Wet asphalt smears reflections up and down, more so where it is rough.
        vec4 seen = vec4(0.); float smear = mix(.05, .012, wet); for (float i = 0.; i < 5.; i++) seen += texture2D(mirror, q + vec2(0., (i - 1.5) * smear * .5), mix(2.6, .8, wet)); seen /= 5.;
        reflectedLight.indirectSpecular = reflectedLight.indirectSpecular * (1. - seen.a * mirrored * .9) + min(seen.rgb, vec3(9.)) * shine;`)
      .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, haze, smoothstep(35., 230., -vW.z) * .55); \n#include <opaque_fragment>');
  };
  return m;
}

export type Flame = { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; grow: number; life: number; age: number; seed: number; heat: number; thick: number };
/** Fire that cools into smoke. Each square starts white hot, is eaten away by noise, and ends as soot lit by the sky. */
export class Flames {
  list: Flame[] = []; private mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>; private at: THREE.InstancedBufferAttribute; private info: THREE.InstancedBufferAttribute;
  constructor(private most: number, s: Shared, parent: THREE.Object3D) {
    const g = new THREE.InstancedBufferGeometry(), square = new THREE.PlaneGeometry(1, 1); g.index = square.index; g.setAttribute('position', square.attributes.position); g.setAttribute('uv', square.attributes.uv);
    g.setAttribute('at', this.at = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4)); g.setAttribute('info', this.info = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...s },
      vertexShader: `${PLACE} attribute vec4 at, info; varying vec2 vUv; varying vec4 vInfo; varying float vZ; void main() { vUv = uv; vInfo = info; vZ = at.z; float a = info.y * 6.3 + info.x * (info.y - .5) * 2., c = cos(a), s = sin(a); vec4 p = viewMatrix * vec4(place(at.xyz), 1.); p.xy += mat2(c, s, -s, c) * position.xy * at.w; gl_Position = projectionMatrix * p; }`,
      fragmentShader: `uniform sampler2D noise; uniform vec3 haze; varying vec2 vUv; varying vec4 vInfo; varying float vZ; void main() { float age = vInfo.x, d = 1. - length(vUv - .5) * 2.; if (d <= 0.) discard;
        vec2 q = vUv * .55 + vInfo.y * 7.3; float n = texture2D(noise, q + vec2(0., age * .12)).r * .65 + texture2D(noise, q * 2.3 - age * .1).g * .45; float body = d * 1.25 + (n - .55) * 1.7 - age * .75, a = smoothstep(.02, .42, body) * min(1., (1. - age) * 3.);
        float hot = clamp(vInfo.z * (1.15 - age * 2.1) + (body - .35) * .9 * step(.01, vInfo.z), 0., 1.) * step(.01, vInfo.z);
        vec3 fire = (vec3(.75, .13, .02) * hot + vec3(1., .42, .08) * hot * hot * .9 + vec3(1., .75, .4) * pow(hot, 6.) * 1.3) * a * (.12 + n * .75), smoke = (haze * .55 + vec3(.03) + vec3(.5, .16, .05) * hot) * (.55 + n * .8 + (vUv.y - .5) * .4);
        float solid_ = a * vInfo.w * smoothstep(1.5, -5., vZ); gl_FragColor = vec4(smoke * solid_ + fire, solid_ * (1. - hot * .15)); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; parent.add(this.mesh);
  }
  add(p: Partial<Flame> & { x: number; y: number; z: number }) { if (this.list.length < this.most) this.list.push({ vx: 0, vy: 0, vz: 0, size: 1, grow: 2, life: 1, age: 0, seed: Math.random(), heat: 1, thick: .7, ...p }); }
  step(dt: number, go: number) {
    const { list } = this; let n = 0;
    for (let i = list.length - 1; i >= 0; i--) { const p = list[i]; p.age += dt; if (p.age >= p.life || p.z > 6) { list[i] = list[list.length - 1]; list.pop(); continue; } const k = Math.exp(-2.2 * dt); p.vx *= k; p.vy = p.vy * k + 1.6 * dt; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt + go; p.size += p.grow * dt; }
    for (const p of list) { this.at.array.set([p.x, p.y, p.z, p.size], n * 4); this.info.array.set([p.age / p.life, p.seed, p.heat, p.thick], n++ * 4); }
    for (const a of [this.at, this.info]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
    this.mesh.geometry.instanceCount = n; this.mesh.visible = n > 0;
  }
}

/** The flame behind each engine, and the lines of light the car leaves behind it. */
export function jet(s: Shared, heat: { value: number }, time: { value: number }) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, ...SHINE, side: THREE.DoubleSide, uniforms: { ...s, heat, time }, vertexShader: `${PLACE} varying float along; varying vec3 n, v; void main() { along = clamp(position.z, 0., 1.); vec4 w = modelMatrix * vec4(position, 1.); n = normalize(mat3(modelMatrix) * normal); v = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * vec4(place(w.xyz), 1.); }`,
    fragmentShader: `uniform sampler2D noise; uniform vec3 edge; uniform float heat, time; varying float along; varying vec3 n, v; void main() { float left = clamp(1. - along, 0., 1.), k = texture2D(noise, vec2(along * .3 - time * 2.3, n.x * .2)).g, rim = pow(abs(dot(n, v)), 1.6), a = pow(left, 1.7) * rim * (.5 + k); vec3 c = mix(edge * .7, mix(vec3(1., .36, .08), vec3(.6, .8, 1.), pow(left, 3.)) * 5.5, heat); gl_FragColor = vec4(c * a, 1.); }` });
}
export function trail(s: Shared, heat: { value: number }) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, ...SHINE, side: THREE.DoubleSide, uniforms: { ...s, heat }, vertexShader: `${PLACE} varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(place(position), 1.); }`, fragmentShader: 'uniform float heat; varying vec2 vUv; void main() { gl_FragColor = vec4(mix(vec3(1., .06, .03), vec3(1., .3, .08), heat) * pow(max(0., 1. - vUv.x), 2.) * max(0., 1. - abs(vUv.y - .5) * 2.) * (.25 + heat * 3.2), 1.); }' });
}
