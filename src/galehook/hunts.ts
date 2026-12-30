import type { Breed } from './beasts.ts';

/** Galehook's hunts: who is out, where, and the words. No screen code. */
export type Sky = 'dusk' | 'mist' | 'night' | 'storm';
export type Hunt = { name: string; sky: Sky; who: Breed[]; task: string; before: string; after: string; /** Seconds for three, two and one lights. */ par: [number, number] };
export const HUNTS: Hunt[] = [
  { name: 'Long Meg', sky: 'dusk', who: ['stilt'], par: [60, 110], task: 'Pull three bolts, then take the lamp',
    before: 'Last night every lighthouse on the coast stood up and walked off into the cloud sea. Long Meg has not gone far.', after: 'Meg folds up her legs and goes back to sleep. One lamp home.' },
  { name: 'The Harbour Pair', sky: 'mist', who: ['scuttle', 'scuttle'], par: [120, 200], task: 'Their shutters open only when they shine. Draw the beam, then strike',
    before: 'Two squat harbour lights, never seen apart. They keep their bolts shuttered until they shine.', after: 'The pair settle down side by side, lamps out, still bickering.' },
  { name: 'The Long String', sky: 'night', who: ['string', 'stilt'], par: [130, 220], task: 'Ride the flying buoys and mind the flares behind them',
    before: 'The channel buoys have slipped their moorings and learned to fly. They will tow you, if you can hold on.', after: 'One by one the buoys drop back to the water and start to ring.' },
  { name: 'Old Toller', sky: 'storm', who: ['toller'], par: [150, 260], task: 'Four bolts in the knees, three in the tower. Hold a line when the bell tolls',
    before: 'The oldest light of all, and the one that woke the rest. When its bell tolls, be holding on to something.', after: 'Old Toller looks at the sea for a while, then sits.' },
];
export const ENDING = 'Every lamp is lit and every light is where the charts say it should be. For now.';
/** An all-night watch: who walks out in each wave. */
export function wave(n: number): Breed[] {
  if (n % 5 === 0) return ['toller'];
  return ([['stilt'], ['scuttle', 'stilt'], ['string'], ['stilt', 'scuttle', 'stilt']] as Breed[][])[(n - 1) % 5].concat(n > 5 ? ['stilt'] : []);
}
/** One to three lights for a time. */
export const lights = (h: Hunt, seconds: number) => (seconds <= h.par[0] ? 3 : seconds <= h.par[1] ? 2 : 1);

const KEY = 'galehook.saved.v1';
export type Saved = { won: number; times: (number | null)[]; lamps: number };
export function load(): Saved {
  const none: Saved = { won: 0, times: HUNTS.map(() => null), lamps: 0 };
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (!s) return none; const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 0); return { won: Math.min(HUNTS.length, Math.floor(n(s.won))), times: HUNTS.map((_, i) => n(s.times?.[i]) || null), lamps: Math.floor(n(s.lamps)) }; } catch { return none; }
}
const save = (s: Saved) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private window */ } };
export function saveWin(n: number, seconds: number): Saved { const s = load(); s.won = Math.max(s.won, n + 1); s.times[n] = Math.min(s.times[n] ?? Infinity, seconds); save(s); return s; }
export function saveLamps(n: number): Saved { const s = load(); if (n > s.lamps) { s.lamps = n; save(s); } return s; }
