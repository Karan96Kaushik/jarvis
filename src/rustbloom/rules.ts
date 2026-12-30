import { ELEMENTS } from './elements';

/** Rules only: no screen, no storage. The elements are in elements.json. */
export { ELEMENTS };
export const IDS = Object.keys(ELEMENTS);
/** Marked rather than worked out, because water can also be made. */
export const STARTERS = IDS.filter((id) => ELEMENTS[id].starter);

/** Fewest rounds of combining needed to reach each element. */
const tiers = new Map(STARTERS.map((id) => [id, 0]));
for (let tier = 1, grew = true; grew; tier++) {
  const next = IDS.filter((id) => !tiers.has(id) && ELEMENTS[id].recipes.some((r) => r.every((x) => tiers.has(x))));
  next.forEach((id) => tiers.set(id, tier));
  grew = next.length > 0;
}
const tierOf = (id: string) => tiers.get(id) ?? Infinity;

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
/** Finished elements go into no recipe. */
export const isFinished = (id: string) => !ingredients.has(id);
export const nameOf = (id: string) => ELEMENTS[id].name;
export const glyphOf = (id: string) => ELEMENTS[id].glyph;
/** Hidden elements are extras and do not count towards the total. */
export const TOTAL = IDS.filter((id) => !ELEMENTS[id].hidden).length;
export const score = (found: Set<string>) => [...found].filter((id) => !ELEMENTS[id].hidden).length;

/** One recipe the player could make right now but has not, easiest first. */
export function hint(found: Set<string>): string[] | null {
  for (const id of [...IDS].sort((a, b) => tierOf(a) - tierOf(b))) {
    if (found.has(id)) continue;
    const r = ELEMENTS[id].recipes.find((p) => p.every((x) => found.has(x)));
    if (r) return r;
  }
  return null;
}
