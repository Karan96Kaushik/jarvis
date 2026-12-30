import * as THREE from 'three';
import peopleUrl from './assets/people.bin?url';
import sheetUrl from './assets/people.webp?url';
import streetUrl from './assets/street.bin?url';
import leavesUrl from './assets/town/leaves.webp?url';
import { HOUSES } from './race';
import { house, tree, type House } from './town';

const TOWN = import.meta.glob<string>('./assets/town/*.bin', { query: '?url', import: 'default', eager: true });

/**
 * The downloaded models. `scripts/make-models.mjs` packs the cars, street objects and people into files that start with a table saying where everything is.
 * The buildings and trees are kept as they were published, only compressed; `town.ts` prepares them here. `public/credits/wrecklight.txt` says who made them all.
 */
type Mesh = { corners: number; triangles: number; low: [number, number, number]; size: number; place: number; way: number; index: number; look?: number; uv?: number; bone?: number };
type Look = [number, number, number, number, number, number, number];   // red, green, blue, paint, rough, metal, glow
export type Model = 'saloon' | 'suv' | 'taxi' | 'hero' | 'wheel' | 'bus' | 'lamp' | 'bin' | 'cone' | 'barrier' | 'stall' | 'table' | 'bench' | 'post' | 'shelf';
type Move = 'idle' | 'walk' | 'run' | 'fall' | 'lie';
type Street = { looks: Look[]; models: Record<Model, Mesh[]> };
/** `moves` gives the first row and the number of rows of each movement. `stride` is how many metres a full step, left and right, covers. */
type People = { bones: number; rows: number; moves: Record<Move, [number, number]>; people: { stride: { walk: number; run: number }; levels: Mesh[] }[]; frames: number };
type Pack<T> = { table: T; data: ArrayBuffer; at: number };

async function unzip(url: string) { const r = await fetch(url); if (!r.ok || !r.body) throw new Error(`${url} did not load (${r.status})`); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }
async function open<T>(url: string): Promise<Pack<T>> {
  const data = await unzip(url), n = new DataView(data).getUint32(0, true);
  return { table: JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, n))), data, at: 4 + n };
}

async function picture(url: string, small?: ImageBitmapOptions) { const r = await fetch(url); if (!r.ok) throw new Error(`${url} did not load (${r.status})`); return createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...small }); }
/** Every building and tree, at two levels of detail. */
async function town(light: boolean) {
  const files = await Promise.all([...HOUSES.map((h) => h.name), 'tree1', 'tree2'].map((n) => unzip(TOWN[`./assets/town/${n}.bin`]))), houses = {} as Record<House, Awaited<ReturnType<typeof house>>>, trees: THREE.BufferGeometry[][] = [];
  for (const [i, h] of HOUSES.entries()) houses[h.name] = await house(h.name, files[i], light); for (const f of files.slice(HOUSES.length)) trees.push(await tree(f, light)); return { houses, trees };
}

export class Kit {
  constructor(private street: Pack<Street>, private folk: Pack<People>, private picture: ImageBitmap, readonly town: { houses: Record<House, Awaited<ReturnType<typeof house>>>; trees: THREE.BufferGeometry[][] }, private foliage: ImageBitmap) {}
  private shape({ data, at }: Pack<unknown>, m: Mesh) {
    const g = new THREE.BufferGeometry(), from = new Uint16Array(data, at + m.place, m.corners * 3), place = Float32Array.from(from, (v, i) => v / 65535 * m.size + m.low[i % 3]);
    g.setAttribute('position', new THREE.BufferAttribute(place, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(data, at + m.way, m.corners * 3).slice(), 3, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(data, at + m.index, m.triangles * 3).slice(), 1)); return g;
  }
  /** A car or street object, with its colour and finish at every corner. `far` asks for the plainer one, where there is one. */
  model(name: Model, far = false) {
    const { table, data, at } = this.street, list = table.models[name], m = list[far ? list.length - 1 : 0], g = this.shape(this.street, m), look = new Uint8Array(data, at + m.look!, m.corners), colour = new Float32Array(m.corners * 3), mat = new Float32Array(m.corners * 4);
    look.forEach((l, i) => { const k = table.looks[l]; colour.set(k.slice(0, 3), i * 3); mat.set(k.slice(3), i * 4); });
    g.setAttribute('color', new THREE.BufferAttribute(colour, 3)); g.setAttribute('aMat', new THREE.BufferAttribute(mat, 4)); return g;
  }
  get crowd() { return this.folk.table; }
  /** One of the people, as they look close by (0), further off (1) or in the distance (2). `aBone` is the two bones each corner hangs from, and how much it follows the first, out of 255. */
  person(who: number, level: number) {
    const { data, at } = this.folk, m = this.folk.table.people[who].levels[level], g = this.shape(this.folk, m);
    g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(data, at + m.uv!, m.corners * 2).slice(), 2, true)); g.setAttribute('aBone', new THREE.BufferAttribute(new Uint8Array(data, at + m.bone!, m.corners * 4).slice(), 4)); return g;
  }
  /** Everyone's clothes and faces. */
  sheet() { const t = new THREE.Texture(this.picture); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t; }
  /** One spray of leaves. Only its outline is used. */
  leaves() { const t = new THREE.Texture(this.foliage); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t; }
  /** How every bone of every person moves: a row for each moment, and three dots for each bone. The graphics card blends between the rows. */
  frames() {
    const { table: { bones, rows, people, frames }, data, at } = this.folk, w = bones * 3, h = rows * people.length, t = new THREE.DataTexture(new Uint16Array(data, at + frames, w * h * 4), w, h, THREE.RGBAFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
  }
}

let kit: Promise<Kit> | null = null;
/** Fetches everything once, and keeps it. A failed try is forgotten, so opening the game again tries again. */
export function loadKit(small: boolean) {
  kit ??= Promise.all([open<Street>(streetUrl), open<People>(peopleUrl), picture(sheetUrl, small ? { resizeWidth: 1024, resizeHeight: 512, resizeQuality: 'high' } : {}), town(small), picture(leavesUrl)]).then((all) => new Kit(...all));
  kit.catch(() => { kit = null; }); return kit;
}
