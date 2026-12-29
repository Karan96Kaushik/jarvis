import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Rustbloom } from './rustbloom/Rustbloom';
import { useFullScreenKey } from './components/FullScreen';
import { Jarvis } from './components/Jarvis';
import { Menu } from './components/Menu';
import { Engine } from './engine';
import { useStore } from './store';

/** Loaded only when chosen, because the 3D engine is large. */
const Palmstead = lazy(() => import('./palmstead/Palmstead'));
const Wrecklight = lazy(() => import('./wrecklight/Wrecklight'));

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
  const running = phase === 'running' && engine;
  return (
    <main className={`stage ${source ?? 'idle'} ${running ? game : ''}`}>
      <video ref={video} playsInline muted aria-hidden="true" />
      <div className="grade" />
      <canvas ref={back} aria-hidden="true" />
      {!running ? <Menu onStart={(g, input) => engine?.start(g, input)} />
        : game === 'jarvis' ? <Jarvis engine={engine} />
        : game === 'palmstead' ? <Suspense fallback={null}><Palmstead onExit={() => engine.stop()} /></Suspense> : game === 'wrecklight' ? <Suspense fallback={null}><Wrecklight onExit={() => engine.stop()} /></Suspense> : <Rustbloom onExit={() => engine.stop()} />}
      <canvas ref={front} className="front" aria-hidden="true" />
    </main>
  );
}
