import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Rustbloom } from './rustbloom/Rustbloom';
import { useFullScreenKey } from './components/FullScreen';
import { Jarvis } from './components/Jarvis';
import { Menu } from './components/Menu';
import { Notice, Safety, Waiting } from './components/Safety';
import { Engine } from './engine';
import { useStore, type Game } from './store';

/** Loaded only when chosen, because the 3D engine is large. */
const Palmstead = lazy(() => import('./palmstead/Palmstead'));
const Wrecklight = lazy(() => import('./wrecklight/Wrecklight'));
const Galehook = lazy(() => import('./galehook/Galehook'));
const Heavyhand = lazy(() => import('./heavyhand/Heavyhand'));
const NAMES: Record<Game, string> = { jarvis: 'JARVIS', rustbloom: 'Rustbloom', palmstead: 'Palmstead', wrecklight: 'Wrecklight', galehook: 'Galehook', heavyhand: 'Attack on Titan' };

export function App() {
  const video = useRef<HTMLVideoElement>(null), back = useRef<HTMLCanvasElement>(null), front = useRef<HTMLCanvasElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const phase = useStore((s) => s.phase), source = useStore((s) => s.source), game = useStore((s) => s.game);

  useEffect(() => {
    const e = new Engine({ video: video.current!, back: back.current!, front: front.current! });
    setEngine(e);
    if (new URLSearchParams(location.search).has('demo')) e.start('jarvis', 'demo');
    return () => e.destroy();
  }, []);

  useFullScreenKey();
  const running = phase === 'running' && !!engine && !!game, exit = () => engine?.stop();
  useEffect(() => { document.title = running ? NAMES[game] : 'Hands on: JARVIS, Rustbloom, Palmstead, Wrecklight, Galehook, Attack on Titan'; }, [running, game]);
  return (
    <main className={`stage ${source ?? 'idle'} ${running ? game : ''}`}>
      <video ref={video} playsInline muted aria-hidden="true" />
      <div className="grade" />
      <canvas ref={back} aria-hidden="true" />
      {!running ? <Menu onStart={(g, input) => engine?.start(g, input)} onCancel={() => engine?.cancel()} /> : (
        <Safety key={game} onExit={exit}>
          <Suspense fallback={<Waiting name={NAMES[game]} />}>
            {game === 'jarvis' ? <Jarvis engine={engine} /> : game === 'palmstead' ? <Palmstead onExit={exit} />
              : game === 'wrecklight' ? <Wrecklight onExit={exit} /> : game === 'galehook' ? <Galehook onExit={exit} /> : game === 'heavyhand' ? <Heavyhand onExit={exit} /> : <Rustbloom onExit={exit} />}
          </Suspense>
          <Notice onExit={exit} />
        </Safety>
      )}
      <canvas ref={front} className="front" aria-hidden="true" />
    </main>
  );
}
