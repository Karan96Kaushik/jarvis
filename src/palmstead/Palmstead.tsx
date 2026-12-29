import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { FullScreenButton } from '../components/FullScreen';
import { setHandler } from '../interaction';
import { get, useStore } from '../store';
import { Builder, TOOLS } from './builder';
import { TIERS } from './city';
import type { Pose } from './poses';
import { World } from './world';

const CAMERA_GAP = 24;   // ms between pictures while the camera runs, leaving graphics time for hand tracking

export default function Palmstead({ onExit }: { onExit: () => void }) {
  const [builder] = useState(() => new Builder());
  const { tool, stats, news, placing } = useSyncExternalStore(builder.subscribe, builder.get);
  const source = useStore((s) => s.source);
  const canvas = useRef<HTMLCanvasElement>(null), label = useRef<HTMLParagraphElement>(null);
  const debug = useRef<HTMLPreElement>(null), signs = useRef<HTMLParagraphElement>(null), view3d = useRef<World | null>(null);
  const [failed, setFailed] = useState(false), [debugging, setDebugging] = useState(false), [overCamera, setOverCamera] = useState(source === 'camera');

  useEffect(() => {
    const view = canvas.current!, camera = source === 'camera';
    let world: World;
    try { world = new World(view, builder.city, camera ? 1 : 1.5); } catch (e) { console.error(e); setFailed(true); return; }
    view3d.current = world;
    builder.attach(world, camera); setHandler(builder);
    if (import.meta.env.DEV) Object.assign(window, { palmstead: { builder, world } });   // for testing in the console

    let drawn = 0, frames = 0, spent = 0, counted = performance.now(), turning: { x: number; y: number } | null = null;
    builder.frame = (now) => {
      if (camera && now - drawn < CAMERA_GAP) return;
      drawn = now;
      builder.tick(now);
      const marks = builder.marks(), raised = marks.find((m) => m.floors);
      const began = performance.now();
      world.mark(marks); world.frame(now);
      frames++; spent += performance.now() - began;
      if (now - counted > 500) {
        if (debug.current) debug.current.textContent = report(builder, world, frames / (now - counted) * 1000, spent / frames);
        frames = spent = 0; counted = now;
      }
      if (signs.current) {
        const left = builder.signOf('hand0'), right = builder.signOf('hand1');
        const text = [left && `Left: ${left}`, right && `Right: ${right}`].filter(Boolean).join('   ') || 'Show your hands to the camera';
        if (signs.current.textContent !== text) signs.current.textContent = text;
      }
      const tag = label.current!;
      tag.hidden = !raised;
      if (raised) {
        const p = world.above(raised.cell);
        tag.style.translate = `${p.x}px ${p.y}px`;
        const text = `${raised.floors} ${raised.floors === 1 ? 'floor' : 'floors'}${raised.floors >= builder.city.cap ? ', the limit for now' : ''}`;
        if (tag.textContent !== text) tag.textContent = text;
      }
    };

    // The mouse: left builds (through the shared pinch code), right turns, the wheel zooms.
    const down = (e: PointerEvent) => { if (e.button === 2) { turning = { x: e.clientX, y: e.clientY }; view.setPointerCapture(e.pointerId); } };
    const move = (e: PointerEvent) => {
      if (!turning) { builder.pointAt({ x: e.clientX, y: e.clientY }); return; }
      world.orbit(e.clientX - turning.x, e.clientY - turning.y); turning = { x: e.clientX, y: e.clientY };
    };
    const up = (e: PointerEvent) => { if (e.button === 2) turning = null; };
    const leave = () => builder.pointAt(null), menu = (e: Event) => e.preventDefault();
    const wheel = (e: WheelEvent) => { e.preventDefault(); world.zoom(Math.exp(e.deltaY * .0012), { x: e.clientX, y: e.clientY }); };
    const resize = () => world.resize(), save = () => builder.save();
    const keys = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'z' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); builder.undo(); return; }
      const t = !e.metaKey && !e.ctrlKey && !e.altKey ? TOOLS[+e.key - 1] : undefined;
      if (t) builder.pick(t.id);
      if (e.key.toLowerCase() === 'd' && !e.metaKey && !e.ctrlKey) setDebugging((on) => !on);
    };
    view.addEventListener('pointerdown', down); view.addEventListener('pointermove', move); view.addEventListener('pointerup', up);
    view.addEventListener('pointerleave', leave); view.addEventListener('contextmenu', menu); view.addEventListener('wheel', wheel, { passive: false });
    addEventListener('resize', resize); addEventListener('keydown', keys); addEventListener('pagehide', save);
    return () => {
      builder.frame = undefined;
      setHandler(null); builder.save(); builder.attach(null); view3d.current = null; world.dispose();
      view.removeEventListener('pointerdown', down); view.removeEventListener('pointermove', move); view.removeEventListener('pointerup', up);
      view.removeEventListener('pointerleave', leave); view.removeEventListener('contextmenu', menu); view.removeEventListener('wheel', wheel);
      removeEventListener('resize', resize); removeEventListener('keydown', keys); removeEventListener('pagehide', save);
    };
  }, [builder, source]);
  useEffect(() => { if (view3d.current) view3d.current.clear = overCamera; }, [overCamera, source]);

  const next = TIERS[stats.tier + 1];
  return (
    <>
      <canvas ref={canvas} className="palmstead-view" aria-label="Your city" />
      <p ref={label} className="floors" hidden />
      <header className="palmstead-top">
        <button data-tap onClick={onExit}>Menu</button>
        <h1>{TIERS[stats.tier].name}</h1>
        <dl>
          <div><dt>People</dt><dd>{stats.people}{next && <small> / {next.at}</small>}</dd></div>
          <div><dt>Jobs</dt><dd>{stats.jobs}</dd></div>
        </dl>
        <span className="spacer" />
        {source === 'camera' && <button data-tap aria-pressed={overCamera} onClick={() => setOverCamera(!overCamera)}>{overCamera ? 'Hide camera' : 'Show camera'}</button>}
        <button data-tap onClick={() => builder.placeAgain()}>Move city</button>
        <button data-tap onClick={() => builder.undo()}>Undo</button>
        <Restart onSure={() => builder.restart()} />
        <button data-tap aria-pressed={debugging} onClick={() => setDebugging(!debugging)}>Debug</button>
        <FullScreenButton onRefused={(why) => builder.say(why)} />
        <Feed />
      </header>
      {source === 'camera' && <p ref={signs} className="signs" />}
      {debugging && <pre ref={debug} className="debug">Measuring...</pre>}
      {placing && !failed && (
        <section className="placing">
          <p>Put the city where you want it.</p>
          <ul><li>Pinch and drag to move it.</li><li>Pinch with both hands to resize and turn it.</li><li>Hold up an open palm to set it down.</li></ul>
          <button data-tap onClick={() => builder.setDown()}>Set it down here</button>
        </section>
      )}
      <footer className="palmstead-tools" hidden={placing}>
        <p>{failed ? 'This browser could not start 3D graphics.' : stats.advice}</p>
        <div role="toolbar" aria-label="What to build">
          {TOOLS.map((t) => (
            <button key={t.id} data-tap aria-pressed={tool === t.id} onClick={() => builder.pick(t.id)}>
              <Sign pose={t.sign} /><b>{t.name}</b><span>{t.how}</span>
            </button>
          ))}
        </div>
      </footer>
      {news && <div key={news.key} className={news.big ? 'announce found' : 'announce'} role="status"><p>{news.text}</p></div>}
    </>
  );
}

function report(builder: Builder, world: World, fps: number, cost: number) {
  const { tel, source } = get(), { calls, triangles } = world.load();
  const hand = (id: 0 | 1) => builder.signOf(`hand${id}`) ?? 'not seen';
  return [
    `Picture   ${fps.toFixed(0)} fps, ${cost.toFixed(1)} ms each`, `Drawing   ${calls} calls, ${triangles.toLocaleString('en-GB')} triangles`,
    ...(source === 'camera' ? [`Camera    ${tel.camRate} fps, brightness ${Math.round(tel.light ?? 0)}`, `Tracking  ${tel.hands} hands, ${tel.handRate} a second, ${tel.handDelay} ms late`, `Left      ${hand(0)}`, `Right     ${hand(1)}`] : []),
    `Now       ${builder.doing()}`,
  ].join('\n');
}

function Restart({ onSure }: { onSure: () => void }) {
  const [sure, setSure] = useState(false);
  useEffect(() => { if (sure) { const t = setTimeout(() => setSure(false), 4000); return () => clearTimeout(t); } }, [sure]);
  return <button data-tap onClick={() => { if (sure) onSure(); setSure(!sure); }}>{sure ? 'Erase this city?' : 'Start over'}</button>;
}

function Feed() {
  const source = useStore((s) => s.source), rate = useStore((s) => s.tel.handRate), light = useStore((s) => s.tel.light);
  return (
    <span className={source === 'camera' ? 'on' : 'sim'}>
      {source === 'camera' ? `Hands ${rate}` : 'Mouse'}{light !== null && light < 60 ? ', too dark' : ''}
    </span>
  );
}

/** A small hand showing which fingers to hold up. */
function Sign({ pose }: { pose: Exclude<Pose, null | 'palm'> }) {
  const up = { one: '1000', two: '1100', three: '1110', little: '0001', fist: '0000' }[pose];
  return (
    <svg className="sign" viewBox="0 0 36 40" aria-hidden="true">
      {[...up].map((f, i) => <rect key={i} x={9 + i * 6} width="5" y={f === '1' ? [4, 1, 4, 8][i] : 17} height={f === '1' ? 24 : 9} className={f === '1' ? 'up' : ''} />)}
      <path d="M9 24h23v9l-5 6H15l-6-7-6-9 3-3z" />
    </svg>
  );
}
