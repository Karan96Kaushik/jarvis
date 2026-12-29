import type { ReactNode } from 'react';
import { useStore } from '../store';

type Props = { id: string; title: string; live?: boolean; order: number; children: ReactNode };

/** data-panel makes it draggable by pinch or mouse; see interaction.ts. */
export function Panel({ id, title, live, order, children }: Props) {
  const camera = useStore((s) => s.source === 'camera');
  return (
    <section className={`panel ${id}`} data-panel={id} style={{ animationDelay: `${order * 90}ms` }}>
      <header>
        <h2>{title}</h2>
        <span className={live && camera ? 'tag live' : 'tag'}>{live && camera ? 'Live' : live ? 'Demo' : 'Dummy'}</span>
      </header>
      {children}
    </section>
  );
}
