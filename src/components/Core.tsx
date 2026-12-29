import { useEffect, useState } from 'react';
import { useStore } from '../store';

const RINGS = [
  { r: 54, className: 'r1', length: 120 }, { r: 44, className: 'r2', length: 100 }, { r: 33, className: 'r3', length: 90 },
];

export const Rings = () => <div className="rings">{RINGS.map((c) => <svg key={c.r} className={c.className} viewBox="-60 -60 120 120"><circle r={c.r} pathLength={c.length} /></svg>)}</div>;

/**
 * The assistant itself. Its replies are canned for now; see say() in store.ts.
 * Each ring is its own element so the browser can spin it without repainting.
 */
export function Core() {
  const line = useStore((s) => s.line);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    setShown(0);
    const t = setInterval(() => setShown((n) => { if (n >= line.length) clearInterval(t); return n + 1; }), 24);
    return () => clearInterval(t);
  }, [line]);
  return (
    <div className={shown < line.length ? 'core talking' : 'core'}>
      <div className="rings" aria-hidden="true">
        {RINGS.map((c) => <svg key={c.r} className={c.className} viewBox="-60 -60 120 120"><circle r={c.r} pathLength={c.length} /></svg>)}
        <div className="voice">{Array.from({ length: 9 }, (_, i) => <i key={i} style={{ animationDelay: `${(i * 137) % 500}ms` }} />)}</div>
      </div>
      <p aria-live="polite" aria-label={line}>{line.slice(0, shown)}</p>
    </div>
  );
}
