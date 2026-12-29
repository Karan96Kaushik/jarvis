import * as THREE from 'three';

/**
 * Every wall and surface in the city, painted once at the start into two stacks of pictures. All buildings share one
 * material and all surfaces another, so a hundred kinds of building still cost a handful of draw calls.
 */
export const WALL = { stone: 0, balcony: 1, shutters: 2, brick: 3, arched: 4, shop: 5, arcade: 6, timber: 7, curtain: 8, ribbon: 9, fins: 10, piers: 11, terrace: 12, lobby: 13, mansard: 14, cafe: 15 };
export const SKIN = { plaster: 0, concrete: 1, ashlar: 2, tiles: 3, zinc: 4, gravel: 5, asphalt: 6, paving: 7, grass: 8, wood: 9, metal: 10, solar: 11, hedge: 12, soil: 13, paint: 14, gloss: 15 };

const rand = (seed: number) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
type G = CanvasRenderingContext2D;
/** Four drawings kept in step: colour, relief, glass (red) with the window's number (blue), and what ignores the wall's own colour. */
class Sheet {
  colour: G; relief: G; glass: G; own: G; r: () => number;
  constructor(readonly w: number, readonly h: number, seed: number) {
    const make = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true })!; };
    this.colour = make(); this.relief = make(); this.glass = make(); this.own = make(); this.r = rand(seed);
    this.rect(0, 0, w, h, '#e9e6e0', 128); this.glass.fillStyle = this.own.fillStyle = '#000'; this.glass.fillRect(0, 0, w, h); this.own.fillRect(0, 0, w, h);
  }
  /** `high` is the relief, 0 to 255, with the wall at 128. `own` keeps this colour whatever the building is painted. */
  rect(x: number, y: number, w: number, h: number, colour: string | CanvasGradient, high?: number, own = false) {
    this.colour.fillStyle = colour; this.colour.fillRect(x, y, w, h);
    if (high !== undefined) { this.relief.fillStyle = `rgb(${high},${high},${high})`; this.relief.fillRect(x, y, w, h); }
    this.own.fillStyle = own ? '#fff' : '#000'; this.own.fillRect(x, y, w, h);
  }
  shade(x: number, y: number, w: number, h: number, dark: number) { this.colour.fillStyle = `rgba(28,24,28,${dark})`; this.colour.fillRect(x, y, w, h); }
  /** A window: a deep reveal, a frame, glass with something behind it, and glazing bars. */
  window(x: number, y: number, w: number, h: number, id: number, o: { frame?: string; bars?: number; rails?: number; edge?: number; arch?: boolean; sill?: boolean } = {}) {
    const { frame = '#e8e4da', bars = 1, rails = 1, edge = 3, arch, sill = true } = o, { colour: c, glass: g, r } = this;
    this.rect(x - 2, y - 2, w + 4, h + 4, '#7d776f', 84); this.rect(x, y, w, h, frame, 96, true);
    const ix = x + edge, iy = y + edge, iw = w - edge * 2, ih = h - edge * 2, sky = c.createLinearGradient(0, iy, 0, iy + ih);
    sky.addColorStop(0, '#59666c'); sky.addColorStop(.45, '#333d42'); sky.addColorStop(1, '#20262a');
    this.rect(ix, iy, iw, ih, sky, 70, true); g.fillStyle = `rgb(255,0,${id * 16 + 8})`; g.fillRect(ix, iy, iw, ih);
    const k = r();   // curtains, a blind, or nothing
    if (k < .45) { c.fillStyle = '#b9ad9b9c'; c.fillRect(ix, iy, iw * .2, ih); c.fillRect(ix + iw * .8, iy, iw * .2, ih); } else if (k < .62) { c.fillStyle = '#c9c0b0a8'; c.fillRect(ix, iy, iw, ih * (.2 + r() * .35)); }
    this.shade(ix, iy, iw, 4, .4); this.shade(ix, iy, 3, ih, .22);
    const bar = (a: number, b: number, d: number, e: number) => { this.rect(a, b, d, e, frame, 100, true); g.fillStyle = '#000'; g.fillRect(a, b, d, e); };
    for (let i = 1; i <= bars; i++) bar(ix + iw * i / (bars + 1) - 1, iy, 2, ih);
    for (let i = 1; i <= rails; i++) bar(ix, iy + ih * i / (rails + 1) - 1, iw, 2);
    if (arch) for (const [t, fill] of [[c, '#e9e6e0'], [this.relief, '#808080'], [g, '#000'], [this.own, '#000']] as const) { t.fillStyle = fill; t.beginPath(); t.moveTo(x - 3, y - 3); t.lineTo(x + w + 3, y - 3); t.lineTo(x + w + 3, y + w / 2); t.arc(x + w / 2, y + w / 2, w / 2, 0, Math.PI, true); t.lineTo(x - 3, y + w / 2); t.fill(); }
    if (sill) { this.rect(x - 5, y + h, w + 10, 5, '#efece5', 190); this.shade(x - 5, y + h + 5, w + 10, 5, .28); }
  }
  /** Iron railings. */
  rail(x: number, y: number, w: number, h: number, gap = 6) { for (let i = 0; i <= w; i += gap) this.rect(x + i, y, 2, h, '#24262a', 205, true); this.rect(x, y, w, 3, '#1d1f22', 215, true); this.rect(x, y + h - 3, w, 3, '#1d1f22', 215, true); }
  courses(rows: number, long: number, line: string, own = false) {
    const rh = this.h / rows;
    for (let y = 0; y < rows; y++) for (let x = -1; x <= this.w / long; x++) {
      const at = x * long + (y % 2) * long / 2, v = 214 + Math.floor(this.r() * 34);
      this.rect(at, y * rh, long, rh, line, 108, own); this.rect(at + 1, y * rh + 1, long - 1.5, rh - 1.5, `rgb(${v},${v - 2},${v - 6})`, 124 + Math.floor(this.r() * 10));
    }
  }
  /** Weathering: fine grain and slow stains, so nothing is a flat colour. */
  finish(out: Uint8Array, info: Uint8Array, at: number, grain: number) {
    const { w, h, r } = this, n = w * h, c = this.colour.getImageData(0, 0, w, h).data, e = this.relief.getImageData(0, 0, w, h).data, g = this.glass.getImageData(0, 0, w, h).data, o = this.own.getImageData(0, 0, w, h).data;
    const coarse = Array.from({ length: 16 * 8 }, r), stain = (x: number, y: number) => { const u = x / w * 16, v = y / h * 8, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, q = (p: number, s: number) => coarse[(s % 8) * 16 + p % 16]; return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b; };
    for (let i = 0; i < n; i++) {
      const p = i * 4, y = h - 1 - Math.floor(i / w), q = (y * w + i % w) * 4 + at * n * 4, clean = g[p] > 128, k = clean ? 1 : 1 + (r() - .5) * grain + (stain(i % w, Math.floor(i / w)) - .5) * grain * 1.2;
      for (let j = 0; j < 3; j++) out[q + j] = Math.max(0, Math.min(255, c[p + j] * k));
      out[q + 3] = 255 - o[p]; info[q] = g[p]; info[q + 1] = Math.max(0, Math.min(255, e[p] + (clean ? 0 : (r() - .5) * grain * 60))); info[q + 2] = g[p + 2]; info[q + 3] = 255;
    }
  }
}

function walls(k: number): ((s: Sheet) => void)[] {
  const W = 512 * k, H = 192 * k, u = (v: number) => v * k, bays = (n: number, f: (x: number, i: number, w: number) => void) => { for (let i = 0; i < n; i++) f(W / n * i, i, W / n); };
  const band = (s: Sheet, y: number, h: number, c = '#f3f0e9') => { s.rect(0, u(y), W, u(h), c, 200); s.shade(0, u(y + h), W, u(5), .3); };
  const front = (s: Sheet, dark: string, awning?: string[]) => {
    s.courses(8, u(64), '#a8a299'); s.rect(u(10), u(26), W - u(20), H - u(26), dark, 150, true);
    bays(4, (x, i, w) => { const door = i === 2; s.window(x + u(16), u(50), w - u(30), door ? u(138) : u(106), i, { frame: dark, bars: door ? 1 : 2, rails: 0, sill: false }); if (!door) { s.rect(x + u(16), u(160), w - u(30), u(28), dark, 165, true); s.shade(x + u(22), u(166), w - u(42), u(16), .25); } });
    s.rect(u(10), u(26), W - u(20), u(18), dark, 185, true); s.colour.fillStyle = '#d9c79c'; for (let i = 0; i < 9; i++) s.colour.fillRect(W * .36 + i * u(15), u(31), u(4 + s.r() * 6), u(8));
    if (awning) bays(4, (x, i, w) => { if (i !== 2) for (let j = 0; j < 8; j++) s.rect(x + u(10) + j * (w - u(20)) / 8, u(44), (w - u(20)) / 8 + 1, u(30), awning[j % 2], 235, true); });
    if (awning) s.shade(u(10), u(74), W - u(20), u(12), .4);
  };
  return [
    (s) => { s.courses(8, u(64), '#b4ada1'); bays(4, (x, i, w) => { s.rect(x + w / 2 - u(29), u(20), u(58), u(146), '#f1eee6', 165); s.window(x + w / 2 - u(21), u(30), u(42), u(132), i, { rails: 3 }); s.rail(x + w / 2 - u(24), u(126), u(48), u(38)); }); band(s, 182, 10); band(s, 0, 5); },
    (s) => { s.courses(8, u(64), '#b4ada1'); bays(4, (x, i, w) => { s.rect(x + w / 2 - u(30), u(14), u(60), u(168), '#f1eee6', 170); s.window(x + w / 2 - u(22), u(26), u(44), u(160), i, { rails: 3, sill: false }); s.rect(x + w / 2 - u(32), u(12), u(64), u(8), '#f6f3ec', 215); }); s.rail(0, u(134), W, u(46)); s.rect(0, u(180), W, u(12), '#dcd6ca', 230); s.shade(0, u(168), W, u(12), .25); },
    (s) => { bays(3, (x, i, w) => { const c = x + w / 2; s.window(c - u(24), u(38), u(48), u(108), i, { rails: 2 }); for (const d of [-1, 1]) { const a = d < 0 ? c - u(54) : c + u(27); s.rect(a, u(36), u(27), u(112), i % 2 ? '#56675d' : '#5f6d62', 175, true); for (let y = 42; y < 144; y += 7) s.shade(a + u(3), u(y), u(21), u(2.5), .35); } }); band(s, 185, 7); },
    (s) => { s.courses(26, u(24), '#8f8a82'); bays(4, (x, i, w) => { const c = x + w / 2; s.rect(c - u(28), u(26), u(56), u(13), '#efeae0', 175, true); s.window(c - u(23), u(39), u(46), u(106), i, { bars: 2, rails: 3, frame: '#efece4' }); }); band(s, 186, 6, '#d9d3c6'); },
    (s) => { s.courses(26, u(24), '#8f8a82'); bays(3, (x, i, w) => { const c = x + w / 2; s.window(c - u(32), u(28), u(64), u(128), i, { bars: 3, rails: 3, arch: true, frame: '#2d3231' }); }); band(s, 184, 8, '#d0c8b9'); },
    (s) => front(s, '#2f3b37', ['#d8cfbe', '#7d3a32']),
    (s) => { s.courses(6, u(84), '#a39c90'); bays(4, (x, i, w) => s.window(x + u(20), u(30), w - u(40), u(162), i, { arch: true, bars: 1, rails: 1, frame: '#3a342e', sill: false })); band(s, 0, 9); },
    (s) => { s.rect(0, 0, W, H, '#dedbd4', 128); for (let x = 0; x < W; x += u(9)) { const v = 118 + s.r() * 34; if (Math.floor(x / (W / 4)) % 2) s.rect(x, 0, u(7), H, `rgb(${v + 22},${v - 12},${v - 44})`, 168, true); } bays(4, (x, i, w) => s.window(x + u(16), u(18), w - u(32), u(158), i, { frame: '#33312e', bars: i % 2, rails: 0, sill: false })); band(s, 184, 8, '#c8c5be'); },
    (s) => { bays(8, (x, i, w) => { s.window(x, u(4), w, u(146), i, { frame: '#5d6365', bars: 0, rails: 0, edge: 3, sill: false }); s.rect(x + 2, u(152), w - 4, u(38), '#4d585c', 110, true); }); },
    (s) => { s.rect(0, 0, W, H, '#e4e1da', 150); bays(6, (x, i, w) => s.window(x, u(40), w, u(98), i, { frame: '#3c4042', bars: 0, rails: 0, sill: false })); for (const x of [0, W / 2]) s.rect(x, 0, u(2), H, '#aaa69e', 90); band(s, 140, 8, '#ece9e2'); },
    (s) => { bays(10, (x, i, w) => { s.window(x, 0, w, u(178), i, { frame: '#4b5254', bars: 0, rails: 0, edge: 2, sill: false }); s.rect(x - u(3), 0, u(6), H, '#dcd8ce', 235); s.shade(x + u(3), 0, u(6), H, .3); }); s.rect(0, u(180), W, u(12), '#4a5051', 120, true); },
    (s) => { s.rect(0, 0, W, H, '#dcd7cc', 160); bays(5, (x, i, w) => { s.window(x + u(18), u(14), w - u(36), u(126), i, { frame: '#4a4038', bars: 1, rails: 0, sill: false }); s.rect(x + u(18), u(144), w - u(36), u(38), '#8d8172', 110, true); s.rect(x - u(5), 0, u(10), H, '#e9e5db', 220); s.shade(x + u(5), 0, u(9), H, .25); }); },
    (s) => { s.rect(0, 0, W, H, '#dfdcd5', 100); bays(4, (x, i, w) => { s.window(x + u(8), u(10), w - u(16), u(142), i, { frame: '#3b3d3d', bars: 2, rails: 0, sill: false }); if (i % 2 === 0) { s.colour.fillStyle = '#c7d2d2a0'; s.colour.fillRect(x, u(108), w, u(50)); s.rect(x, u(105), w, u(4), '#e4e2dc', 225); for (let j = 0; j < 14; j++) { const g = 78 + s.r() * 34; s.rect(x + s.r() * (w - u(16)), u(92 + s.r() * 14), u(12), u(12), `rgb(${g * .82},${g},${g * .6})`, 220, true); } } }); s.rect(0, u(160), W, u(32), '#efece5', 230); s.shade(0, u(188), W, u(4), .3); },
    (s) => { s.rect(0, 0, W, H, '#cfcac0', 170); bays(4, (x, i, w) => s.window(x + u(9), u(22), w - u(18), u(170), i, { frame: '#2f3233', bars: 1, rails: 0, sill: false })); s.rect(0, 0, W, u(20), '#d8d3c8', 225); s.shade(0, u(20), W, u(12), .4); },
    (s) => { for (let x = 0; x < W; x += u(21)) { const v = 92 + s.r() * 14; s.rect(x, 0, u(21), H, `rgb(${v},${v + 5},${v + 9})`, 120, true); s.rect(x, 0, u(2), H, '#7d8488', 170, true); } bays(3, (x, i, w) => { const c = x + w / 2; s.rect(c - u(34), u(40), u(68), u(140), '#e6e1d6', 215); s.window(c - u(23), u(58), u(46), u(112), i, { rails: 2 }); s.rect(c - u(38), u(34), u(76), u(10), '#a3a9ab', 235, true); }); },
    (s) => front(s, '#4a3a2c', ['#4c5f50', '#d9d2c2']),
  ];
}
function skins(k: number): ((s: Sheet) => void)[] {
  const N = 256 * k, u = (v: number) => v * k, flecks = (s: Sheet, n: number, size: number, f: () => [string, number]) => { for (let i = 0; i < n; i++) { const [c, h] = f(), x = s.r() * N, y = s.r() * N, d = u(size * (.5 + s.r())); s.rect(x, y, d, d, c, h); if (x + d > N) s.rect(x - N, y, d, d, c, h); } }, grey = (v: number) => `rgb(${v},${v},${v})`;
  return [
    () => {}, (s) => { s.rect(0, 0, N, N, '#d9d6cf', 128); for (const a of [0, N / 2]) { s.rect(a, 0, u(2), N, '#a7a39b', 80); s.rect(0, a, N, u(2), '#a7a39b', 80); } flecks(s, 60, 3, () => ['#c4c0b8', 116]); },
    (s) => s.courses(8, u(64), '#a29b8f'),
    (s) => { for (let y = 0; y < 20; y++) for (let x = 0; x < 25; x++) { const v = 186 + s.r() * 66; s.rect(x * N / 25, y * N / 20, N / 25 + 1, N / 20 + 1, grey(v), 150); s.shade(x * N / 25, y * N / 20, u(2), N / 20, .2); s.rect(x * N / 25, y * N / 20 + N / 20 - u(2), N / 25 + 1, u(2), grey(v * .72), 95); } },
    (s) => { for (let x = 0; x < 12; x++) { s.rect(x * N / 12, 0, N / 12 + 1, N, grey(205 + s.r() * 22), 122); s.rect(x * N / 12, 0, u(3), N, '#f0f0f0', 205); s.shade(x * N / 12 + u(3), 0, u(3), N, .3); } },
    (s) => flecks(s, 6500, 2, () => { const v = 150 + s.r() * 90; return [grey(v), 100 + s.r() * 70]; }),
    (s) => { s.rect(0, 0, N, N, '#dcdcdc', 128); flecks(s, 3200, 2, () => { const v = 180 + s.r() * 70; return [grey(v), 118 + s.r() * 26]; }); for (let i = 0; i < 3; i++) s.shade(s.r() * N * .7, s.r() * N * .7, u(60), u(38), .1); },
    (s) => { for (let y = 0; y < 14; y++) for (let x = 0; x < 9; x++) { const v = 205 + s.r() * 40; s.rect((x + (y % 2) / 2) * N / 9 - N / 18, y * N / 14, N / 9, N / 14, '#9b968d', 98); s.rect((x + (y % 2) / 2) * N / 9 - N / 18 + 1, y * N / 14 + 1, N / 9 - 2, N / 14 - 2, grey(v), 130); } },
    (s) => flecks(s, 5200, 3, () => { const v = 165 + s.r() * 88; return [`rgb(${v},${v},${v * .86})`, 90 + s.r() * 90]; }),
    (s) => { for (let x = 0; x < 14; x++) { const v = 190 + s.r() * 50; s.rect(x * N / 14, 0, N / 14, N, grey(v), 130); s.rect(x * N / 14, 0, u(2), N, '#6f6a62', 80); } },
    (s) => s.rect(0, 0, N, N, '#e4e4e4', 128),
    (s) => { for (let y = 0; y < 4; y++) for (let x = 0; x < 3; x++) { s.rect(x * N / 3, y * N / 4, N / 3, N / 4, '#c9cccf', 150, true); s.rect(x * N / 3 + 3, y * N / 4 + 3, N / 3 - 6, N / 4 - 6, '#1d2733', 128, true); for (let i = 1; i < 6; i++) s.rect(x * N / 3 + i * N / 18, y * N / 4 + 3, 1, N / 4 - 6, '#41505f', 128, true); } },
    (s) => flecks(s, 4200, 6, () => { const v = 120 + s.r() * 130; return [`rgb(${v},${v},${v * .8})`, 50 + s.r() * 190]; }),
    (s) => { for (let y = 0; y < 12; y++) { const v = 165 + s.r() * 60; for (let x = 0; x < 12; x++) s.rect(x * N / 12, y * N / 12 + s.r() * u(12), N / 12 + 1, N / 12 + u(3), grey(v + s.r() * 26), 70 + s.r() * 130); } flecks(s, 260, 9, () => [grey(150 + s.r() * 90), 190]); },
    (s) => { s.rect(0, 0, N, N, '#f2f0ea', 128); flecks(s, 240, 4, () => ['#c9c6be', 126]); }, (s) => s.rect(0, 0, N, N, '#f0f0f0', 128),
  ];
}
function stack(paint: ((s: Sheet) => void)[], w: number, h: number, grain: number) {
  const size = w * h * 4 * paint.length, colour = new Uint8Array(size), info = new Uint8Array(size);
  paint.forEach((f, i) => { const s = new Sheet(w, h, 71 + i * 37); f(s); s.finish(colour, info, i, i >= 14 && w === h ? .04 : grain); });
  const make = (data: Uint8Array, srgb: boolean) => { const t = new THREE.DataArrayTexture(data, w, h, paint.length); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };
  return { colour: make(colour, true), info: make(info, false) };
}

/** What every surface knows about the city around it: how shut in it is, and how much street light reaches it. */
export const MAP = 3;   // samples across a plot
/** `bounce` is sunlight already reflected once off streets, lawns and walls, baked whenever the city or the sun changes. `sunUp` is how strong that sun is. */
export type Shared = { night: { value: number }; around: { value: THREE.DataTexture }; across: number; bounce: { value: THREE.DataTexture }; sunUp: { value: THREE.Color }; time: { value: number } };

const VERTEX = `attribute float aSeed; varying float vSeed; varying vec3 vWorld; varying vec2 vAt; varying vec3 vFace;`;
const COMMON = `uniform highp sampler2DArray skin, relief; uniform sampler2D around, bounce; uniform vec3 sunUp; uniform float night; varying float vSeed; varying vec3 vWorld; varying vec2 vAt; varying vec3 vFace; vec4 info; float shut; float street; float wear; vec3 lit;
  float dice(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float cloudy(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(dice(i), dice(i + vec2(1., 0.)), f.x), mix(dice(i + vec2(0., 1.)), dice(i + vec2(1., 1.)), f.x), f.y); }
  vec3 dent(vec3 p, vec3 n, float h) { vec3 a = dFdx(p), b = dFdy(p), r = cross(b, n), s = cross(n, a); float d = dot(a, r); vec3 g = sign(d) * (dFdx(h) * r + dFdy(h) * s); return normalize(abs(d) * n - g); }`;

function material(kind: 'wall' | 'skin', maps: { colour: THREE.DataArrayTexture; info: THREE.DataArrayTexture }, shared: Shared) {
  const m = new THREE.MeshStandardMaterial({ roughness: .9, metalness: 0 }), wall = kind === 'wall';
  m.customProgramCacheKey = () => `palmstead-${kind}`;   // or three.js would give both the same shader
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { skin: { value: maps.colour }, relief: { value: maps.info }, around: shared.around, night: shared.night, bounce: shared.bounce, sunUp: shared.sunUp });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX}`).replace('#include <begin_vertex>', `#include <begin_vertex>
      vSeed = aSeed; vFace = normal; vec4 wp = vec4(transformed, 1.); vec3 big = vec3(1.);
      #ifdef USE_INSTANCING
        wp = instanceMatrix * wp; big = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      #endif
      vWorld = (modelMatrix * wp).xyz; vec3 q = position * big, f = abs(normal);
      vAt = ${wall ? 'uv' : 'f.y > .45 ? q.xz : f.x > f.z ? q.zy : q.xy'};`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON}`)
      .replace('#include <color_fragment>', `
        float layer = floor(vSeed + .001); vec4 paint = texture(skin, vec3(vAt, layer)); info = texture(relief, vec3(vAt, layer));
        ${wall ? 'if (abs(vFace.y) > .9) { paint = vec4(.72, .7, .67, 1.); info = vec4(0., .5, 0., 1.); }' : ''}
        diffuseColor.rgb = paint.rgb * mix(vec3(1.), vColor.rgb, paint.a);
        vec2 where = vWorld.xz / ${shared.across.toFixed(1)} + .5; vec4 near = texture2D(around, where);
        shut = clamp(1. - max(0., near.r * 12. - max(vWorld.y, 0.)) * .17, .34, 1.); if (vWorld.y < -.05) shut = 1.;
        street = near.g * exp(-max(vWorld.y, 0.) * 1.9) * step(-.3, vWorld.y);
        // Weathering that belongs to the place, not the picture, so no two copies of a wall match: patches, and grime near the ground.
        wear = cloudy(vWorld.xz * 1.9 + vWorld.y * vec2(.7, 1.3)) * .65 + cloudy(vWorld.xz * 6.1 - vWorld.y * 2.3) * .35;
        diffuseColor.rgb *= ${wall ? 'mix(1., .84 + wear * .24, 1. - info.r) * mix(.8, 1., smoothstep(.0, .2 + wear * .16, vWorld.y))' : '.88 + wear * .2'};
        lit = texture2D(bounce, where).rgb * sunUp * (abs(vFace.y) > .7 ? (vFace.y > 0. ? .3 : 1.) : .75) * exp(-max(vWorld.y, 0.) * .75) * smoothstep(-6., 0., vWorld.y);`)
      .replace('#include <roughnessmap_fragment>', wall ? 'float roughnessFactor = mix(.8 + wear * .18, .12 + wear * .14, info.r);' : `float roughnessFactor = layer == ${SKIN.asphalt}. ? .96 - .4 * smoothstep(.56, .8, wear) : layer == ${SKIN.gloss}. ? .28 : layer == ${SKIN.solar}. ? .25 : layer == ${SKIN.zinc}. || layer == ${SKIN.metal}. ? .52 : .93;`)
      .replace('#include <metalnessmap_fragment>', wall ? 'float metalnessFactor = info.r * .35;' : `float metalnessFactor = layer == ${SKIN.zinc}. ? .35 : layer == ${SKIN.metal}. ? .4 : 0.;`)
      .replace('#include <normal_fragment_maps>', `float fine = 1. - smoothstep(.004, .03, length(fwidth(vAt))); if (fine > 0.) normal = dent(-vViewPosition, normal, info.g * ${wall ? '.034' : '.014'} * fine);`)
      .replace('#include <emissivemap_fragment>', `
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .66, .36) * street * night * 1.5;
        ${wall ? `if (info.r > .02) { vec2 side = floor(vFace.xz * 1.4 + .5); float pane = floor(info.b * 16.), d = dice(vec2(vSeed * 7.13 + side.x * 3.1, pane + side.y * 5.7)); bool open_ = layer == ${WALL.shop}. || layer == ${WALL.cafe}. || layer == ${WALL.lobby}.;
          float on = open_ ? smoothstep(.12, .75, night) : step(1. - night * night * .36, d); vec3 lamp = mix(vec3(1., .42, .13), vec3(1., .64, .33), fract(d * 17.));
          totalEmissiveRadiance += info.r * on * lamp * (.16 + .42 * fract(d * 31.)) * (.5 + paint.r * 1.5) * (open_ ? 1.2 : 1.); }` : ''}`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= shut; reflectedLight.indirectDiffuse += lit * diffuseColor.rgb; reflectedLight.indirectSpecular *= shut; reflectedLight.directDiffuse *= .8 + .2 * shut;')
      // The underside of the island sinks into the air below it.
      .replace('#include <fog_fragment>', '#include <fog_fragment>\n#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(-1.5, -11., vWorld.y) * .5);\n#endif');
  };
  return m;
}
export function palette(shared: Shared, fine: boolean) {
  const k = fine ? 1 : .5, wall = stack(walls(k), 512 * k, 192 * k, .1), skin = stack(skins(k), 256 * k, 256 * k, .12);
  return { wall: material('wall', wall, shared), skin: material('skin', skin, shared), dispose: () => [wall, skin].forEach((t) => { t.colour.dispose(); t.info.dispose(); }) };
}

/** Leaves: a picture of a spray of leaves, and crowns built from many of them that catch the light like one round mass. */
export function leaves(shared: Shared) {
  const n = 256, c = document.createElement('canvas'), r = rand(9); c.width = c.height = n;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 150; i++) { const a = r() * 6.3, d = Math.sqrt(r()) * 104, v = 150 + r() * 100; g.save(); g.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); g.rotate(r() * 6.3); g.fillStyle = `rgb(${v},${v},${v * .82})`; g.beginPath(); g.ellipse(0, 0, 13, 6.5, 0, 0, 6.3); g.fill(); g.restore(); }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: .42, side: THREE.DoubleSide, roughness: .95, vertexColors: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { around: shared.around, night: shared.night, time: shared.time, bounce: shared.bounce, sunUp: shared.sunUp });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float time; varying vec3 vWorld;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 wp = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\nwp = instanceMatrix * wp;\n#endif\nvWorld = wp.xyz;\n// Wind: gusts cross the island, and leaves move more towards the top and the outside.\nfloat gust = .5 + .5 * sin(time * .5 + vWorld.x * .22 + vWorld.z * .13); transformed.xz += vec2(sin(time * 1.7 + vWorld.x * 2.1 + vWorld.z), cos(time * 1.4 + vWorld.z * 2.3)) * (.012 + .04 * gust) * (position.y + .5) + sin(time * 5. + position.yx * 23.) * .008 * gust;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D around, bounce; uniform vec3 sunUp; uniform float night; varying vec3 vWorld;')
      // Both sides of a leaf are lit as part of the crown, not as separate cards.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
      .replace('#include <emissivemap_fragment>', `vec4 near = texture2D(around, vWorld.xz / ${shared.across.toFixed(1)} + .5); totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .7, .4) * near.g * night * .8 * exp(-vWorld.y * 1.4);`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= clamp(1. - max(0., near.r * 12. - vWorld.y) * .14, .4, 1.);\nreflectedLight.indirectDiffuse += texture2D(bounce, vWorld.xz / ACROSS + .5).rgb * sunUp * diffuseColor.rgb * .6 * exp(-max(vWorld.y, 0.) * .75);'.replace('ACROSS', shared.across.toFixed(1)));
  };
  return m;
}
/** `fir` stacks the sprays into a cone; otherwise they fill a rounded, uneven crown. */
export function crown(fir: boolean, cards: number) {
  const r = rand(fir ? 5 : 3), at: number[] = [], uv: number[] = [], normal: number[] = [], colour: number[] = [], index: number[] = [], q = new THREE.Quaternion(), v = new THREE.Vector3(), e = new THREE.Euler();
  for (let i = 0; i < cards; i++) {
    const t = (i + .5) / cards, a = i * 2.399, y = fir ? t - .5 : (1 - 2 * t) * .4, wide = fir ? (1 - t) * .42 : Math.sqrt(1 - (y / .43) ** 2) * (.27 + r() * .1), size = fir ? .2 + (1 - t) * .24 : .32 + r() * .14;
    const cx = Math.cos(a) * wide, cz = Math.sin(a) * wide, base = at.length / 3;
    q.setFromEuler(e.set((r() - .5) * 1.5 - (fir ? .9 : 0), a + (r() - .5), (r() - .5) * 1.5));
    for (const [x, z] of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]]) {
      v.set(x * size, z * size, 0).applyQuaternion(q); at.push(cx + v.x, y + v.y, cz + v.z); uv.push(x + .5, z + .5);
      v.add(new THREE.Vector3(cx, (y + .1) * (fir ? .5 : 1), cz)).normalize(); normal.push(v.x, v.y, v.z);
      const c = .52 + .48 * Math.min(1, Math.max(0, (y + .5) * .9 + wide * .5)); colour.push(c, c, c);
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry(); g.setIndex(index);
  for (const [name, list, n] of [['position', at, 3], ['uv', uv, 2], ['normal', normal, 3], ['color', colour, 3]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
  return g;
}
