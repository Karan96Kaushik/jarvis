import type { Breed } from './fight';

/** The campaign: where each stand is made, who comes, and what ends it. No screen code. */
export type Place = 'harbour' | 'flats' | 'cinder' | 'ice';
export type Goal = { kind: 'fell' } | { kind: 'plates'; n: number } | { kind: 'hold'; n: number } | { kind: 'boss' };
export type Level = {
  name: string; place: Place; goal: Goal; /** What to do, in a few words. */ task: string; /** Said before and after. */ before: string; after: string;
  /** Each wave in turn. Goals other than felling everyone go round again until they are met. */
  waves: [Breed | 'pup', number][][];
};
export const LEVELS: Level[] = [
  { name: 'Low Water', place: 'harbour', goal: { kind: 'fell' }, task: 'Fell everyone who comes ashore',
    before: 'The tide has gone out further than it should. Something is walking in.', after: 'The harbour is still here. Most of it.',
    waves: [[['wader', 2]], [['wader', 2], ['pup', 2]], [['wader', 2], ['slinger', 1], ['pup', 2]]] },
  { name: 'The Salt Road', place: 'flats', goal: { kind: 'plates', n: 4 }, task: 'Break four coral plates',
    before: 'Reefbacks are crossing the flats. Their plates are hard, but not as hard as a house.', after: 'Broken coral, all the way to the sea.',
    waves: [[['reefback', 1], ['wader', 1]], [['reefback', 2], ['pup', 2]], [['reefback', 2], ['slinger', 1]]] },
  { name: 'Cinder Strand', place: 'cinder', goal: { kind: 'hold', n: 90 }, task: 'Hold out for ninety seconds',
    before: 'They have found the black beach. Hold it until the tide turns.', after: 'The tide has turned, and they went with it.',
    waves: [[['wader', 2], ['pup', 2]], [['slinger', 2], ['wader', 1]], [['reefback', 1], ['wader', 2], ['pup', 3]]] },
  { name: 'The White Bay', place: 'ice', goal: { kind: 'boss' }, task: 'Bring down Old Fathom',
    before: 'The ice is cracking from below. The oldest of them has got up to see what you are.', after: 'Old Fathom lies down in the bay, and the snow begins to cover it.',
    waves: [[['wader', 2], ['pup', 2]], [['fathom', 1]]] },
];
export const ENDING = 'By morning there is a new island in the bay. Birds have found it already. You sit down on the hill, and grass starts to grow on your hands.';

const KEY = 'heavyhand.levels.v1';
/** How many levels have been won, kept in this browser. */
export function loadWon(): number { try { const n = Math.floor(Number(localStorage.getItem(KEY))); return n > 0 ? Math.min(n, LEVELS.length) : 0; } catch { return 0; } }
export function saveWon(n: number) { try { if (n > loadWon()) localStorage.setItem(KEY, String(n)); } catch { /* private window */ } }
