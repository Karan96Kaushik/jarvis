import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { FullScreenButton } from '../components/FullScreen';
import { Help, HelpButton, QualityChoice, useHelp } from '../components/Help';
import { setHandler, TOUCH } from '../interaction';
import { loadQuality, saveQuality, type Quality } from '../quality';
import { get, useStore } from '../store';
import { Builder, TOOLS, type Tool } from './builder';
import { TALLEST } from './city';
import type { Pose } from './poses';
import { RoomLight } from './room';
import { World } from './world';

const ROOM_GAP = 700;    // ms between looks at the room's light
const DAY_KEY = 'palmstead.day.v1';
const CAMERA_GAP = 24;   // ms between pictures while the camera runs, leaving graphics time for hand tracking

export default function Palmstead({ onExit }: { onExit: () => void }) {
  const [builder] = useState(() => new Builder());
  const { tool, news, placing } = useSyncExternalStore(builder.subscribe, builder.get);
  const source = useStore((s) => s.source);
  const canvas = useRef<HTMLCanvasElement>(null), label = useRef<HTMLParagraphElement>(null);
  const debug = useRef<HTMLPreElement>(null), signs = useRef<HTMLParagraphElement>(null), view3d = useRef<World | null>(null);
  const [help, setHelp] = useHelp(), [quality, setQuality] = useState<Quality>(loadQuality);
  const [passing, setPassing] = useState(() => { try { return localStorage.getItem(DAY_KEY) === 'on'; } catch { return false; } });
  const [failed, setFailed] = useState(false), [debugging, setDebugging] = useState(false), [overCamera, setOverCamera] = useState(source === 'camera');

  useEffect(() => {
    const view = canvas.current!, camera = source === 'camera';
    let world: World;
    try { world = new World(view, builder.city, !camera, TOUCH, quality); } catch (e) { console.error(e); setFailed(true); return; }
    view3d.current = world;
    builder.attach(world, camera); setHandler(builder);
    if (TOUCH && !camera) builder.say('One finger builds. Two fingers move, zoom and turn.');
    if (import.meta.env.DEV) Object.assign(window, { palmstead: { builder, world } });   // for testing in the console

    const room = camera ? new RoomLight(document.querySelector<HTMLVideoElement>('.stage > video')!) : null; let looked = 0;
    let drawn = 0, frames = 0, spent = 0, counted = performance.now(), turning: { x: number; y: number } | null = null;
    builder.frame = (now) => {
      if (camera && now - drawn < CAMERA_GAP) return;
      drawn = now;
      builder.tick(now);
      const raised = builder.raising();
      const began = performance.now();
      if (room && world.clear && now - looked > ROOM_GAP) { looked = now; world.scenery.match(room.read()); }
      world.mark(builder.marks()); world.frame(now);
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
        const text = `${raised.floors} ${raised.floors === 1 ? 'floor' : 'floors'}${raised.floors >= TALLEST ? ', the limit' : ''}`;
        if (tag.textContent !== text) tag.textContent = text;
      }
    };

    // The mouse: left builds (through the shared pinch code), right turns, the wheel zooms.
    const down = (e: PointerEvent) => { if (e.button === 2) { turning = { x: e.clientX, y: e.clientY }; view.setPointerCapture(e.pointerId); } };
    const move = (e: PointerEvent) => {
      if (!turning) { if (e.pointerType !== 'touch') builder.pointAt({ x: e.clientX, y: e.clientY }); return; }
      world.orbit(e.clientX - turning.x, e.clientY - turning.y); turning = { x: e.clientX, y: e.clientY };
    };
    const up = (e: PointerEvent) => { if (e.button === 2) turning = null; };
    const leave = () => builder.pointAt(null), menu = (e: Event) => e.preventDefault();
    const wheel = (e: WheelEvent) => { e.preventDefault(); world.zoom(Math.exp(e.deltaY * .0012), { x: e.clientX, y: e.clientY }); };
    const resize = () => world.resize(), save = () => builder.save(), hide = () => { if (document.hidden) save(); };   // phones often never send pagehide
    const keys = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'z' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); builder.undo(); return; }
      if ((e.target as Element).closest('input') || e.repeat) return;
      const t = !e.metaKey && !e.ctrlKey && !e.altKey ? TOOLS[+e.key - 1] : undefined;
      if (t) builder.pick(t.id);
      if (e.key.toLowerCase() === 'd' && !e.metaKey && !e.ctrlKey) setDebugging((on) => !on);
    };
    view.addEventListener('pointerdown', down); view.addEventListener('pointermove', move); view.addEventListener('pointerup', up);
    view.addEventListener('pointerleave', leave); view.addEventListener('contextmenu', menu); view.addEventListener('wheel', wheel, { passive: false });
    addEventListener('resize', resize); addEventListener('keydown', keys); addEventListener('pagehide', save); document.addEventListener('visibilitychange', hide);
    return () => {
      builder.frame = undefined;
      setHandler(null); builder.save(); builder.attach(null); view3d.current = null; world.dispose();
      view.removeEventListener('pointerdown', down); view.removeEventListener('pointermove', move); view.removeEventListener('pointerup', up);
      view.removeEventListener('pointerleave', leave); view.removeEventListener('contextmenu', menu); view.removeEventListener('wheel', wheel);
      removeEventListener('resize', resize); removeEventListener('keydown', keys); removeEventListener('pagehide', save); document.removeEventListener('visibilitychange', hide);
    };
  }, [builder, source, quality]);
  useEffect(() => { const w = view3d.current; if (!w) return; w.clear = overCamera; if (!overCamera) w.scenery.match(null); }, [overCamera, source, quality]);
  useEffect(() => {
    if (view3d.current) view3d.current.scenery.running = passing && !overCamera;
    try { localStorage.setItem(DAY_KEY, passing ? 'on' : 'off'); } catch { /* private window */ }
  }, [passing, overCamera, source, quality]);

  const chosen = TOOLS.find((t) => t.id === tool)!, camera = source === 'camera';
  const button = (t: (typeof TOOLS)[number]) => (
    <button key={t.id} data-tap title={`${t.name} (${TOOLS.indexOf(t) + 1})`} aria-pressed={tool === t.id} onClick={() => builder.pick(t.id)}>
      <Icon tool={t.id} />{camera && t.sign && <Sign pose={t.sign} />}<b>{t.name}</b>
    </button>
  );
  return (
    <>
      <canvas key={quality} ref={canvas} className="palmstead-view" aria-label="Your city" />
      <p ref={label} className="floors" hidden />
      <header className="palmstead-top">
        <button data-tap onClick={onExit}>Menu</button>
        <span className="spacer" />
        {camera && <button data-tap aria-pressed={overCamera} onClick={() => setOverCamera(!overCamera)}>{overCamera ? 'Hide camera' : 'Show camera'}</button>}
        {camera ? <button data-tap onClick={() => builder.placeAgain()}>Move<em> city</em></button> : <button data-tap onClick={() => builder.centre()}>Reset<em> view</em></button>}
        {/* Over the camera the city takes its light from the room instead. */}
        {!overCamera && <button data-tap onClick={() => { setPassing(false); builder.nextSky(); }}><em>Change </em>sky</button>}
        {!overCamera && <button data-tap aria-pressed={passing} title="Let a day go by, about four minutes long" onClick={() => setPassing(!passing)}><em>Pass </em>time</button>}
        <FullScreenButton onRefused={(why) => builder.say(why)} />
        <HelpButton onOpen={() => setHelp(true)} />
        {camera && <Feed />}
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
        <p>{failed ? 'This browser could not start 3D graphics.' : camera ? chosen.how : mouseWords(chosen.how)}</p>
        <div>
          <div role="toolbar" aria-label="Build">{TOOLS.slice(0, 4).map(button)}<button data-tap className="big" onClick={() => builder.fill()}>Fill the island</button></div>
          <div role="toolbar" aria-label="Break" className="break">{TOOLS.slice(4).map(button)}<button data-tap className="big" onClick={() => builder.breakAll()}>Break it all</button></div>
          <button data-tap className="big undo" onClick={() => builder.undo()}>Undo</button>
        </div>
      </footer>
      {help && <Help game="palmstead" onClose={() => setHelp(false)}><QualityChoice value={quality} onChange={(q) => { saveQuality(q); setQuality(q); }} /></Help>}
      {news && <div key={news.key} className="announce" role="status"><p>{news.text}</p></div>}
    </>
  );
}

function report(builder: Builder, world: World, fps: number, cost: number) {
  const { tel, source } = get(), { calls, triangles, bits, falling, ratio, glow, corners, gpu } = world.load();
  const hand = (id: 0 | 1) => builder.signOf(`hand${id}`) ?? 'not seen';
  return [
    `Picture   ${fps.toFixed(0)} fps, ${cost.toFixed(1)} ms of processor each`, `Graphics  ${gpu}`, `Effects   ${[glow && 'glow', corners && 'corner shadows'].filter(Boolean).join(', ') || 'none'}`, `Drawing   ${calls} calls, ${triangles.toLocaleString('en-GB')} triangles, sharpness ${ratio.toFixed(2)}`, `Rubble    ${bits} pieces, ${falling} toppling`,
    ...(source === 'camera' ? [`Camera    ${tel.camRate} fps, brightness ${Math.round(tel.light ?? 0)}`, `Tracking  ${tel.hands} hands, ${tel.handRate} a second, ${tel.handDelay} ms late`, `Left      ${hand(0)}`, `Right     ${hand(1)}`] : []),
    `Now       ${builder.doing()}`,
  ].join('\n');
}

/** The same hint for people without a camera. */
const mouseWords = (how: string) => how.replace('Make a fist, any time. Sweep it to keep smashing.', TOUCH ? 'Tap. Drag to keep smashing.' : 'Click. Drag to keep smashing.').replace(/Pinch/g, 'Press').replace('Press and sweep', 'Drag').replace('Press and draw', 'Drag');

const ICONS: Record<Tool, string> = {
  town: 'M3 27V14l6-5 6 5v13zM17 27V8h8v19zM27 27V16h4v11z', tower: 'M11 29V9l3-3V1h2v5l3 3v20zM6 29V18h3v11zM21 29V15h4v14z', road: 'M12 2h3v6h-3zM17 2h3l8 27h-5zM12 2 4 29h5L15 2zM14.5 12h3v6h-3zM14.5 22h3v7h-3z',
  tree: 'M16 1l7 10h-4l6 9h-7v9h-4v-9H7l6-9H9z', smash: 'M16 1l3 9 8-6-4 9 9 1-8 5 6 8-9-3-1 7-5-6-6 6v-8l-9 1 7-6-7-6 9 1-2-9 7 6z',
  meteor: 'M30 1 17 7l5-6L9 11a10 10 0 1 0 13 13L31 10l-6 5z', twister: 'M3 3h26v4H3zM7 9h20v4H7zM10 15h14v4H10zM12 21h8v3h-8zM13 26h5v4h-3z',
};
const Icon = ({ tool }: { tool: Tool }) => <svg className="icon" viewBox="0 0 32 32" aria-hidden="true"><path d={ICONS[tool]} /></svg>;

function Feed() {
  const source = useStore((s) => s.source), rate = useStore((s) => s.tel.handRate), light = useStore((s) => s.tel.light);
  return (
    <span className={source === 'camera' ? 'on' : 'sim'}>
      {source === 'camera' ? `Hands ${rate}/s` : 'Mouse'}{light !== null && light < 60 ? ', too dark' : ''}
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
