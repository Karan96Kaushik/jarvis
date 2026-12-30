import type { Breed } from './fight';

/** The Attack on Titan Paradis campaign (Year 850, Seasons 1–3): canonical battles, Titans and victory goals. No screen code. */
export type Place = 'trost' | 'forest' | 'plains' | 'shiganshina' | 'colossal';
export type Goal = { kind: 'fell' } | { kind: 'plates'; n: number } | { kind: 'hold'; n: number } | { kind: 'boss' };
export type Level = {
  name: string;
  /** Episode-style place and date banner shown at the start of each stand. */
  banner: string;
  place: Place;
  goal: Goal;
  /** What to do, in a few words. */
  task: string;
  /** Briefing before the battle and outcome afterwards. */
  before: string;
  after: string;
  /** Each wave in turn. Goals other than felling everyone cycle until they are met. */
  waves: [Breed | 'abnormal', number][][];
};

export const LEVELS: Level[] = [
  {
    name: 'Battle of Trost',
    banner: 'Year 850 · Trost District, Wall Rose',
    place: 'trost',
    goal: { kind: 'fell' },
    task: 'Slay every Titan breaching Wall Rose',
    before: 'The outer gate of Trost has been kicked in. Transform into the Attack Titan and hold the cobbled avenue.',
    after: 'The avenue is clear. You hoist the great Trost boulder onto your shoulders to seal Wall Rose.',
    waves: [
      [['pure', 2]],
      [['pure', 3], ['abnormal', 2]],
      [['pure', 4], ['abnormal', 2]],
      [['pure', 4], ['abnormal', 3]],
    ],
  },
  {
    name: 'Forest of Giant Trees',
    banner: 'Year 850 · 57th Exterior Scouting Mission',
    place: 'forest',
    goal: { kind: 'fell' },
    task: 'Defeat the Female Titan in the giant forest',
    before: 'Annie Leonhart is closing in beneath the eighty-metre canopy. Break her hardened guard and strike her nape.',
    after: 'The Female Titan collapses among splintered giant trunks as white steam rises through the boughs.',
    waves: [
      [['pure', 3], ['abnormal', 2]],
      [['female', 1], ['pure', 2]],
      [['pure', 3], ['abnormal', 3]],
      [['female', 1], ['pure', 2], ['abnormal', 2]],
    ],
  },
  {
    name: 'Clash on Wall Rose',
    banner: 'Year 850 · Wall Rose Plains',
    place: 'plains',
    goal: { kind: 'plates', n: 6 },
    task: 'Break or fell six Armored Titans',
    before: 'Reiner Braun has revealed himself beneath Wall Rose. Hurl Thunder Spears, boulders or wagons—or harden your fists up close.',
    after: 'Ivory armour plates lie shattered across the grass, steaming in the sunlight.',
    waves: [
      [['armored', 1], ['pure', 2]],
      [['armored', 2], ['pure', 1], ['abnormal', 2]],
      [['armored', 2], ['pure', 2], ['abnormal', 1]],
    ],
  },
  {
    name: 'Return to Shiganshina',
    banner: 'Year 850 · Shiganshina District, Wall Maria',
    place: 'shiganshina',
    goal: { kind: 'hold', n: 90 },
    task: 'Hold the breach for ninety seconds',
    before: 'The Beast Titan is pitching crushed boulders across burning Shiganshina. Catch them out of the air until Captain Levi closes in.',
    after: 'The stone barrage breaks. Green Survey Corps signal flares rise over the ruined roofs of Shiganshina.',
    waves: [
      [['pure', 3], ['abnormal', 2]],
      [['beast', 2], ['pure', 2]],
      [['armored', 1], ['beast', 1], ['pure', 1], ['abnormal', 3]],
    ],
  },
  {
    name: 'The Colossal Descent',
    banner: 'Year 850 · Wall Maria Breach',
    place: 'colossal',
    goal: { kind: 'boss' },
    task: 'Bring down the Colossal Titan',
    before: 'Golden lightning splits the sky over Wall Maria. Bertholdt\'s Colossal Titan looms over the parapet—break its steam guard and sever the nape.',
    after: 'The sixty-metre giant collapses into a towering column of scalding white steam, its ribs dissolving into ash.',
    waves: [
      [['pure', 3], ['abnormal', 2]],
      [['colossal', 1]],
    ],
  },
];

export const ENDING = 'Wall Maria is retaken. From the top of the fifty-metre parapet, the Survey Corps look past the clearing steam toward the distant sea.';

const KEY = 'heavyhand.levels.v1';
/** How many battles have been won, kept in this browser. */
export function loadWon(): number { try { const n = Math.floor(Number(localStorage.getItem(KEY))); return n > 0 ? Math.min(n, LEVELS.length) : 0; } catch { return 0; } }
export function saveWon(n: number) { try { if (n > loadWon()) localStorage.setItem(KEY, String(n)); } catch { /* private window */ } }
