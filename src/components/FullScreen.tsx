import { useEffect, useState } from 'react';

/** Resolves to false when the browser refuses. Entering needs a real click or key press; a pinch does not count. */
async function toggle() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
    return true;
  } catch { return false; }
}

/** F switches full screen anywhere, except while typing. */
export function useFullScreenKey() {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'f' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || (e.target as Element).closest('input')) return;
      void toggle();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
}

export function FullScreenButton({ label, onRefused }: { label?: boolean; onRefused?: (why: string) => void }) {
  const [on, setOn] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const change = () => setOn(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);
  if (!document.fullscreenEnabled) return null;
  const name = on ? 'Exit full screen' : 'Full screen';
  return (
    <button data-tap className="fullscreen" aria-label={name} title={`${name} (F)`} onClick={async () => {
      if (!await toggle()) onRefused?.('Browsers only allow full screen from a click or a key. Press F.');
    }}>
      <svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">
        <path d={on ? 'M5 1v4H1M9 1v4h4M5 13V9H1M9 13V9h4' : 'M1 5V1h4M9 1h4v4M1 9v4h4M9 13h4V9'} />
      </svg>
      {label && <span>{name}</span>}
    </button>
  );
}
