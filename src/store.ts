import { useSyncExternalStore } from 'react';

export type Game = 'jarvis' | 'rustbloom' | 'palmstead' | 'wrecklight' | 'galehook' | 'heavyhand';
/** 'demo' is the scripted JARVIS feed; 'mouse' is the other games without tracking. */
export type Input = 'camera' | 'demo' | 'mouse';
export type Phase = 'boot' | 'loading' | 'running';
export type Telemetry = {
  handRate: number; handDelay: number; eyeRate: number; camRate: number; light: number | null; hands: number; pinches: number; face: boolean; centring: boolean;
  yaw: number; pitch: number; roll: number; eyeRight: number; eyeLeft: number;
  gazeX: number; gazeY: number; smile: number; jaw: number; blinks: number;
};
type State = {
  phase: Phase; game: Game | null; source: Input | null; message: string; error: string;
  /** The hidden menu is showing instead of the main one. Leaving a game returns to whichever it was. */
  hidden: boolean;
  /** Something went wrong while playing. Shown over any game. */
  notice: string;
  line: string; toggles: Record<string, boolean>; tel: Telemetry;
  /** The calibration dot, in fractions of the screen. Null when not calibrating. */
  dot: { x: number; y: number; n: number } | null;
};

let state: State = {
  phase: 'boot', game: null, source: null, message: '', error: '', notice: '', line: '', toggles: {}, dot: null,
  hidden: new URLSearchParams(location.search).has('hidden'),
  tel: {
    handRate: 0, handDelay: 0, eyeRate: 0, camRate: 0, light: null, hands: 0, pinches: 0, face: false, centring: false, yaw: 0, pitch: 0, roll: 0,
    eyeRight: 0, eyeLeft: 0, gazeX: .5, gazeY: .5, smile: 0, jaw: 0, blinks: 0,
  },
};
const subs = new Set<() => void>();

export const get = () => state;
export const set = (patch: Partial<State>) => { state = { ...state, ...patch }; subs.forEach((f) => f()); };
export const say = (line: string) => set({ line });

/** Subscribe to one part of the state. The selector must return a stored value, not build a new object. */
export function useStore<T>(pick: (s: State) => T): T {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => pick(state));
}
