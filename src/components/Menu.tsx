import { useEffect, useMemo, useRef, useState } from 'react';
import { CONTROLS } from '../controls';
import { TOUCH } from '../interaction';
import { Icon } from '../rustbloom/icons';
import { progress } from '../rustbloom/table';
import { set, useStore, type Game, type Input } from '../store';
import { loadChoice } from '../consent';
import { Consent } from './Consent';
import { loadBest as loadFelled } from '../heavyhand/best';
import { HUNTS, load as loadHunts } from '../galehook/hunts';
import { loadBest } from '../wrecklight/best';
import { Rings } from './Core';
import { FullScreenButton } from './FullScreen';

const GAMES: { id: Game; name: string; pitch: string; other: Input; otherLabel: string; hidden?: true }[] = [
  { id: 'jarvis', name: 'JARVIS', pitch: 'A heads-up display you move by hand and pick out by eye.', other: 'demo', otherLabel: 'Watch the demo' },
  { id: 'rustbloom', name: 'RUSTBLOOM', pitch: 'Start with air, earth, fire and water. Combine them to make everything else.', other: 'mouse', otherLabel: TOUCH ? 'Play by touch' : 'Play with a mouse' },
  { id: 'palmstead', name: 'PALMSTEAD', pitch: 'A floating island to build on and break. No score, no rules.', other: 'mouse', otherLabel: TOUCH ? 'Play by touch' : 'Play with a mouse' },
  { id: 'wrecklight', name: 'WRECKLIGHT', pitch: 'A city without edges in the evening sun, new every time. Go where you like, mind the people, or do not, and take the short cut through the shops.', other: 'mouse', otherLabel: TOUCH ? 'Play by touch' : 'Play with keys' },
  { id: 'galehook', name: 'GALEHOOK', pitch: 'The lighthouses have walked off into the clouds. Swing after them and bring the lamps home.', other: 'mouse', otherLabel: TOUCH ? 'Play by touch' : 'Play with a mouse', hidden: true },
  { id: 'heavyhand', name: 'ATTACK ON TITAN', pitch: 'Stand as the Attack Titan at the breach. Hurl the district to hold the Walls.', other: 'mouse', otherLabel: TOUCH ? 'Play by touch' : 'Play with a mouse', hidden: true },
];
/** The way into the hidden menu: this many clicks or taps on the first name, each within this many ms of the last. */
const KNOCKS = 5, KNOCK_GAP = 700;

/** Real pictures of the 3D games; the other two are drawn from their own parts. */
function Art({ game }: { game: Game }) {
  return (
    <div className="art" aria-hidden="true">
      {game === 'jarvis' ? <Rings /> : game === 'rustbloom' ? <div className="cluster">{['air', 'fire', 'earth', 'water'].map((id) => <span key={id}><Icon id={id} /></span>)}</div>
        : <img src={`/menu/${game}.webp`} alt="" draggable={false} />}
    </div>
  );
}

export function Menu({ onStart, onCancel }: { onStart: (game: Game, input: Input) => void; onCancel: () => void }) {
  const phase = useStore((s) => s.phase), message = useStore((s) => s.message), error = useStore((s) => s.error), chosen = useStore((s) => s.game), hidden = useStore((s) => s.hidden);
  const busy = phase === 'loading', [asking, setAsking] = useState(() => loadChoice() === null);
  const done = useMemo<Partial<Record<Game, string>>>(() => {
    const { count, total } = progress(), best = loadBest(), felled = loadFelled(), { won } = loadHunts();
    return { rustbloom: count > 4 ? `${count} of ${total} found` : '', wrecklight: best > 2 ? `Best run ${best}` : '', galehook: won ? `${won} of ${HUNTS.length} hunts won` : '', heavyhand: felled ? `Most slain ${felled}` : '' };
  }, []);
  const knocks = useRef({ n: 0, at: 0 });
  const knock = (e: { timeStamp: number }) => {
    const k = knocks.current; k.n = e.timeStamp - k.at < KNOCK_GAP ? k.n + 1 : 1; k.at = e.timeStamp;
    if (k.n >= KNOCKS && !busy) { k.n = 0; set({ hidden: true, error: '' }); }
  };
  const leave = () => set({ hidden: false, error: '' });
  useEffect(() => {
    if (!hidden || busy) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') leave(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [hidden, busy]);
  return (
    <section key={String(hidden)} className={hidden ? 'menu pair' : 'menu'} aria-busy={busy}>
      {hidden && <button className="leave" disabled={busy} title="Main menu (Esc)" onClick={leave}>Main menu</button>}
      <FullScreenButton label />
      {GAMES.filter((g) => !!g.hidden === hidden).map((g) => {
        const touch = TOUCH && g.other === 'mouse', mine = busy && chosen === g.id;
        return (
          <article key={g.id} className={`door ${g.id}${mine ? ' chosen' : ''}`}>
            <Art game={g.id} />
            <h1 onClick={g.id === 'jarvis' ? knock : undefined}>{g.name}</h1>
            <p>{g.pitch}{done[g.id] && <small>{done[g.id]}</small>}</p>
            <dl>{CONTROLS[g.id].hands.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            <div className={touch ? 'go touch' : 'go'}>
              {mine ? <button onClick={onCancel}>Cancel</button> : <>
                <button className={touch ? '' : 'primary'} disabled={busy} onClick={() => onStart(g.id, 'camera')}>Play with camera</button>
                <button className={touch ? 'primary' : ''} disabled={busy} onClick={() => onStart(g.id, g.other)}>{g.otherLabel}</button>
              </>}
            </div>
          </article>
        );
      })}
      <p className={busy ? 'note busy' : 'note'} role="status">
        {error ? <strong>{error}</strong> : busy ? `${message || 'Starting'}...` : 'Video is processed on this device and is not recorded or sent anywhere.'}
        {!asking && !busy && <button className="cookies" onClick={() => setAsking(true)}>Cookie choices</button>}
      </p>
      {asking && !busy && <Consent onDone={() => setAsking(false)} />}
    </section>
  );
}
