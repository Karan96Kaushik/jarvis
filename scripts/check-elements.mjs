// Checks Rustbloom's elements: every ingredient exists, no pair is used twice, and everything can be made.
import { ELEMENTS } from '../src/rustbloom/elements.ts';

const ids = Object.keys(ELEMENTS), problems = [], pairs = new Map(), glyphs = new Map();
for (const id of ids) {
  const e = ELEMENTS[id];
  if (glyphs.has(e.glyph)) problems.push(`same emoji: ${id}, ${glyphs.get(e.glyph)}`);
  glyphs.set(e.glyph, id);
  for (const r of e.recipes) {
    const key = [...r].sort().join(' + ');
    if (r.length !== 2) problems.push(`not a pair: ${id}: ${key}`);
    r.filter((x) => !ELEMENTS[x]).forEach((x) => problems.push(`unknown ingredient: ${x} (in ${id})`));
    if (pairs.has(key)) problems.push(`pair used twice: ${key}: ${pairs.get(key)}, ${id}`);
    pairs.set(key, id);
  }
}
const have = new Set(ids.filter((id) => !ELEMENTS[id].recipes.length)), starters = have.size;
let steps = 0;
for (let grew = true; grew;) {
  const next = ids.filter((id) => !have.has(id) && ELEMENTS[id].recipes.some((r) => r.every((x) => have.has(x))));
  next.forEach((id) => have.add(id));
  grew = next.length > 0; if (grew) steps++;
}
ids.filter((id) => !have.has(id)).forEach((id) => problems.push(`cannot be made: ${id}`));
if (starters !== 4) problems.push(`expected 4 starting elements, found ${starters}`);
console.log({ elements: ids.length, hidden: ids.filter((id) => ELEMENTS[id].hidden).length, recipes: pairs.size, steps });
problems.forEach((p) => console.log(' -', p));
process.exitCode = problems.length ? 1 : 0;
