import data from './elements.json' with { type: 'json' };
import { glyph } from './glyphs.ts';

/** Little Alchemy's elements and recipes, as listed on its wiki. Run `npm run check` after editing elements.json. */
export type Element = { name: string; glyph: string; hidden: boolean; starter: boolean; recipes: string[][] };
type Row = { name: string; tier: number; hidden: boolean; recipes: string[][] };

export const ELEMENTS: Record<string, Element> = Object.fromEntries(Object.entries(data as Record<string, Row>).map(
  ([id, { name, tier, hidden, recipes }]) => [id, { name, glyph: glyph(id), hidden, starter: tier === 0, recipes }]));
