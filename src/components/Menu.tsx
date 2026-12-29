import { FullScreenButton } from './FullScreen';
import { useStore, type Game, type Input } from '../store';

const GAMES: { id: Game; name: string; pitch: string; moves: [string, string][]; other: Input; otherLabel: string }[] = [
  {
    id: 'jarvis', name: 'JARVIS', pitch: 'A heads-up display you move by hand and pick out by eye.',
    moves: [['Pinch and drag', 'Move a panel'], ['Pinch and release', 'Press a button'], ['Both hands', 'Resize a panel'], ['Look', 'Focus a panel']],
    other: 'demo', otherLabel: 'Watch the demo',
  },
  {
    id: 'rustbloom', name: 'RUSTBLOOM', pitch: 'Four things are left in a drowned city. Combine them and grow it back.',
    moves: [['Pinch and drag', 'Move an element'], ['Drop on another', 'Combine them'], ['Double pinch', 'Duplicate it'], ['Drop on the shelf', 'Put it away']],
    other: 'mouse', otherLabel: 'Play with a mouse',
  },
  {
    id: 'palmstead', name: 'PALMSTEAD', pitch: 'An empty island and your bare hands. Raise a city.',
    moves: [['One to three fingers', 'Choose what to build'], ['Pinch and drag', 'Draw a road'], ['Pinch, pull up', 'Raise a building'], ['Hold a fist', 'Clear a plot'], ['Both hands', 'Move and turn']],
    other: 'mouse', otherLabel: 'Play with a mouse',
  },
];

export function Menu({ onStart }: { onStart: (game: Game, input: Input) => void }) {
  const phase = useStore((s) => s.phase), message = useStore((s) => s.message), error = useStore((s) => s.error), chosen = useStore((s) => s.game);
  const busy = phase === 'loading';
  return (
    <section className="menu">
      <FullScreenButton label />
      {GAMES.map((g) => (
        <article key={g.id} className={`door ${g.id}${busy && chosen === g.id ? ' chosen' : ''}`}>
          <h1>{g.name}</h1>
          <p>{g.pitch}</p>
          <dl>{g.moves.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          <div className="go">
            <button className="primary" disabled={busy} onClick={() => onStart(g.id, 'camera')}>Play with camera</button>
            <button disabled={busy} onClick={() => onStart(g.id, g.other)}>{g.otherLabel}</button>
          </div>
        </article>
      ))}
      <p className="note" role="status">
        {error ? <strong>{error}</strong> : busy ? `${message || 'Starting'}...` : 'Video is processed on this computer and is not recorded or sent anywhere.'}
      </p>
    </section>
  );
}
