const KEY = 'heavyhand.best.v1';
/** The most giants felled in one stand, kept in this browser. */
export function loadBest(): number { try { const n = Number(localStorage.getItem(KEY)); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; } catch { return 0; } }
export function saveBest(n: number) { try { if (n > loadBest()) localStorage.setItem(KEY, String(n)); } catch { /* private window */ } }
