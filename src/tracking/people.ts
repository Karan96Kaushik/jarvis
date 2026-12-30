/** Where people are in the camera picture. Kept apart from the hands, because the game plays on without it. */
export type Mask = { w: number; h: number; /** 0 to 255 for each point: how surely it is a person. */ data: Uint8Array<ArrayBuffer>; /** Goes up with each new picture. */ n: number };
export const people: { /** Set by a game while it needs the mask, so no work is done otherwise. */ wanted: boolean; mask: Mask | null } = { wanted: false, mask: null };
const KEY = 'heavyhand.people.v1';
export function loadPeople() { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } }
export function savePeople(on: boolean) { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private window */ } }
