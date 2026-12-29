// Rebuilds src/alchemy/elements.json from the Little Alchemy wiki's public API.
//   node scripts/import-elements.mjs             fetch, then build
//   node scripts/import-elements.mjs page.json   build from a saved API response
import { readFile, writeFile } from 'node:fs/promises';

const API = 'https://little-alchemy.fandom.com/api.php?action=parse&page=Elements_(Little_Alchemy_1)&prop=wikitext&format=json&redirects=1';
const OUT = new URL('../src/alchemy/elements.json', import.meta.url);

const page = process.argv[2] ? JSON.parse(await readFile(process.argv[2], 'utf8')) : await (await fetch(API)).json();
const text = page.parse.wikitext['*'];
const key = (s) => s.trim().toLowerCase().replace(/\s+/g, ' ');

const items = new Map();
let tier = 0;
const problems = [];
for (const row of text.slice(text.indexOf('=== Starting elements')).split(/\n\|-|(?=\n===)/)) {
  const heading = row.match(/=== Tier (\d+)/);
  if (heading) tier = +heading[1];
  const name = row.match(/^\s*\|\s*\{\{Icon\|([^}|]+)[^}]*\}\}/m)?.[1];
  if (!name) { if (/RecipesT|\{\{Icon/.test(row)) problems.push(`unread row: ${row.trim().slice(0, 90)}`); continue; }
  const pairs = [];
  for (const m of row.matchAll(/\{\{RecipesT\|([^}]+)\}\}/g)) {
    const parts = m[1].split('|').map(key).filter(Boolean);
    if (parts.length % 2) problems.push(`odd recipe list: ${name}: ${parts}`);
    for (let i = 0; i + 1 < parts.length; i += 2) pairs.push([parts[i], parts[i + 1]]);
  }
  for (const m of row.matchAll(/^\*\s*\{\{Icon\|([^}|]+)\}\}\s*\+\s*\{\{Icon\|([^}|]+)\}\}/gm)) pairs.push([key(m[1]), key(m[2])]);
  const id = key(name);
  if (items.has(id)) problems.push(`listed twice: ${id}`);
  const seen = new Set();
  const recipes = pairs.map((p) => p.sort()).filter((p) => !seen.has(p.join('+')) && seen.add(p.join('+')));
  items.set(id, { name: name.trim()[0].toUpperCase() + name.trim().slice(1), tier, hidden: /\(HG\)/.test(row), recipes });
}

for (const [id, e] of items) for (const p of e.recipes) for (const part of p)
  if (!items.has(part)) problems.push(`unknown ingredient: ${part} (in ${id})`);

const have = new Set([...items].filter(([, e]) => e.tier === 0).map(([id]) => id));
for (let grew = true; grew;) {
  grew = false;
  for (const [id, e] of items) if (!have.has(id) && e.recipes.some((p) => p.every((x) => have.has(x)))) { have.add(id); grew = true; }
}
for (const id of items.keys()) if (!have.has(id)) problems.push(`cannot be reached: ${id}`);
const all = [...items.values()], byPair = new Map();
for (const [id, e] of items) for (const p of e.recipes) byPair.set(p.join('+'), [...(byPair.get(p.join('+')) ?? []), id]);
console.log({
  elements: all.length, hidden: all.filter((e) => e.hidden).length, starters: all.filter((e) => e.tier === 0).length,
  recipes: byPair.size, pairsWithSeveralResults: [...byPair.values()].filter((v) => v.length > 1).length, reachable: have.size,
});
problems.forEach((p) => console.log(' -', p));
await writeFile(OUT, `{\n${[...items].map(([id, e]) => `${JSON.stringify(id)}: ${JSON.stringify(e)}`).join(',\n')}\n}\n`);
