import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { FullScreenButton } from '../components/FullScreen';
import { setHandler } from '../interaction';
import { useStore } from '../store';
import { hasIcon, Icon } from './icons';
import { glyphOf, hint, isFinished, nameOf, score, TOTAL } from './rules';
import { Table, type News, type Piece } from './table';

export function Rustbloom({ onExit }: { onExit: () => void }) {
  const [table] = useState(() => new Table());
  const { pieces, found, news } = useSyncExternalStore(table.subscribe, table.get);

  useEffect(() => {
    setHandler(table);
    table.deal();
    addEventListener('resize', table.refit);
    return () => { setHandler(null); removeEventListener('resize', table.refit); };
  }, [table]);

  return (
    <>
      <div className="rustbloom-table">
        {pieces.length === 0 && <p className="empty">Pull an element off the shelf to begin.</p>}
        {pieces.map((p) => <Tile key={p.uid} piece={p} table={table} />)}
      </div>
      <TopStrip table={table} found={found} onExit={onExit} />
      <Shelf table={table} found={found} />
      {news && <Announce key={news.key} news={news} />}
    </>
  );
}

function Glyph({ id }: { id: string }) {
  if (hasIcon(id)) return <Icon id={id} />;
  const g = glyphOf(id), pair = [...new Intl.Segmenter().segment(g)].length > 1;
  return <span className={pair ? 'glyph pair' : 'glyph'} aria-hidden="true">{g}</span>;
}

function Tile({ piece, table }: { piece: Piece; table: Table }) {
  const ref = useCallback((el: HTMLDivElement | null) => table.attach(piece, el), [piece, table]);
  return <div ref={ref} className="tile piece"><div><Glyph id={piece.id} /><b>{nameOf(piece.id)}</b></div></div>;
}

function TopStrip({ table, found, onExit }: { table: Table; found: Set<string>; onExit: () => void }) {
  const source = useStore((s) => s.source), rate = useStore((s) => s.tel.handRate), light = useStore((s) => s.tel.light);
  const [sure, setSure] = useState(false);
  const step = useRef({ key: '', n: 0 });
  useEffect(() => { if (sure) { const t = setTimeout(() => setSure(false), 4000); return () => clearTimeout(t); } }, [sure]);

  const help = () => {
    const pair = hint(found);
    if (!pair) { table.say('Nothing left to find. You have made everything.'); return; }
    // First press names one element, the next press names both.
    const key = pair.join('+');
    step.current = { key, n: step.current.key === key ? step.current.n + 1 : 1 };
    const [a, b] = pair.map(nameOf);
    table.say(step.current.n === 1 ? `Try something with ${a}.` : `Try ${a} with ${b}.`);
  };
  const count = score(found), extras = found.size - count;
  return (
    <header className="rustbloom-top">
      <button data-tap onClick={onExit}>Menu</button>
      <h1>Rustbloom</h1>
      <p className="count"><b>{count}</b> of {TOTAL}{extras > 0 && `, plus ${extras} hidden`}</p>
      <span className="spacer" />
      <button data-tap onClick={help}>Hint</button>
      <button data-tap onClick={() => table.clear()}>Clear table</button>
      <button data-tap onClick={() => { if (sure) table.forget(); setSure(!sure); }}>{sure ? 'Erase all progress?' : 'Start over'}</button>
      <FullScreenButton onRefused={(why) => table.say(why)} />
      <span className={source === 'camera' ? 'on' : 'sim'}>
        {source === 'camera' ? `Hands ${rate}` : 'Mouse'}{light !== null && light < 60 ? ', too dark' : ''}
      </span>
    </header>
  );
}

function Shelf({ table, found }: { table: Table; found: Set<string> }) {
  const [query, setQuery] = useState(''), [all, setAll] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    // Elements with nothing left to make stay out of the way unless asked for.
    return [...found].filter((id) => (all || q || !isFinished(id)) && id.includes(q)).sort((a, b) => a.localeCompare(b));
  }, [found, query, all]);
  const page = (d: number) => { const l = list.current; l?.scrollBy({ top: d * (l.clientHeight - 100), behavior: 'smooth' }); };
  return (
    <aside className="shelf">
      <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${found.size} found`} aria-label="Search found elements" />
      <div className="tiles" ref={list}>
        {shown.map((id) => (
          <button key={id} className="tile" data-element={id} onClick={(e) => { if (e.detail === 0) table.place(id); }}>
            <Glyph id={id} /><b>{nameOf(id)}</b>
          </button>
        ))}
        {shown.length === 0 && <p>No match.</p>}
      </div>
      <div className="shelf-keys">
        <button data-tap onClick={() => page(-1)} aria-label="Scroll up">▲</button>
        <button data-tap onClick={() => page(1)} aria-label="Scroll down">▼</button>
        <button data-tap aria-pressed={all} onClick={() => setAll(!all)}>{all ? 'Hide finished' : 'Show finished'}</button>
      </div>
    </aside>
  );
}

function Announce({ news }: { news: News }) {
  const names = news.ids.map(nameOf).join(' and ');
  return (
    <div className={news.found ? 'announce found' : 'announce'} role="status">
      {news.found && <span className="big" aria-hidden="true">{news.ids.map((id) => <Glyph key={id} id={id} />)}</span>}
      <p>{news.note ?? names}</p>
      {news.found && <small>{news.ids.every(isFinished) ? 'New, and finished: it goes into nothing else' : 'New element'}</small>}
    </div>
  );
}
