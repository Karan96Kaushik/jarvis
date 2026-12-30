// Checks Rustbloom's elements: every ingredient exists, everything can be made, and everything has a picture of its own.
import { readFileSync } from 'node:fs';
import { DRAWN, drawing } from '../src/rustbloom/drawings.ts';
import { ELEMENTS } from '../src/rustbloom/elements.ts';

const ids = Object.keys(ELEMENTS), problems = [], pairs = new Map();
for (const id of ids) {
  const own = new Set();
  for (const r of ELEMENTS[id].recipes) {
    const key = [...r].sort().join(' + ');
    if (r.length !== 2) problems.push(`not a pair: ${id}: ${key}`);
    r.filter((x) => !ELEMENTS[x]).forEach((x) => problems.push(`unknown ingredient: ${x} (in ${id})`));
    if (own.has(key)) problems.push(`recipe listed twice: ${id}: ${key}`);
    own.add(key);
    pairs.set(key, [...(pairs.get(key) ?? []), id]);   // a pair may make more than one thing
  }
}
const early = [...readFileSync(new URL('../src/rustbloom/icons.tsx', import.meta.url), 'utf8').matchAll(/^  (?:'([^']+)'|([\w-]+)): </gm)].map((m) => m[1] ?? m[2]);
const drawn = new Set([...early, ...DRAWN]);
if (drawn.size < early.length + DRAWN.length) problems.push(`drawn twice: ${[...early, ...DRAWN].filter((id, i, a) => a.indexOf(id) !== i)}`);
drawn.forEach((id) => { if (!ELEMENTS[id]) problems.push(`drawing for nothing: ${id}`); });
for (const id of DRAWN) try { drawing(id); } catch (e) { problems.push(`bad drawing: ${id}: ${e.message}`); }
ids.filter((id) => !drawn.has(id)).forEach((id) => problems.push(`no drawing: ${id}`));
const have = new Set(ids.filter((id) => ELEMENTS[id].starter)), starters = have.size;
let steps = 0;
for (let grew = true; grew;) {
  const next = ids.filter((id) => !have.has(id) && ELEMENTS[id].recipes.some((r) => r.every((x) => have.has(x))));
  next.forEach((id) => have.add(id));
  grew = next.length > 0; if (grew) steps++;
}
ids.filter((id) => !have.has(id)).forEach((id) => problems.push(`cannot be made: ${id}`));
if (starters !== 4) problems.push(`expected 4 starting elements, found ${starters}`);
console.log({
  elements: ids.length, hidden: ids.filter((id) => ELEMENTS[id].hidden).length, pairs: pairs.size,
  drawn: drawn.size, makeSeveral: [...pairs.values()].filter((v) => v.length > 1).length, steps,
});
problems.forEach((p) => console.log(' -', p));
process.exitCode = problems.length ? 1 : 0;
