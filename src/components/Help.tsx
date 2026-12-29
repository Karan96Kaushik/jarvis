import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CONTROLS, EVERYWHERE } from '../controls';
import { TOUCH } from '../interaction';
import { QUALITIES, type Quality } from '../quality';
import { useStore, type Game } from '../store';

/** Open or shut, with H from anywhere and Escape to shut. */
export function useHelp() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || (e.target as Element).closest?.('input')) return;
      if (e.key.toLowerCase() === 'h' || e.key === '?') setOpen((o) => !o);
      if (e.key === 'Escape') setOpen(false);
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  return [open, setOpen] as const;
}

export const HelpButton = ({ onOpen }: { onOpen: () => void }) => <button data-tap className="help-key" aria-label="Help" title="Help (H)" onClick={onOpen}>?</button>;

function Rows({ title, rows }: { title: string; rows: [string, string][] }) {
  if (!rows.length) return null;
  return <section><h3>{title}</h3><dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>;
}

/** Sits under the drawn hands, so a pinch can work its buttons too. */
export function Help({ game, onClose, children }: { game: Game; onClose: () => void; children?: ReactNode }) {
  const camera = useStore((s) => s.source === 'camera'), all = CONTROLS[game], close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    close.current?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  return (
    <div className="help" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="help-card" role="dialog" aria-label="Help">
        <header><h2>How to play</h2><button ref={close} data-tap onClick={onClose}>Close</button></header>
        <div className="help-rows">
          {(camera || game === 'jarvis') && <Rows title="Hands" rows={all.hands} />}
          {!camera && (TOUCH ? all.touch && <Rows title="Touch" rows={all.touch} /> : all.mouse && <Rows title="Mouse" rows={all.mouse} />)}
          {!TOUCH && <Rows title="Keys" rows={[...all.keys, ...EVERYWHERE]} />}
        </div>
        {children && <footer>{children}</footer>}
      </div>
    </div>
  );
}

export function QualityChoice({ value, onChange }: { value: Quality; onChange: (q: Quality) => void }) {
  return (
    <div className="choice" role="group" aria-label="Picture quality">
      <h3>Picture quality</h3>
      <div>{QUALITIES.map((q) => <button key={q.id} data-tap aria-pressed={q.id === value} onClick={() => onChange(q.id)}>{q.name}</button>)}</div>
      <p>{QUALITIES.find((q) => q.id === value)!.what}</p>
    </div>
  );
}
