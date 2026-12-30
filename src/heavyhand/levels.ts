import type { Breed } from './fight';

/** The Attack on Titan campaign: canonical battles along the Walls, who breaches them, and what wins each stand. No screen code. */
export type Place = 'trost' | 'plains' | 'shiganshina' | 'colossal';
export type Goal = { kind: 'fell' } | { kind: 'plates'; n: number } | { kind: 'hold'; n: number } | { kind: 'boss' };
export type Level = {
  name: string; place: Place; goal: Goal; /** What to do, in a few words. */ task: string; /** Said before and after. */ before: string; after: string;
  /** Each wave in turn. Goals other than felling everyone cycle until they are met. */
  waves: [Breed | 'abnormal', number][][];
};
export const LEVELS: Level[] = [
  { name: 'Battle of Trost', place: 'trost', goal: { kind: 'fell' }, task: 'Slay every Titan breaching Wall Rose',
    before: 'The outer gate of Trost has fallen. Stand as the Attack Titan and hold the cobbled avenue.',
    after: 'The street is clear. You hoist the great Trost boulder on your shoulders to seal Wall Rose.',
    waves: [[['pure', 2]], [['pure', 2], ['abnormal', 2]], [['pure', 3], ['abnormal', 3]]] },
  { name: 'Clash on Wall Rose', place: 'plains', goal: { kind: 'plates', n: 4 }, task: 'Shatter four Armored Titan plates',
    before: 'Reiner Braun has transformed beneath Wall Rose. Break his hardened armour with buildings and boulders, or aim for the nape.',
    after: 'Hardened plates lie shattered across the plain, steaming in the sun.',
    waves: [[['armored', 1], ['pure', 1]], [['armored', 2], ['abnormal', 2]], [['armored', 2], ['pure', 1], ['abnormal', 1]]] },
  { name: 'Return to Shiganshina', place: 'shiganshina', goal: { kind: 'hold', n: 90 }, task: 'Hold the breach for ninety seconds',
    before: 'The Beast Titan is hurling crushed boulders across Shiganshina. Catch them out of the air until Levi\'s squad closes in.',
    after: 'The stone barrage breaks. Green signal smoke rises over the ruined roofs of Shiganshina.',
    waves: [[['pure', 2], ['abnormal', 2]], [['beast', 2], ['pure', 1]], [['armored', 1], ['beast', 1], ['abnormal', 3]]] },
  { name: 'The Colossal Descent', place: 'colossal', goal: { kind: 'boss' }, task: 'Bring down the Colossal Titan',
    before: 'Golden lightning splits the sky over Wall Maria. The Colossal Titan rises from the smoke—break its steam guard and fell it.',
    after: 'The Colossal Titan collapses in a pillar of scalding white steam, its ribs dissolving into the ash.',
    waves: [[['pure', 2], ['abnormal', 2]], [['colossal', 1]]] },
];
export const ENDING = 'Wall Maria is retaken. From the fifty-metre parapet, the Survey Corps look past the clearing steam toward the distant sea.';

const KEY = 'heavyhand.levels.v1';
/** How many battles have been won, kept in this browser. */
export function loadWon(): number { try { const n = Math.floor(Number(localStorage.getItem(KEY))); return n > 0 ? Math.min(n, LEVELS.length) : 0; } catch { return 0; } }
export function saveWon(n: number) { try { if (n > loadWon()) localStorage.setItem(KEY, String(n)); } catch { /* private window */ } }
