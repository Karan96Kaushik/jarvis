import { dist, type Hand } from '../tracking/types.ts';

/** Hand signs. An open palm only matters while placing the city, so a resting hand is always safe. */
export type Pose = 'one' | 'two' | 'three' | 'little' | 'fist' | 'palm' | null;

const UP = 1.15;       // fingertip this much further from the wrist than its middle joint: the finger is up
const DOWN = 1.02;     // nearer than this: it is curled
const TUCKED = 1.25;   // in a fist the index tip sits by its own knuckle; in a pinch it reaches out to the thumb

/** With the index finger folded in, the thumb rests on it. That looks like a pinch but is not one. */
export function folded({ pts }: Hand) {
  const from = (i: number) => dist(pts[i], pts[0]);
  return from(8) < from(6) * DOWN && from(8) < from(5) * TUCKED;
}

export function poseOf(hand: Hand): Pose {
  const { pts, pinched, closeness } = hand, from = (i: number) => dist(pts[i], pts[0]), tucked = folded(hand);
  const ratio = [[8, 6], [12, 10], [16, 14], [20, 18]].map(([tip, joint]) => from(tip) / Math.max(from(joint), 1));
  if (tucked && ratio.every((r) => r < DOWN)) return 'fist';
  if (!tucked && (pinched || closeness > .55)) return null;
  switch (ratio.map((r) => (r > UP ? 1 : 0)).join('')) {
    case '1000': return 'one';
    case '1100': return 'two';
    case '1110': return 'three';
    case '0001': return 'little';
    case '1111': return 'palm';
    default: return null;
  }
}
