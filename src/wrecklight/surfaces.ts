import * as THREE from 'three';
import type { Kit } from './kit';
import { MAP } from './race';

/**
 * Shared by everything drawn: whether this is the upside-down copy for the reflection, how far the city reaches, the haze, and the lit rooms
 * (middle x, middle z, half width, half length), which light whatever is in them. Places in the shaders are measured from the player.
 */
export type Shared = { flip: { value: number }; reach: { value: number }; haze: { value: THREE.Color }; edge: { value: THREE.Color }; noise: { value: THREE.Texture }; rooms: { value: THREE.Vector4[] } };
export const ROOMS = 4;
/** How many streets each way the ground knows about. */
export const STREETS = 8;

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

export const PLACE = 'uniform float flip; vec3 place(vec3 p) { p.y *= flip; return p; }';
/** Adds light without making the canvas more solid, so it also works over the camera picture. */
const SHINE = { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
const COMMON = `uniform float flip, reach; uniform vec3 haze; uniform sampler2D noise; uniform vec4 rooms[${ROOMS}];
  float speck(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
  float dice(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  // Far things come out of the haze as a fine dither, which needs no sorting. Things against the camera go the same way, so walls never block the view.
  bool hidden(vec3 w, vec2 at) { return (flip < 0. && w.y < 0.) || min(smoothstep(reach, reach * .82, length(w.xz)), smoothstep(1.1, 3.2, distance(w, cameraPosition))) <= speck(at); }
  vec3 fog(vec3 c, float away) { return mix(c, haze, (1. - exp(-pow(away / (reach * .66), 1.7))) * .95); }
  // Lamps in the ceiling of a shop or the market.
  vec3 indoors(vec3 w) { float k = 0.; for (int i = 0; i < ${ROOMS}; i++) { vec2 d = rooms[i].zw - abs(w.xz - rooms[i].xy); k = max(k, step(.01, rooms[i].z) * smoothstep(-1.4, .8, min(d.x, d.y))); } return vec3(1., .78, .52) * k * smoothstep(7., 3.5, w.y); }`;
const AT = `vec4 atW = vec4(transformed, 1.);
  #ifdef USE_INSTANCING
    atW = instanceMatrix * atW;
  #endif
  #ifdef USE_BATCHING
    atW = batchingMatrix * atW;
  #endif
  atW = modelMatrix * atW; vW = atW.xyz; vec4 mvPosition = viewMatrix * vec4(place(atW.xyz), 1.); gl_Position = projectionMatrix * mvPosition;`;

/**
 * Paint, metal, wood and lights. The finish comes with each corner of the model; `aSeed` says how badly a vehicle is damaged.
 */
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
        vMat = aMat; vColor.rgb = color.rgb * mix(vec3(1.), own, min(1., aMat.x));`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vHurt = aSeed; vO = position; vN = abs(normal);
        transformed += aSeed * (vec3(.3, .26, .42) * sin(position.zxy * vec3(2.7, 3.9, 3.1) + aSeed * 3.) * sin(position.yzx * vec3(5.3, 2.1, 4.7)) - position * vec3(.05, .16, .1));`)
      .replace('#include <project_vertex>', AT);
    c.fragmentShader = c.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON} uniform float lamps; varying vec4 vMat; varying vec3 vW, vO, vN; varying float vHurt;`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (hidden(vW, gl_FragCoord.xy)) discard;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 on = vN.y > .6 ? vO.xz : vN.x > vN.z ? vO.zy : vO.xy; vec4 wear = texture2D(noise, on * .33); vec4 fine = texture2D(noise, on * 1.7); float soot = smoothstep(.35, 1.1, vHurt + wear.r - .5) * step(.01, vHurt);
        diffuseColor.rgb *= .8 + .32 * wear.g; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.03, .027, .025), soot * .7);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vMat.y + (wear.r - .45) * .22 + fine.a * .3 + soot * .5, .05, 1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.z * (1. - soot * .6);')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= flip;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vColor.rgb * vMat.w * (1. - step(.01, vHurt) * .92) + diffuseColor.rgb * indoors(vW) * 1.1;')
      // Darker near the ground, where the buildings hide most of the sky.
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= .5 + .5 * smoothstep(-.2, 3., vW.y);')
      .replace('#include <opaque_fragment>', 'outgoingLight = mix(fog(outgoingLight, length(vW.xz)), outgoingLight, min(1., vMat.w) * .5); \n#include <opaque_fragment>');
  };
  return m;
}

/**
 * People: real clothes and faces from one picture, moved by bones. The movement was worked out in advance and is read from a picture too, so a crowd costs the
 * processor nothing. `aSeed` is who they are in the hundreds, how they move in the tens (standing, walking, running, falling, lying), and where in the step they are.
 * Returns the surface, and another for their shadows, which has to move the same way.
 */
export function folk(s: Shared, kit: Kit) {
  const { bones, rows, moves, people } = kit.crowd, dot = (v: [number, number]) => `vec2(${v[0]}., ${v[1]}.)`, frames = { value: kit.frames() };
  const HEAD = `attribute vec4 aBone; attribute float aSeed; uniform highp sampler2D frames;
    void pose(out vec4 a, out vec4 b, out vec4 c) {
      float who = floor(aSeed / 100.), how = floor(mod(aSeed, 100.) / 10.), t = mod(aSeed, 10.) / 6.28319; vec2 m = how < .5 ? ${dot(moves.idle)} : how < 1.5 ? ${dot(moves.walk)} : how < 2.5 ? ${dot(moves.run)} : how < 3.5 ? ${dot(moves.fall)} : ${dot(moves.lie)};
      float v = (who * ${rows}. + m.x + t * m.y + .5) / ${rows * people.length}., k = aBone.z / 255.; vec2 at = aBone.xy * 3. + .5;
      a = mix(textureLod(frames, vec2(at.y / ${bones * 3}., v), 0.), textureLod(frames, vec2(at.x / ${bones * 3}., v), 0.), k); at += 1.;
      b = mix(textureLod(frames, vec2(at.y / ${bones * 3}., v), 0.), textureLod(frames, vec2(at.x / ${bones * 3}., v), 0.), k); at += 1.;
      c = mix(textureLod(frames, vec2(at.y / ${bones * 3}., v), 0.), textureLod(frames, vec2(at.x / ${bones * 3}., v), 0.), k);
    }`, MOVE = 'vec4 a, b, c; pose(a, b, c);', PLACED = 'vec4 from = vec4(position, 1.); vec3 transformed = vec3(dot(a, from), dot(b, from), dot(c, from));';
  const m = new THREE.MeshStandardMaterial({ map: kit.sheet(), roughness: .8, side: THREE.DoubleSide, envMapIntensity: 1 }); m.customProgramCacheKey = () => 'wrecklight-folk';
  m.onBeforeCompile = (c) => {
    Object.assign(c.uniforms, s, { frames });
    c.vertexShader = c.vertexShader.replace('#include <common>', `#include <common>\n${PLACE} ${HEAD} varying vec3 vW;`)
      .replace('#include <beginnormal_vertex>', `${MOVE} vec3 objectNormal = vec3(dot(a.xyz, normal), dot(b.xyz, normal), dot(c.xyz, normal));`).replace('#include <begin_vertex>', PLACED).replace('#include <project_vertex>', AT);
    c.fragmentShader = c.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON} varying vec3 vW;`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (hidden(vW, gl_FragCoord.xy)) discard;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nif (diffuseColor.a < .4) discard; diffuseColor.a = 1.;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= flip;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * indoors(vW) * 1.1;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= .5 + .5 * smoothstep(-.2, 3., vW.y);')
      .replace('#include <opaque_fragment>', 'outgoingLight = fog(outgoingLight, length(vW.xz)); \n#include <opaque_fragment>');
  };
  const shadow = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); shadow.customProgramCacheKey = () => 'wrecklight-folk-shadow';
  shadow.onBeforeCompile = (c) => { c.uniforms.frames = frames; c.vertexShader = c.vertexShader.replace('#include <common>', `#include <common>\n${HEAD}`).replace('#include <begin_vertex>', `${MOVE} ${PLACED}`); };
  return { cloth: m, shadow, frames: frames.value };
}

/**
 * Buildings, floors and gardens: one box each, measured in metres, with everything on it worked out here. The whole part of `aSeed` is the
 * kind: 0 brick, 1 painted stone, 2 glass offices, 3 concrete, 4 plain, 5 tiled floor, 6 garden. The rest picks which windows are lit.
 */
export function facade(s: Shared) {
  const m = new THREE.MeshStandardMaterial({ envMapIntensity: 1 });
  m.customProgramCacheKey = () => 'wrecklight-facade';
  m.onBeforeCompile = (c) => {
    Object.assign(c.uniforms, s);
    c.vertexShader = c.vertexShader.replace('#include <common>', `#include <common>\n${PLACE} attribute float aSeed; varying vec3 vW, vP, vD, vF; varying float vSeed;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvD = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vP = position * vD; vF = normal; vSeed = aSeed;')
      .replace('#include <project_vertex>', AT);
    c.fragmentShader = c.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON} varying vec3 vW, vP, vD, vF; varying float vSeed;
      float box(vec2 p, vec2 b, vec2 w) { vec2 q = smoothstep(b + w, b - w, abs(p)); return q.x * q.y; }`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (hidden(vW, gl_FragCoord.xy)) discard;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float kind = floor(vSeed), sd = fract(vSeed) * 91.7, rough = .86, pane = 0.; vec3 lit = vec3(0.), own = diffuseColor.rgb; vec4 wear = texture2D(noise, (vF.y > .5 ? vP.xz : vec2(vP.x + vP.z, vP.y)) / 9.), fine = texture2D(noise, (abs(vF.y) > .5 ? vP.xz : vec2(vP.x + vP.z, vP.y)) / 1.3);
        if (vF.y < -.5) {   // a ceiling, with lamps set into it
          vec2 q = (fract(vP.xz / vec2(3.4, 4.2) + .5) - .5) * vec2(3.4, 4.2); diffuseColor.rgb = vec3(.5, .47, .42); lit = vec3(1., .86, .64) * box(q, vec2(.22, 1.25), vec2(.02)) * 5.;
        } else if (vF.y > .5) {
          if (kind > 5.5) {   // grass, with a path along the middle
            float path = smoothstep(1.3, 1.15, abs(vP.x + sin(vP.z * .16) * 1.4)); diffuseColor.rgb = mix(mix(vec3(.05, .1, .018), vec3(.12, .17, .035), wear.g) * (.7 + .6 * fine.b), vec3(.36, .29, .2) * (.8 + .3 * fine.g), path);
          } else if (kind > 4.5) {
            vec2 q = vP.xz / 1.1, f = fwidth(q) * .75; vec2 e = abs(fract(q) - .5); float check = mod(floor(q.x) + floor(q.y), 2.), away = smoothstep(.2, .8, max(f.x, f.y)), gap = smoothstep(.5 - f.x - .02, .5, e.x) + smoothstep(.5 - f.y - .02, .5, e.y);
            diffuseColor.rgb = mix(mix(vec3(.5, .45, .37), vec3(.13, .14, .14), check), vec3(.32, .3, .26), away) * (.85 + .2 * wear.g) * (1. - .3 * min(1., gap) * (1. - away)); rough = .22 + .2 * fine.g;
          } else diffuseColor.rgb = vec3(.12, .115, .11) * (.7 + .6 * wear.g);
        } else {
          bool across = abs(vF.x) > .5; float u = across ? vP.z + vD.z * .5 : vP.x + vD.x * .5, wide = across ? vD.z : vD.x, v = vW.y, bay = kind < .5 ? 2.7 : kind < 1.5 ? 3.1 : kind < 2.5 ? 1.7 : 3.4, tall = kind < .5 ? 3.3 : kind < 1.5 ? 3.8 : 3.5;
          bay = wide / max(1., floor(wide / bay + .5)); float up = v - 4.6, row = floor(up / tall), y = (fract(up / tall) - .5) * tall, col = floor(u / bay), x = (fract(u / bay) - .5) * bay; vec2 w = vec2(fwidth(u), fwidth(v)) * .7 + .001;
          vec2 half_ = kind < .5 ? vec2(.56, .88) : kind < 1.5 ? vec2(.62, 1.22) : kind < 2.5 ? vec2(bay * .5 - .05, 1.42) : vec2(bay * .5 - .12, .92); float blur = smoothstep(.35, 1.1, max(w.x / bay, w.y / tall) * 1.6), share = half_.x * half_.y * 4. / (bay * tall);
          float upper = step(kind, 3.5) * step(0., up) * step(v, vW.y - vP.y + vD.y - .9), k = mix(box(vec2(x, y), half_, w), share, blur) * upper;
          // The wall itself: courses of brick or stone, bands at each floor, streaks under the sills.
          float near = 1. - smoothstep(.15, .5, max(w.x / .24, w.y / .08) * .5);
          if (kind < .5) { vec2 b = vec2(u / .24 + .5 * mod(floor(v / .08), 2.), v / .08), e = abs(fract(b) - .5); own *= .78 + .4 * dice(floor(b) + sd) * near + .2 * (1. - near); own = mix(own, vec3(.42, .38, .33), smoothstep(.4, .47, max(e.x * 1. - .03, e.y)) * near * .5); }
          else if (kind < 1.5) { float joint = smoothstep(.46, .495, abs(fract(v / .48) - .5)) * (1. - smoothstep(.1, .5, w.y / .48)); own *= 1. - joint * .18 * step(up, tall); }
          own *= .74 + .4 * wear.r + .14 * fine.g; own *= 1. - .22 * smoothstep(.45, .8, texture2D(noise, vec2(u / 3., v / 40.)).g) * step(kind, 1.5);
          float trim = kind < 1.5 ? box(vec2(x, y), half_ + vec2(.16, .18), w) * upper * (1. - blur) : 0.; own = mix(own, mix(own, vec3(.62, .57, .48), .75), trim); float band = kind < 2.5 ? smoothstep(.16 + w.y, .16, tall * .5 - abs(y)) * step(-.3, up) * (1. - blur) : 0.; own = mix(own, own * (kind < 1.5 ? 1.35 : .6), band * .7);
          float top = vW.y - vP.y + vD.y - v; own = mix(own, own * 1.3, smoothstep(.95, .9, top)); own *= 1. - .45 * smoothstep(.0, .5, top - .9) * smoothstep(1.7, .9, top);
          // Windows: some lit, with a room behind them that shifts as you pass; the rest reflect the sky.
          float d1 = dice(vec2(col, row) + sd), d2 = dice(vec2(row, col) + sd + 7.); vec3 glassy = mix(vec3(.018, .026, .032), vec3(.05, .06, .06), d2);
          float bar_ = kind < 1.5 ? max(smoothstep(.035 + w.x, .035, abs(x)), smoothstep(.035 + w.y, .035, abs(y - .1))) : smoothstep(.03 + w.y, .03, abs(y + half_.y * .5)); bar_ *= (1. - blur);
          if (k > .01 && d1 > (kind < 1.5 ? .66 : .55)) {
            vec3 dir = normalize(vW - cameraPosition), q = vec3(across ? dir.z : dir.x, dir.y, max(.05, -dot(dir, vF))); vec3 at = vec3(x + bay * .5, y + tall * .5, 0.), size = vec3(bay, tall, 3.6), t3 = (mix(vec3(0.), size, step(0., q)) - at) / (q + sign(q) * .0001);
            float t = min(t3.x, min(t3.y, t3.z)); vec3 h = at + q * t; float shade = t == t3.z ? .8 - .35 * step(h.y, 1.1) * step(.35, dice(vec2(floor(h.x * 2.), row + col))) : t == t3.y ? (q.y > 0. ? 1.5 : .25) : .55; shade = mix(shade, .7, blur);
            vec3 warm = mix(vec3(1., .62, .28), vec3(1., .84, .6), d2) * (kind > 1.5 ? vec3(.85, 1., 1.1) : vec3(1.)); lit = warm * shade * (.45 + .75 * d2) * k * (1. - bar_); }
          float recess = kind < 2.5 && kind > 1.5 ? 0. : smoothstep(half_.y - .28, half_.y, y) * .6 + smoothstep(half_.x - .14, half_.x, abs(x)) * .3; lit *= 1. - recess;
          diffuseColor.rgb = mix(own, mix(glassy, own * .8 + .05, bar_), k); pane = k * (1. - bar_);
          // Street level on the solid ones: shutters down, a dark sign over them, stone between.
          if (up < 0. && kind < 3.5) {
            float lot = wide / max(1., floor(wide / 5. + .5)), lc = floor(u / lot), lx = (fract(u / lot) - .5) * lot, d = dice(vec2(lc, 3.) + sd); vec3 paint = d < .25 ? vec3(.06, .1, .09) : d < .5 ? vec3(.05, .07, .12) : d < .75 ? vec3(.14, .045, .035) : vec3(.12, .115, .1);
            float hole = box(vec2(lx, v - 1.6), vec2(lot * .5 - .4, 1.55), w), sign_ = box(vec2(lx, v - 3.72), vec2(lot * .5 - .2, .34), w), rib = .72 + .28 * mix(sin(v * 42.), 0., smoothstep(.02, .06, w.y));
            diffuseColor.rgb = mix(mix(own * .8, vec3(.3, .29, .27) * (.75 + .4 * wear.g), step(kind, 2.5) * .6), mix(paint * 1.6, vec3(.2, .2, .19), step(.6, fract(d * 7.))) * rib, hole); diffuseColor.rgb = mix(diffuseColor.rgb, paint, sign_); pane = 0.; lit = vec3(0.); rough = mix(.85, .5, hole);
            diffuseColor.rgb *= 1. - .5 * smoothstep(.4, .0, 3.2 - v) * step(v, 3.2) * hole; diffuseColor.rgb *= .62 + .38 * smoothstep(0., .7, v); }
          rough = mix(rough, .07, pane);
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= flip; if (pane > .5) normal = normalize(normal + (viewMatrix * vec4((dice(floor(vW.zy * .4)) - .5) * .03, (dice(floor(vW.yz * .3)) - .5) * .03, 0., 0.)).xyz);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = lit + diffuseColor.rgb * indoors(vW) * step(vF.y, 2.) * (vW.y < 4.55 ? .8 : 0.);')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= .42 + .58 * smoothstep(-1., 15., vW.y); reflectedLight.indirectSpecular *= mix(1., .35 + .65 * smoothstep(3., 16., vW.y), pane);')
      .replace('#include <opaque_fragment>', 'outgoingLight = fog(outgoingLight, length(vW.xz)); \n#include <opaque_fragment>');
  };
  return m;
}

/**
 * The downloaded buildings: brick, stone, plaster, roof tiles and glass, with the pattern worked out here and the shapes real. `aMat` and `aPane` come from `town.ts`.
 * Some windows are lit, with a room behind them that shifts as you pass. The seed of each building arrives with its colour.
 */
export function masonry(s: Shared) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, envMapIntensity: 1 });
  m.customProgramCacheKey = () => 'wrecklight-masonry';
  m.onBeforeCompile = (c) => {
    Object.assign(c.uniforms, s);
    c.vertexShader = c.vertexShader.replace('#include <common>', `#include <common>\n${PLACE} attribute vec4 aMat, aPane; varying vec4 vMat, vPane; varying vec3 vW, vO, vN, vF; varying float vSeed;`)
      .replace('#include <color_vertex>', 'vec4 whose = getBatchingColor(getIndirectIndex(gl_DrawID)); vMat = aMat; vSeed = whose.a * 91.7; vColor = vec4(color * mix(vec3(1.), whose.rgb, aMat.x), 1.);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 grown = vec3(length(batchingMatrix[0].xyz), length(batchingMatrix[1].xyz), length(batchingMatrix[2].xyz)); vO = position * grown; vN = normal; vF = normalize(mat3(batchingMatrix) * (normal / (grown * grown)));
        vPane = aPane * (abs(normal.z) > .5 ? grown.xyxy : grown.zyzy);`)
      .replace('#include <project_vertex>', AT);
    c.fragmentShader = c.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON} varying vec4 vMat, vPane; varying vec3 vW, vO, vN, vF; varying float vSeed;`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (hidden(vW, gl_FragCoord.xy)) discard;')
      .replace('#include <color_fragment>', `
        float kind = floor(vMat.z + .5), rough = vMat.y, pane = 0.; vec3 own = vColor.rgb, lit = vec3(0.), an = abs(vN); vec2 on = an.y > .75 ? vO.xz : an.x > an.z ? vO.zy : vO.xy, w = fwidth(on) + .0001; vec4 wear = texture2D(noise, on / 9.), fine = texture2D(noise, on / 1.3);
        // Shop windows along the ground floor, three metres each.
        vec4 opening = vPane; float which = vMat.w;
        if (kind > 7.5) { vec2 q = vec2((fract(on.x / 3.) - .5) * 3., vW.y - 1.85); kind = 0.; if (an.y < .5 && abs(q.x) < 1.36 && abs(q.y) < 1.4) { kind = 7.; opening = vec4(q, 2.72, 2.8); which = 60. + floor(on.x / 3.); } }
        if ((kind > 2.5 && kind < 3.5) || kind > 6.5) {
          // Very large panes are whole walls of glass, so they are split into floors and rooms.
          vec2 p = opening.xy, size = max(opening.zw, .1); float id = which, bar = 0.; vec3 frame = vec3(.09, .095, .1);
          if (max(size.x * .75, size.y) > 4.5) { vec2 n = max(vec2(1.), floor(size / vec2(2.4, 3.4) + .5)), cell = size / n, q = p / cell + n * .5, i = clamp(floor(q), vec2(0.), n - 1.); p = (q - i - .5) * cell; id += i.x * 7. + i.y * 31.; size = cell; bar = max(smoothstep(cell.x * .5 - .06 - w.x, cell.x * .5 - .04, abs(p.x)), smoothstep(cell.y * .5 - .3 - w.y, cell.y * .5 - .28, abs(p.y))); }
          // Far off, a window is one flat panel, and its frame is only drawn.
          else if (kind > 6.5) { vec2 n = which > 59. ? vec2(2., 1.) : max(vec2(1.), floor(size / vec2(.62, .8) + .5)), q = (fract(p / size * n + .5 * n) - .5) * size / n; frame = own; bar = max(max(smoothstep(-.02 - w.x, .02, abs(p.x) - size.x * .5), smoothstep(-.02 - w.y, .02, abs(p.y) - size.y * .5)), .8 * max(smoothstep(size.x / n.x * .5 - .05 - w.x, size.x / n.x * .5, abs(q.x)), smoothstep(size.y / n.y * .5 - .05 - w.y, size.y / n.y * .5, abs(q.y)))); }
          float d1 = dice(vec2(id, vSeed)), d2 = dice(vec2(vSeed + 7., id)); own = mix(vec3(.018, .026, .032), vec3(.05, .06, .06), d2); pane = 1. - bar;
          if (d1 > .6) {
            vec3 dir = normalize(vW - cameraPosition), side = normalize(cross(vec3(0., 1., 0.), vF)), q = vec3(dot(dir, side), dir.y, max(.05, -dot(dir, vF))), room = vec3(size.x + 1.2, size.y + 1.3, 3.6), at = vec3(p + room.xy * .5, 0.), t3 = (mix(vec3(0.), room, step(0., q)) - at) / (q + sign(q) * .0001);
            float t = min(t3.x, min(t3.y, t3.z)); vec3 h = at + q * t; float shade = t == t3.z ? .8 - .35 * step(h.y, 1.1) * step(.35, dice(vec2(floor(h.x * 2.), id))) : t == t3.y ? (q.y > 0. ? 1.5 : .25) : .55; shade = mix(shade, .7, smoothstep(.15, .6, max(w.x, w.y)));
            lit = mix(vec3(1., .62, .28), vec3(1., .84, .6), d2) * shade * (.3 + .55 * d2) * pane; }
          own = mix(own, frame, bar); rough = mix(.45, .07, pane);
        } else {
          if (kind > .5 && kind < 1.5) { float near = 1. - smoothstep(.15, .5, max(w.x / .24, w.y / .08) * .5); vec2 b = vec2(on.x / .24 + .5 * mod(floor(on.y / .08), 2.), on.y / .08), e = abs(fract(b) - .5); own *= .78 + .4 * dice(floor(b) + floor(vSeed)) * near + .2 * (1. - near); own = mix(own, vec3(.42, .38, .33), smoothstep(.4, .47, max(e.x - .03, e.y)) * near * .5); }
          else if (kind > 3.5 && kind < 4.5) { vec2 q = vec2(an.x > an.z ? vO.z : vO.x, length(vec2(vO.y, an.x > an.z ? vO.x : vO.z))) / vec2(.3, .36), f = fwidth(q); float near = 1. - smoothstep(.25, .8, max(f.x, f.y)); q.x += .5 * mod(floor(q.y), 2.); own *= .75 + .5 * dice(floor(q) + 3.) * near + .22 * (1. - near); own *= 1. - .5 * smoothstep(.75, 1., fract(q.y)) * near; }
          else if (kind > 4.5 && kind < 5.5) { float joint = max(smoothstep(.485, .497, abs(fract(on.x / 3.) - .5)), smoothstep(.485, .497, abs(fract(on.y / 3.6) - .5))) * (1. - smoothstep(.02, .12, max(w.x, w.y))); own *= 1. - joint * .3 * vMat.x; }
          own *= .74 + .4 * wear.r + .14 * fine.g; own *= 1. - .24 * smoothstep(.45, .8, texture2D(noise, vec2(on.x / 3., vO.y / 40.)).g) * step(an.y, .5);
          // Dirt collects under ledges and near the pavement.
          own *= mix(1., .6, smoothstep(-.3, -.8, vN.y)) * (.62 + .38 * smoothstep(0., 1.2, vW.y));
        }
        diffuseColor.rgb = own;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rough + (wear.r - .45) * .15 * (1. - pane), .05, 1.);')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= flip; if (pane > .5) normal = normalize(normal + (viewMatrix * vec4((dice(vec2(vMat.w, vSeed)) - .5) * .03, (dice(vec2(vSeed, vMat.w)) - .5) * .03, 0., 0.)).xyz);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = lit;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= .42 + .58 * smoothstep(-1., 15., vW.y); reflectedLight.indirectSpecular *= mix(1., .35 + .65 * smoothstep(3., 16., vW.y), pane);')
      .replace('#include <opaque_fragment>', 'outgoingLight = fog(outgoingLight, length(vW.xz)); \n#include <opaque_fragment>');
  };
  return m;
}

/** Trees: wood, and leaves cut out of a picture. Leaves let some of the low sun through. */
export function foliage(s: Shared, kit: Kit) {
  const m = new THREE.MeshStandardMaterial({ map: kit.leaves(), alphaTest: .45, roughness: .75, side: THREE.DoubleSide, envMapIntensity: 1 });
  m.customProgramCacheKey = () => 'wrecklight-foliage';
  m.onBeforeCompile = (c) => {
    Object.assign(c.uniforms, s);
    c.vertexShader = c.vertexShader.replace('#include <common>', `#include <common>\n${PLACE} attribute float aLeaf; varying float vLeaf, vHigh; varying vec3 vW, vO;`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvLeaf = aLeaf; vO = position; vHigh = smoothstep(-.4, 4.6, position.y);').replace('#include <project_vertex>', AT);
    c.fragmentShader = c.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON} varying float vLeaf, vHigh; varying vec3 vW, vO;`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (hidden(vW, gl_FragCoord.xy)) discard;')
      .replace('#include <map_fragment>', 'diffuseColor.a = texture2D(map, vMapUv).a;')
      .replace('#include <color_fragment>', `vec4 wear = texture2D(noise, vec2(vO.x + vO.z, vO.y) * vec2(1.1, .25)), clump = texture2D(noise, (vO.xy + vO.zz) * .12); float leaf = step(.5, vLeaf);
        vec3 bark = vec3(.085, .062, .045) * (.55 + .9 * wear.b), green = mix(vColor.rgb, vec3(dot(vColor.rgb, vec3(.3, .6, .1))), .3) * (.35 + .6 * clump.r + .35 * clump.g) * (.35 + .65 * vHigh); diffuseColor.rgb = mix(bark, green, leaf); if (leaf < .5) diffuseColor.a = 1.;`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= flip * mix(1., faceDirection, leaf);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * leaf * vec3(1., .85, .4) * .16 * vHigh;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= .5 + .5 * smoothstep(-.2, 3., vW.y); reflectedLight.indirectSpecular *= .4;')
      .replace('#include <opaque_fragment>', 'outgoingLight = fog(outgoingLight, length(vW.xz)); \n#include <opaque_fragment>');
  };
  return m;
}

/** Shop windows and the market roof: see-through, but brighter where they catch the sky. */
export function glass(s: Shared) {
  const m = new THREE.MeshStandardMaterial({ color: '#9fc4c4', transparent: true, opacity: .16, roughness: .04, metalness: 0, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.2 });
  m.customProgramCacheKey = () => 'wrecklight-glass';
  m.onBeforeCompile = (c) => {
    Object.assign(c.uniforms, s);
    c.vertexShader = c.vertexShader.replace('#include <common>', `#include <common>\n${PLACE} varying vec3 vW;`).replace('#include <project_vertex>', AT);
    c.fragmentShader = c.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON} varying vec3 vW;`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (hidden(vW, gl_FragCoord.xy)) discard;')
      .replace('#include <opaque_fragment>', `vec3 gleam = reflectedLight.indirectSpecular + reflectedLight.directSpecular; diffuseColor.a = clamp(diffuseColor.a + dot(gleam, vec3(.3)) + texture2D(noise, vW.zy * .2 + vW.xy * .13).g * .05, 0., .75);
        outgoingLight = fog(outgoingLight, length(vW.xz)); \n#include <opaque_fragment>`);
  };
  return m;
}
/** Things that only shine: sparks. */
export function lit(s: Shared, strength: number, opacity = 1) {
  const m = new THREE.MeshBasicMaterial({ transparent: true, opacity, ...SHINE, depthWrite: false }); m.color.multiplyScalar(strength); m.customProgramCacheKey = () => 'wrecklight-lit';
  m.onBeforeCompile = (c) => { Object.assign(c.uniforms, s); c.vertexShader = c.vertexShader.replace('#include <common>', `#include <common>\n${PLACE}`).replace('#include <project_vertex>', 'vec4 atW = modelMatrix * instanceMatrix * vec4(transformed, 1.); vec4 mvPosition = viewMatrix * vec4(place(atW.xyz), 1.); gl_Position = projectionMatrix * mvPosition;'); };
  return m;
}
/** Lettering over the shops. All the words share one picture, a row each, and `aSeed` picks the row. */
export function sign(s: Shared, words: readonly string[]) {
  const c = document.createElement('canvas'), rows = words.length; c.width = 512; c.height = rows * 96; const g = c.getContext('2d')!; g.fillStyle = '#0a0d0f'; g.fillRect(0, 0, c.width, c.height); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.strokeStyle = '#ffffff70'; g.lineWidth = 3; g.font = '700 74px "Saira Extra Condensed", "Arial Narrow", sans-serif';
  words.forEach((w, i) => { g.strokeRect(9, i * 96 + 9, 494, 78); g.save(); g.translate(256, i * 96 + 53); g.scale(Math.min(1.5, 440 / g.measureText(w).width), 1); g.fillText(w, 0, 0); g.restore(); });
  const map = new THREE.CanvasTexture(c); map.anisotropy = 8; const m = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }); m.customProgramCacheKey = () => 'wrecklight-sign';
  m.onBeforeCompile = (p) => {
    Object.assign(p.uniforms, s);
    p.vertexShader = p.vertexShader.replace('#include <common>', `#include <common>\n${PLACE} attribute float aSeed; varying vec3 vW;`).replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = vec2(uv.x, (uv.y + ${rows - 1}. - aSeed) / ${rows}.);`).replace('#include <project_vertex>', AT);
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON} varying vec3 vW;`).replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (hidden(vW, gl_FragCoord.xy)) discard;')
      .replace('#include <opaque_fragment>', 'outgoingLight = fog(gl_FrontFacing == (flip > 0.) ? outgoingLight * 2.1 : vec3(.012, .015, .016), length(vW.xz) * .7); \n#include <opaque_fragment>');
  };
  return m;
}

/**
 * The ground: roads, kerbs, pavements and junctions, with paint, puddles that reflect the street, and pools of light under the lamps.
 * `down` and `over_` hold where the streets along z and along x are, and `ways` which stretches are open to cars: red from each junction towards +z, green towards +x.
 * `at` is where the player is, so that the patterns stay put, and `head` the cosine and sine of the heading.
 */
export function ground(s: Shared, own: Record<string, THREE.IUniform>) {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, envMapIntensity: 1 }), half = `${MAP.half}.`;
  m.customProgramCacheKey = () => 'wrecklight-ground';
  m.onBeforeCompile = (c) => {
    Object.assign(c.uniforms, s, own);
    c.vertexShader = c.vertexShader.replace('#include <common>', `#include <common>\n${PLACE} varying vec3 vW;`).replace('#include <project_vertex>', 'vW = transformed; vec4 mvPosition = viewMatrix * vec4(place(transformed), 1.); gl_Position = projectionMatrix * mvPosition;');
    c.fragmentShader = c.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON} uniform sampler2D mirror; uniform vec3 edge, me; uniform vec2 screen; uniform vec2 at, head; uniform float heat, mirrored, down[${STREETS}], over_[${STREETS}]; uniform sampler2D ways; varying vec3 vW;
      float line(float d, float w) { float a = fwidth(d) * 1.2; return 1. - smoothstep(w, w + a, abs(d)); }`)
      .replace('#include <color_fragment>', `vec2 P = vW.xz + at; float near = smoothstep(120., 10., length(vW.xz)), dx = 1e4, dz = 1e4; int vi = 0, hi = 0, vl = 0, hl = 0;
        for (int i = 0; i < ${STREETS}; i++) { float d = vW.x - down[i], e = vW.z - over_[i]; if (abs(d) < abs(dx)) { dx = d; vi = i; } if (abs(e) < abs(dz)) { dz = e; hi = i; } if (d >= 0.) vl = i; if (e >= 0.) hl = i; }
        // Metres from the edge of the nearest street each way. A closed one counts as far off.
        float a = abs(dx) - ${half}, b = abs(dz) - ${half}, a1 = texelFetch(ways, ivec2(vi, hl), 0).r > .5 ? a : 99., b1 = texelFetch(ways, ivec2(vl, hi), 0).g > .5 ? b : 99.;
        // Metres onto the pavement, with rounded corners; below zero is road.
        float kerb = max(a, b) < 0. ? max(a, b) : 3. - length(max(3. - vec2(a1, b1), 0.)), walk = smoothstep(-.02, .02, kerb);
        // On the street it is nearest to: metres from its middle, from the junction's edge and middle, and along it. Then the same for the street lamps.
        bool upright = a < b; float cross_ = upright ? dx : dz, x = abs(cross_), off = upright ? b : a, mid_ = upright ? dz : dx, run = upright ? P.y : P.x, z = P.y;
        float first = upright ? over_[hl] : down[vl], full = (upright ? over_[min(hl + 1, ${STREETS - 1})] : down[min(vl + 1, ${STREETS - 1})]) - first, count = max(1., floor(full / ${MAP.lamps}.)), gap_ = full / count, t = (upright ? vW.z : vW.x) - first;
        vec4 broad = texture2D(noise, P / 24.), mid = texture2D(noise, P / 6.), fine = texture2D(noise, P / 1.5);
        float wet = smoothstep(.5, .66, broad.r + (mid.r - .5) * .25) * (1. - walk) + smoothstep(-.7, -.1, kerb) * (1. - walk) * .35, worn = smoothstep(.2, .5, mid.g), patch_ = smoothstep(.62, .64, texture2D(noise, P / 72.).g) * .012;
        vec3 tar = vec3(.062, .062, .064) + (fine.b - .5) * .035 + (mid.g - .5) * .016 - patch_; tar *= mix(1., .55, wet) * (1. - .25 * smoothstep(-.6, 0., kerb)); tar *= 1. - fine.a * .3 * near;
        // Paint: a broken line down the middle and between lanes, double yellow lines by the kerb, zebra crossings and stop lines at each junction.
        float open_ = smoothstep(5.4, 5.6, off), paint = line(x, .06) * step(.4, fract(run / 6.)) * open_ + line(x - 3.5, .05) * step(.66, fract(run / 9.)) * open_; paint += box2(vec2(cross_, off - 2.8), vec2(6.5, 1.35)) * smoothstep(-.06, .06, sin(cross_ * 5.236)) * step(kerb, 0.); paint += line(off - 5., .13) * step(x, 6.6) * step(0., cross_ * mid_ * (upright ? -1. : 1.)); paint *= step(0., off);
        float yellow = (line(kerb + .42, .045) + line(kerb + .62, .045)) * step(3., off) * near;
        tar = mix(tar, vec3(.62, .61, .57), clamp(paint, 0., 1.) * (.4 + .5 * worn)); tar = mix(tar, vec3(.62, .42, .05), clamp(yellow, 0., 1.) * (.35 + .5 * worn));
        // Paving, laid in staggered rows, with a pale kerbstone.
        vec2 slab = vec2(P.x / .9 + .5 * mod(floor(z / .6), 2.), z / .6), gap = abs(fract(slab) - .5), f = fwidth(slab); float joint = max(smoothstep(.5 - f.x * 1.2 - .015, .5, gap.x), smoothstep(.5 - f.y * 1.2 - .02, .5, gap.y)) * (1. - smoothstep(.15, .5, max(f.x, f.y)));
        vec3 stone = vec3(.25, .235, .21) * (.82 + .3 * dice(mod(floor(slab), vec2(800., 1200.))) * near + .15 * (1. - near)) * (.8 + .4 * mid.g); stone *= 1. - joint * .45; stone = mix(stone, vec3(.4, .385, .35) * (.8 + .3 * fine.g), smoothstep(.27, .25, kerb));
        stone *= .72 + .28 * smoothstep(5.6, 3.6, min(a1, b1));
        diffuseColor.rgb = mix(tar, stone, walk); diffuseColor.a = smoothstep(reach, reach * .82, length(vW.xz));`)
      .replace('float line(', 'float box2(vec2 p, vec2 b) { vec2 w = fwidth(p), q = smoothstep(b + w, b - w, abs(p)); return q.x * q.y; }\nfloat line(')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(.78 + fine.g * .15, .06 + mid.g * .06, wet), .82, walk);')
      .replace('#include <normal_fragment_maps>', `vec2 tilt = (vec2(mid.g, texture2D(noise, P / 6. + .013).g) - mid.g) * (1. - wet) * .4 * near; normal = normalize(normal + (viewMatrix * vec4(tilt.y, 0., -tilt.y * .7, 0.)).xyz);`)
      .replace('#include <emissivemap_fragment>', `float along = (t - clamp(floor(t / gap_ + .5), 1., max(1., count - 1.)) * gap_) / 5., over = (x - 5.6) / 3.8; totalEmissiveRadiance = diffuseColor.rgb * vec3(1., .74, .42) * exp(-along * along - over * over) * .5 * step(0., off);
        vec2 own = vec2(dot(vW.xz, vec2(head.x, -head.y)), dot(vW.xz, vec2(-head.y, -head.x))), ahead = own - vec2(0., 2.); totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .95, .85) * exp(-pow(ahead.x / (1.1 + max(0., ahead.y) * .16), 2.)) * smoothstep(0., 3., ahead.y) * exp(-max(0., ahead.y) * .07) * .8 / (1. + me.y);
        totalEmissiveRadiance += diffuseColor.rgb * indoors(vec3(vW.x, 0., vW.z)) * .5;
        vec2 under = vec2(own.x, own.y + 2.6); totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .5, .2) * 4. * heat * exp(-(under.x * under.x * .5 + under.y * under.y * .16));`)
      .replace('#include <aomap_fragment>', `float facing = max(0., dot(normal, normalize(vViewPosition))), shine = (.03 + .9 * pow(1. - facing, 4.)) * mix(.12, 1., wet) * mirrored * (1. - walk * .9); vec2 q = gl_FragCoord.xy / screen; q += tilt * .1 + (fine.gb - .5) * .006 * (1.2 - wet);
        // Damp asphalt smears reflections up and down, more so where it is rough.
        vec4 seen = vec4(0.); float smear = mix(.05, .01, wet); for (float i = 0.; i < 5.; i++) seen += texture2D(mirror, q + vec2(0., (i - 2. + speck(gl_FragCoord.xy)) * smear * .5), mix(2.6, .6, wet)); seen /= 5.;
        reflectedLight.indirectDiffuse *= .62; reflectedLight.indirectSpecular = reflectedLight.indirectSpecular * (1. - seen.a * mirrored * .9) * mix(.35, 1., wet) + min(seen.rgb, vec3(4.)) * shine;`)
      .replace('#include <opaque_fragment>', 'outgoingLight = fog(outgoingLight, length(vW.xz)); \n#include <opaque_fragment>');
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
      vertexShader: `${PLACE} attribute vec4 at, info; varying vec2 vUv; varying vec4 vInfo; varying float vZ; void main() { vUv = uv; vInfo = info; float a = info.y * 6.3 + info.x * (info.y - .5) * 2., c = cos(a), s = sin(a); vec4 p = viewMatrix * vec4(place((modelMatrix * vec4(at.xyz, 1.)).xyz), 1.); vZ = -p.z; p.xy += mat2(c, s, -s, c) * position.xy * at.w; gl_Position = projectionMatrix * p; }`,
      fragmentShader: `uniform sampler2D noise; uniform vec3 haze; varying vec2 vUv; varying vec4 vInfo; varying float vZ; void main() { float age = vInfo.x, d = 1. - length(vUv - .5) * 2.; if (d <= 0.) discard;
        vec2 q = vUv * .55 + vInfo.y * 7.3; float n = texture2D(noise, q + vec2(0., age * .12)).r * .65 + texture2D(noise, q * 2.3 - age * .1).g * .45; float body = d * 1.25 + (n - .55) * 1.7 - age * .75, a = smoothstep(.02, .42, body) * min(1., (1. - age) * 3.);
        float hot = clamp(vInfo.z * (1.15 - age * 2.1) + (body - .35) * .9 * step(.01, vInfo.z), 0., 1.) * step(.01, vInfo.z);
        vec3 fire = (vec3(.75, .13, .02) * hot + vec3(1., .42, .08) * hot * hot * .9 + vec3(1., .75, .4) * pow(hot, 6.) * 1.3) * a * (.12 + n * .75), smoke = (haze * .55 + vec3(.03) + vec3(.5, .16, .05) * hot) * (.55 + n * .8 + (vUv.y - .5) * .4);
        float solid_ = a * vInfo.w * smoothstep(2.5, 8., vZ); gl_FragColor = vec4(smoke * solid_ + fire, solid_ * (1. - hot * .15)); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; parent.add(this.mesh);
  }
  add(p: Partial<Flame> & { x: number; y: number; z: number }) { if (this.list.length < this.most) this.list.push({ vx: 0, vy: 0, vz: 0, size: 1, grow: 2, life: 1, age: 0, seed: Math.random(), heat: 1, thick: .7, ...p }); }
  step(dt: number) {
    const { list } = this; let n = 0;
    for (let i = list.length - 1; i >= 0; i--) { const p = list[i]; p.age += dt; if (p.age >= p.life) { list[i] = list[list.length - 1]; list.pop(); continue; } const k = Math.exp(-2.2 * dt); p.vx *= k; p.vy = p.vy * k + 1.6 * dt; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt; }
    for (const p of list) { this.at.array.set([p.x, p.y, p.z, p.size], n * 4); this.info.array.set([p.age / p.life, p.seed, p.heat, p.thick], n++ * 4); }
    for (const a of [this.at, this.info]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
    this.mesh.geometry.instanceCount = n; this.mesh.visible = n > 0;
  }
}

/** The flame behind each engine while it boosts. */
export function jet(s: Shared, heat: { value: number }, time: { value: number }) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, ...SHINE, side: THREE.DoubleSide, uniforms: { ...s, heat, time }, vertexShader: `${PLACE} varying float along; varying vec3 n, v; void main() { along = clamp(position.z, 0., 1.); vec4 w = modelMatrix * vec4(position, 1.); n = normalize(mat3(modelMatrix) * normal); v = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * vec4(place(w.xyz), 1.); }`,
    fragmentShader: `uniform sampler2D noise; uniform vec3 edge; uniform float heat, time; varying float along; varying vec3 n, v; void main() { float left = clamp(1. - along, 0., 1.), k = texture2D(noise, vec2(along * .3 - time * 2.3, n.x * .2)).g, rim = pow(abs(dot(n, v)), 1.6), a = pow(left, 1.7) * rim * (.5 + k); vec3 c = mix(edge * .7, mix(vec3(1., .36, .08), vec3(.6, .8, 1.), pow(left, 3.)) * 5.5, heat); gl_FragColor = vec4(c * a, 1.); }` });
}
