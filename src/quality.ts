/** How finely the 3D games are drawn. Auto starts high and steps down if the picture cannot keep up. */
export type Quality = 'auto' | 'best' | 'fast';
export const QUALITIES: { id: Quality; name: string; what: string }[] = [
  { id: 'auto', name: 'Auto', what: 'Adjusts itself to keep the picture smooth.' },
  { id: 'best', name: 'Best', what: 'Every effect stays on, even if the picture slows down.' },
  { id: 'fast', name: 'Fast', what: 'Plainer drawing, for older computers and batteries.' },
];
const KEY = 'jarvis.quality.v1';
export function loadQuality(): Quality {
  try { const q = localStorage.getItem(KEY); return QUALITIES.some((o) => o.id === q) ? q as Quality : 'auto'; } catch { return 'auto'; }
}
export function saveQuality(q: Quality) { try { localStorage.setItem(KEY, q); } catch { /* private window */ } }
