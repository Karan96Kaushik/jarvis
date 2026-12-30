import * as THREE from 'three';
import type { Sky } from './hunts';

/** Galehook's skies and its sea of cloud. Colours are chosen for each hunt. */
export type Look = { high: string; low: string; haze: string; crest: string; deep: string; sun: string; power: number; at: [number, number, number]; fill: string; soft: number; thick: number; stars: number; rock: string };
export const LOOKS: Record<Sky, Look> = {
  dusk: { high: '#2f4687', low: '#ffa070', haze: '#e79b86', crest: '#ffdcc0', deep: '#7c659c', sun: '#ffc48c', power: 3.6, at: [-.62, .3, .72], fill: '#7f8fd8', soft: .95, thick: .0043, stars: .25, rock: '#ffffff' },
  mist: { high: '#5fa3a8', low: '#eef3d8', haze: '#bcd9cf', crest: '#fbfff0', deep: '#6fa3a6', sun: '#fff3cf', power: 3.4, at: [.5, .6, .6], fill: '#a9d6d6', soft: 1.05, thick: .0062, stars: 0, rock: '#e6f2ea' },
  night: { high: '#060a22', low: '#23466f', haze: '#1f3b5c', crest: '#6d92c0', deep: '#101e3c', sun: '#a9c8ff', power: 2.1, at: [.45, .62, -.6], fill: '#38568c', soft: .8, thick: .004, stars: 1, rock: '#c4d2f0' },
  storm: { high: '#18262c', low: '#c0a44e', haze: '#6c735b', crest: '#aeb08c', deep: '#2b383d', sun: '#ffdf8e', power: 2.9, at: [-.7, .26, -.55], fill: '#5d7f80', soft: .75, thick: .0058, stars: 0, rock: '#dde2d2' },
};
export type Air = Record<'high' | 'low' | 'haze' | 'crest' | 'deep' | 'sun', { value: THREE.Color }> & { way: { value: THREE.Vector3 }; stars: { value: number }; time: { value: number }; flash: { value: number } };
export const air = (): Air => ({ high: { value: new THREE.Color() }, low: { value: new THREE.Color() }, haze: { value: new THREE.Color() }, crest: { value: new THREE.Color() }, deep: { value: new THREE.Color() }, sun: { value: new THREE.Color() }, way: { value: new THREE.Vector3(0, 1, 0) }, stars: { value: 0 }, time: { value: 0 }, flash: { value: 0 } });

const NOISE = `float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y); }
  float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += noise(p) * a; p = p * 2.03 + 17.1; a *= .5; } return s; }`;

export function sky(a: Air) {
  return new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: a,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec3 high, low, haze, sun, way; uniform float stars, time, flash; varying vec3 vDir; ${NOISE}
      void main() { vec3 d = normalize(vDir); float up = max(d.y, 0.), s = max(dot(d, way), 0.);
        vec3 c = mix(low, high, smoothstep(0., .62, up)); c = mix(haze, c, smoothstep(-.02, .16, d.y)); c += sun * (pow(s, 9.) * .22 + pow(s, 90.) * .5 + smoothstep(.9985, .9992, s) * 5.);
        // Long brushed bands of high cloud, brighter towards the sun.
        vec2 q = d.xz / (up + .16); float b = fbm(vec2(q.x * .8 + q.y * .5, q.y * 2.6 - q.x) + time * .008); b = smoothstep(.5, .78, b) * smoothstep(.03, .2, d.y) * (1. - smoothstep(.55, .95, d.y)); c = mix(c, mix(haze, sun, .35 + s * .5), b * .55);
        if (stars > 0.) { vec2 g = vec2(atan(d.z, d.x) * 60., d.y * 80.), i = floor(g); float h = hash(i); c += step(.975, h) * smoothstep(.32, 0., length(fract(g) - .5)) * stars * smoothstep(.12, .5, d.y) * (.6 + .4 * sin(time * 2. + h * 90.)) * 1.6; }
        gl_FragColor = vec4(c + flash * vec3(.8, .9, 1.) * (.3 + b), 1.); }` });
}

/** The sea of cloud. It rolls, catches the sun along its crests, and darkens under you so you can judge your height. */
export function sea(a: Air, me: { value: THREE.Vector3 }, lamp: { value: THREE.Vector4 }) {
  return new THREE.ShaderMaterial({ uniforms: { ...a, me, lamp }, fog: false,
    vertexShader: `uniform float time; varying vec3 vAt; varying float vHigh; ${NOISE}
      float swell(vec2 p) { return fbm(p * .021 + time * .012) * 15. + fbm(p * .07 - time * .02) * 3.6; }
      void main() { vec4 w = modelMatrix * vec4(position, 1.); vHigh = swell(w.xz); w.y += vHigh - 12.5; vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 crest, deep, haze, sun, way, me; uniform vec4 lamp; uniform float time, flash; varying vec3 vAt; varying float vHigh; ${NOISE}
      void main() { vec2 p = vAt.xz; float t = time * .02, n = fbm(p * .09 + t), e = 1.4; vec2 w = normalize(way.xz + .0001);
        float lit = clamp((n - fbm((p + w * e * 3.) * .09 + t)) * 3.2 + .5, 0., 1.), h = clamp((vHigh - 5.) / 9. + (n - .5) * .7, 0., 1.);
        vec3 c = mix(deep, crest, h * .72 + lit * .28); c = mix(c, sun, pow(lit * h, 3.) * .45);
        float under = length(p - me.xz), size = 2.2 + me.y * .1; c *= 1. - .5 * smoothstep(size, size * .3, under) * clamp(1. - me.y / 90., .15, 1.);
        c += lamp.w * vec3(1., .72, .35) * exp(-dot(p - lamp.xz, p - lamp.xz) * .0035) * .7;
        float far = length(vAt - cameraPosition), f = 1. - exp(-pow(far * .0052, 1.6)); gl_FragColor = vec4(mix(c, haze, f) + flash * vec3(.35, .4, .45) * h, 1.); }` });
}

/** Light you can see in the air: strongest along the middle, fading along its length. `hot` is how solid it looks. */
export function shaft() {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { tone: { value: new THREE.Color('#ffd994') }, hot: { value: .2 }, tail: { value: 1 } },
    vertexShader: 'varying float vAlong; varying vec3 vN, vE; void main() { vAlong = position.y; vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vE = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform vec3 tone; uniform float hot, tail; varying float vAlong; varying vec3 vN, vE; void main() { float edge = pow(abs(dot(normalize(vN), normalize(vE))), 1.6), a = edge * hot * mix(1., pow(clamp(1. - vAlong, 0., 1.), 1.5), tail); gl_FragColor = vec4(tone * (1. + hot * 1.6), a); }' });
}
/** A ring that fills as a bolt works loose. */
export function dial() {
  return new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, uniforms: { fill: { value: 0 }, tone: { value: new THREE.Color('#fff') }, thin: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float fill, thin; uniform vec3 tone; varying vec2 vP; void main() { float r = length(vP) * 2., e = fwidth(r) * 1.5, wide = mix(.2, .07, thin), ring = smoothstep(1. - wide - e, 1. - wide, r) * smoothstep(1., 1. - e, r); float a = atan(vP.x, vP.y) / 6.28318; a = a < 0. ? a + 1. : a;
      float on = step(a, fill); gl_FragColor = vec4(mix(vec3(.05, .07, .1), tone * 1.7, on), ring * mix(.55, 1., on)); if (gl_FragColor.a < .01) discard; }` });
}
