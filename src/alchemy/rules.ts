import data from './elements.json' with { type: 'json' };

/** Rules only: no screen, no storage. The data comes from scripts/import-elements.mjs. */
type Element = { name: string; tier: number; hidden: boolean; recipes: string[][] };
export const ELEMENTS = data as Record<string, Element>;
export const IDS = Object.keys(ELEMENTS);
export const STARTERS = IDS.filter((id) => ELEMENTS[id].tier === 0);

const pairKey = (a: string, b: string) => (a < b ? `${a}+${b}` : `${b}+${a}`);
const results = new Map<string, string[]>();
const ingredients = new Set<string>();
for (const id of IDS) for (const [a, b] of ELEMENTS[id].recipes) {
  const k = pairKey(a, b);
  results.set(k, [...(results.get(k) ?? []), id]);
  ingredients.add(a); ingredients.add(b);
}

/** Everything two elements make. A few pairs make more than one thing. */
export const combine = (a: string, b: string): string[] => results.get(pairKey(a, b)) ?? [];
/** Finished elements go into no recipe. Worked out here because the wiki's own markers have a mistake. */
export const isFinished = (id: string) => !ingredients.has(id);
export const nameOf = (id: string) => ELEMENTS[id].name;
/** Hidden elements are extras and do not count towards the total. */
export const TOTAL = IDS.filter((id) => !ELEMENTS[id].hidden).length;
export const score = (found: Set<string>) => [...found].filter((id) => !ELEMENTS[id].hidden).length;

/** One recipe the player could make right now but has not, easiest first. */
export function hint(found: Set<string>): string[] | null {
  for (const id of [...IDS].sort((a, b) => ELEMENTS[a].tier - ELEMENTS[b].tier)) {
    if (found.has(id)) continue;
    const r = ELEMENTS[id].recipes.find((p) => p.every((x) => found.has(x)));
    if (r) return r;
  }
  return null;
}
