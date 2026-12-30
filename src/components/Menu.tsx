import { useMemo, useState } from 'react';
import { CONTROLS } from '../controls';
import { TOUCH } from '../interaction';
import { Icon } from '../rustbloom/icons';
import { progress } from '../rustbloom/table';
import { useStore, type Game, type Input } from '../store';
import { loadChoice } from '../consent';
import { Consent } from './Consent';
import { loadBest as loadFelled } from '../heavyhand/best';
import { HUNTS, load as loadHunts } from '../galehook/hunts';
import { loadBest } from '../wrecklight/best';
import { Rings } from './Core';
import { FullScreenButton } from './FullScreen';

const GAMES: { id: Game; name: string; pitch: string; other: Input; otherLabel: string }[] = [
  { id: 'jarvis', name: 'JARVIS', pitch: 'A heads-up display you move by hand and pick out by eye.', other: 'demo', otherLabel: 'Watch the demo' },
  { id: 'rustbloom', name: 'RUSTBLOOM', pitch: 'Four things are left in a drowned city. Combine them and grow it back.', other: 'mouse', otherLabel: TOUCH ? 'Play by touch' : 'Play with a mouse' },
  { id: 'palmstead', name: 'PALMSTEAD', pitch: 'A floating island to build on and break. No score, no rules.', other: 'mouse', otherLabel: TOUCH ? 'Play by touch' : 'Play with a mouse' },
  { id: 'wrecklight', name: 'WRECKLIGHT', pitch: 'A road through deep space, and a lot of things in the way. Hit them.', other: 'mouse', otherLabel: TOUCH ? 'Play by touch' : 'Play with keys' },
  { id: 'galehook', name: 'GALEHOOK', pitch: 'The lighthouses have walked off into the clouds. Swing after them and bring the lamps home.', other: 'mouse', otherLabel: TOUCH ? 'Play by touch' : 'Play with a mouse' },
  { id: 'heavyhand', name: 'ATTACK ON TITAN', pitch: 'Stand as the Attack Titan at the breach. Hurl the district to hold the Walls.', other: 'mouse', otherLabel: TOUCH ? 'Play by touch' : 'Play with a mouse' },
];

/** Real pictures of the 3D games; the other two are drawn from their own parts. */
function Art({ game }: { game: Game }) {
  return (
    <div className="art" aria-hidden="true">
      {game === 'jarvis' ? <Rings /> : game === 'rustbloom' ? <div className="cluster">{['rain', 'spark', 'spore', 'scrap'].map((id) => <span key={id}><Icon id={id} /></span>)}</div>
        : <img src={`/menu/${game}.webp`} alt="" draggable={false} />}
    </div>
  );
}

export function Menu({ onStart, onCancel }: { onStart: (game: Game, input: Input) => void; onCancel: () => void }) {
  const phase = useStore((s) => s.phase), message = useStore((s) => s.message), error = useStore((s) => s.error), chosen = useStore((s) => s.game);
  const busy = phase === 'loading', [asking, setAsking] = useState(() => loadChoice() === null);
  const done = useMemo<Partial<Record<Game, string>>>(() => {
    const { count, total } = progress(), best = loadBest(), felled = loadFelled(), { won } = loadHunts();
    return { rustbloom: count > 4 ? `${count} of ${total} found` : '', wrecklight: best > 2 ? `Best run ${best}` : '', galehook: won ? `${won} of ${HUNTS.length} hunts won` : '', heavyhand: felled ? `Most slain ${felled}` : '' };
  }, []);
  return (
    <section className="menu" aria-busy={busy}>
      <FullScreenButton label />
      {GAMES.map((g) => {
        const touch = TOUCH && g.other === 'mouse', mine = busy && chosen === g.id;
        return (
          <article key={g.id} className={`door ${g.id}${mine ? ' chosen' : ''}`}>
            <Art game={g.id} />
            <h1>{g.name}</h1>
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
