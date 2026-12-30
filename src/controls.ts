import type { Game } from './store';

/** What each game answers to. The menu shows the hands list; the help panel shows whatever applies right now. */
type Rows = [does: string, what: string][];
export const CONTROLS: Record<Game, { hands: Rows; mouse?: Rows; touch?: Rows; keys: Rows }> = {
  jarvis: {
    hands: [['Pinch and drag', 'Move a panel'], ['Pinch, release', 'Press a button'], ['Both hands', 'Resize a panel'], ['Look', 'Focus a panel']],
    mouse: [['Drag a panel', 'Move it'], ['Click', 'Press a button']],
    touch: [['Drag a panel', 'Move it'], ['Two fingers', 'Resize it'], ['Tap', 'Press a button']],
    keys: [['G', 'Calibrate gaze'], ['C', 'Recentre'], ['R', 'Put the panels back'], ['Esc', 'Stop calibrating']],
  },
  rustbloom: {
    hands: [['Pinch and drag', 'Move an element'], ['Drop on another', 'Combine them'], ['Double pinch', 'Duplicate it'], ['Drop on the shelf', 'Put it away']],
    mouse: [['Drag', 'Move an element'], ['Drop on another', 'Combine them'], ['Double click', 'Duplicate it'], ['Click on the shelf', 'Take one out'], ['Drop on the shelf', 'Put it away']],
    touch: [['Drag', 'Move an element'], ['Drop on another', 'Combine them'], ['Double tap', 'Duplicate it'], ['Tap on the shelf', 'Take one out'], ['Drop on the shelf', 'Put it away']],
    keys: [],
  },
  palmstead: {
    hands: [['Pinch and sweep', 'Grow a town'], ['Pinch, pull up', 'Raise a tower'], ['Make a fist', 'Smash it'], ['Both hands', 'Move and turn']],
    mouse: [['Drag', 'Build or break'], ['Right-drag', 'Turn the island'], ['Scroll', 'Zoom']],
    touch: [['One finger', 'Build or break'], ['Two fingers', 'Move, turn and zoom']],
    keys: [['1 to 7', 'Choose a tool'], ['Ctrl or Cmd, Z', 'Undo'], ['D', 'Speed figures']],
  },
  wrecklight: {
    hands: [['Hold up both hands', 'Take the wheel'], ['Tilt them', 'Steer'], ['Push forward', 'Boost'], ['Raise or lower', 'Climb, in the ship'], ['Aim at lit glass', 'Drive through a shop']],
    mouse: [['Hold and point', 'Steer'], ['Aim at lit glass', 'Drive through a shop']],
    touch: [['Slide a finger', 'Steer'], ['Hold Boost', 'Go faster'], ['Slide up or down', 'Climb, in the ship'], ['Aim at lit glass', 'Drive through a shop']],
    keys: [['Left, right', 'Steer (or A, D)'], ['Up, down', 'Climb, in the ship'], ['Space', 'Boost'], ['C', 'Car or ship'], ['P', 'Pause'], ['I', 'Speed figures']],
  },
  galehook: {
    hands: [['Pinch or grab', 'Throw a line'], ['Keep holding', 'Swing on it'], ['Open your hand', 'Let go and fly'], ['Hold a glowing bolt', 'Work it loose'], ['Open on gold', 'Pull it out']],
    mouse: [['Press and hold', 'Throw a line and swing'], ['Let go', 'Fly'], ['Right button', 'Throw a second line'], ['Hold a glowing bolt', 'Work it loose'], ['Let go on gold', 'Pull it out'], ['Point left or right', 'Lean that way']],
    touch: [['Press and hold', 'Throw a line and swing'], ['Lift your finger', 'Fly'], ['Second finger', 'Throw a second line'], ['Hold a glowing bolt', 'Work it loose'], ['Lift on gold', 'Pull it out']],
    keys: [['P', 'Pause'], ['R', 'Start again'], ['M', 'Sound on or off'], ['N', 'Music on or off'], ['I', 'Speed figures']],
  },
  heavyhand: {
    hands: [['Pinch', 'Grab an object'], ['Flick and open', 'Throw at the nape'], ['Pinch a boulder', 'Catch Beast pitch'], ['Make a fist', 'Hardened Punch'], ['Punch on the white ring', 'Counter a blow']],
    mouse: [['Press and hold', 'Grab an object'], ['Flick and let go', 'Throw at the nape'], ['Press on a boulder', 'Catch Beast pitch'], ['Click a close Titan', 'Hardened Punch'], ['Punch on the white ring', 'Counter a blow']],
    touch: [['Hold a finger', 'Grab an object'], ['Flick and let go', 'Throw at the nape'], ['Touch a boulder', 'Catch Beast pitch'], ['Tap a close Titan', 'Hardened Punch'], ['Punch on the white ring', 'Counter a blow']],
    keys: [['P', 'Pause'], ['R', 'Start again'], ['M', 'Sound on or off'], ['N', 'Music on or off'], ['V', 'AR or district, with a camera'], ['I', 'Speed figures']],
  },
};
/** Work everywhere. */
export const EVERYWHERE: Rows = [['H', 'This help'], ['F', 'Full screen']];
