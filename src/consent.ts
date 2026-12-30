/** Analytics wait for a yes. Until then nothing is asked of Google Tag Manager, and no analytics cookies are set. */
const CONTAINER = 'GTM-P8Z9BZRZ', KEY = 'jarvis.consent.v1';
export type Choice = 'yes' | 'no' | null;
type Layer = Window & { dataLayer?: Record<string, unknown>[] };
let loaded = false;

export function loadChoice(): Choice { try { const c = localStorage.getItem(KEY); return c === 'yes' || c === 'no' ? c : null; } catch { return null; } }

function loadTags() {
  if (loaded) return; loaded = true;
  const w = window as Layer; (w.dataLayer ??= []).push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  const s = document.createElement('script'); s.async = true; s.src = `https://www.googletagmanager.com/gtm.js?id=${CONTAINER}`; document.head.append(s);
}
/** Google Analytics sets its cookies on the widest domain it can, so each possible one is cleared. */
function clearCookies() {
  const parts = location.hostname.split('.'), domains = ['', ...parts.map((_, i) => `; domain=.${parts.slice(i).join('.')}`)];
  for (const c of document.cookie.split(';')) { const name = c.split('=')[0].trim(); if (/^_ga(_|$)/.test(name)) for (const d of domains) document.cookie = `${name}=; max-age=0; path=/${d}`; }
}
/** Run once as the page opens. */
export function startConsent() { if (loadChoice() === 'yes') loadTags(); else clearCookies(); }
export function choose(c: 'yes' | 'no') {
  try { localStorage.setItem(KEY, c); } catch { /* private window: asked again next time */ }
  if (c === 'yes') { loadTags(); return; }
  clearCookies(); if (loaded) location.reload();   // tags that are already running only stop with the page
}
