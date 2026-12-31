import { useEffect, useRef, useState } from 'react';
import { FullScreenButton } from '../components/FullScreen';
import { Help, HelpButton, QualityChoice, useHelp } from '../components/Help';
import { GpuClock } from '../gpu';
import { setHandler, TOUCH } from '../interaction';
import { loadQuality, saveQuality, type Quality } from '../quality';
import { useStore } from '../store';
import type { Pt } from '../tracking/types';
import { loadBest, saveBest } from './best';
import { loadKit, type Kit } from './kit';
import { drawMap } from './minimap';
import { Pilot } from './pilot';
import { Race, SIGNS, type Craft } from './race';
import { Street } from './street';

const CAMERA_GAP = 24;   // ms between pictures while the camera runs, leaving graphics time for hand tracking
const KEYS = ['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's', 'q', 'e', ' ', 'shift'];
const HOW = {
  camera: 'Hold up both fists like a steering wheel to drive, and tilt to turn. Open both hands to stop, or just one to reverse.',
  touch: 'Hold a finger down to drive, and slide it to turn. Lift it to stop.', keys: 'Arrow keys or W, A, S and D drive. Down brakes, then reverses.',
};
/** Shown after a few seconds against a wall. */
const FREE = { camera: 'Stuck? Open one hand to reverse, and tilt to turn.', touch: 'Stuck? Hold Reverse and slide to turn.', keys: 'Stuck? Press Down or S to reverse.' };
const GEARS = { drive: 'Drive', stop: 'Stop', reverse: 'Reverse' };
/** What to call each building after driving through it, in the order of its sign. */
const PLACES: Record<typeof SIGNS[number], string> = { MARKET: 'market', BAKERY: 'bakery', BOOKS: 'bookshop', RECORDS: 'record shop', FLOWERS: 'florist', GROCER: 'grocer', 'CAFÉ': 'café', TOYS: 'toy shop' };

export default function Wrecklight({ onExit }: { onExit: () => void }) {
  const camera = useStore((s) => s.source) === 'camera';
  const view = useRef<HTMLCanvasElement>(null), speed = useRef<HTMLSpanElement>(null), count = useRef<HTMLSpanElement>(null), best = useRef<HTMLElement>(null), folk = useRef<HTMLElement>(null);
  const combo = useRef<HTMLParagraphElement>(null), hint = useRef<HTMLParagraphElement>(null), wheel = useRef<SVGSVGElement>(null), gear = useRef<HTMLElement>(null), map = useRef<HTMLCanvasElement>(null), debug = useRef<HTMLPreElement>(null);
  const [quality, setQuality] = useState<Quality>(loadQuality), how = camera ? 'camera' : TOUCH ? 'touch' : 'keys';
  const [race] = useState(() => { const r = new Race(Math.random, camera || TOUCH || quality === 'fast' ? .72 : 1); r.best = loadBest(); return r; }), [pilot] = useState(() => new Pilot()), street = useRef<Street | null>(null);
  const [craft, setCraft] = useState<Craft>('car'), [see, setSee] = useState(camera), [failed, setFailed] = useState(''), [kit, setKit] = useState<Kit | null>(null), [debugging, setDebugging] = useState(false);

  const [help, setHelp] = useHelp(), [paused, setPaused] = useState(false), still = useRef(false);
  still.current = help || paused;

  // The people, cars and street objects, about 700 KB.
  useEffect(() => { let here = true; loadKit(TOUCH).then((k) => { if (here) setKit(k); }, (e) => { console.error(e); if (here) setFailed('The city did not load. Check your connection, then open the game again.'); }); return () => { here = false; }; }, []);

  useEffect(() => {
    if (!kit) return;
    const canvas = view.current!;
    let world: Street;
    try { world = new Street(canvas, kit, race, camera, TOUCH || quality === 'fast', quality); } catch (e) { console.error(e); setFailed('This browser could not start 3D graphics.'); return; }
    street.current = world; setHandler(pilot);
    if (import.meta.env.DEV) Object.assign(window, { wrecklight: { race, pilot, world } });   // for testing in the console

    const clock = new GpuClock(canvas.getContext('webgl2')); let resized = false;
    let last = 0, mouse: Pt | null = null, told = 0, shown = 0, frames = 0, spent = 0, lastCombo = 0, driving = 0, through = 0, telling = 0, freed = 0;
    const text = (el: HTMLElement | null, t: string) => { if (el && el.textContent !== t) el.textContent = t; };
    pilot.frame = (now) => {
      if (camera && now - last < CAMERA_GAP) return;
      const gap = now - (last || now), dt = Math.max(0, Math.min(gap / 1000, .1)), began = performance.now(); last = now;
      // While paused the last picture simply stays up, and is drawn again only if the window changes.
      if (still.current) { if (resized) { resized = false; world.frame(0, 0); } shown = now; frames = spent = 0; return; }
      const input = pilot.read(dt, mouse);
      race.step(dt, input); if (debug.current) clock.begin(); world.frame(dt, gap); clock.end();
      frames++; spent += performance.now() - began;

      const w = pilot.wheel, el = wheel.current;
      if (el) { el.style.display = w ? '' : 'none'; if (w) el.style.transform = `translate(${w.x}px, ${w.y}px) rotate(${w.turn}rad) scale(${w.size / 84})`; const g = pilot.showing ?? 'stop'; if (el.dataset.gear !== g) el.dataset.gear = g; }
      if (now - told > 90) {
        told = now; driving = input.hands ? driving + 1 : 0;
        text(speed.current, String(Math.round(Math.abs(race.speed) * 3.6))); const g = pilot.showing ?? 'stop'; text(gear.current, GEARS[g]); if (gear.current) gear.current.dataset.gear = g; if (map.current) drawMap(map.current, race); text(count.current, String(race.smashed)); text(best.current, race.best > 2 ? `smashed, best run ${race.best}` : 'smashed'); text(folk.current, race.people ? `${race.people} ${race.people > 1 ? 'people' : 'person'} hit` : '');
        if (race.through > through && race.inside) { through = race.through; telling = now + 1800; text(combo.current, `Through the ${PLACES[SIGNS[race.inside.word]]}`); lastCombo = 0; }
        if (combo.current && now > telling) { combo.current.style.opacity = race.combo > 4 ? '1' : '0'; if (race.combo > 4 && race.combo !== lastCombo) text(combo.current, `${race.combo} in a row`); lastCombo = race.combo; } else if (combo.current) combo.current.style.opacity = '1';
        if (hint.current) { const stuck = race.stuck > 1.6; if (stuck) freed = now + 2500; text(hint.current, now < freed ? FREE[how] : HOW[how]); hint.current.style.opacity = driving > 70 && now > freed ? '0' : '1'; }   // about six seconds
      }
      if (now - shown > 500) {
        const l = world.load();
        if (debug.current) debug.current.textContent = `Picture   ${(frames / (now - shown) * 1000).toFixed(0)} fps, ${(spent / frames).toFixed(1)} ms of processor each\nGraphics  ${clock.text}\nDrawing   ${l.calls} calls, ${l.triangles.toLocaleString('en-GB')} triangles, sharpness ${l.ratio.toFixed(2)}, quality ${l.level}\nCity      ${l.blocks} blocks, ${l.reach.toFixed(0)} m each way, ${l.things} things, ${l.shards} pieces\nSteering  ${input.steer.toFixed(2)}, ${pilot.showing ?? 'nobody driving'}, lift ${input.lift.toFixed(2)}${input.boost ? ', boost' : ''}`;
        shown = now; frames = spent = 0;
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase(), down = e.type === 'keydown';
      if (KEYS.includes(k)) { e.preventDefault(); if (down) (document.activeElement as HTMLElement | null)?.blur?.(); pilot.key(k, down); }
      if (down && !e.repeat && k === 'c') setCraft((c) => (c === 'car' ? 'ship' : 'car'));
      if (down && !e.repeat && k === 'p') setPaused((p) => !p);
      if (down && !e.repeat && k === 'i') setDebugging((on) => !on);
    };
    const move = (e: PointerEvent) => { if (e.pointerType !== 'touch') mouse = { x: e.clientX, y: e.clientY }; };
    const down = (e: PointerEvent) => { if (e.pointerType !== 'touch') mouse = { x: e.clientX, y: e.clientY }; };
    const leave = () => { saveBest(race.best); if (document.hidden) setPaused(true); }; document.addEventListener('visibilitychange', leave); addEventListener('pagehide', leave);
    const resize = () => { world.resize(); resized = true; }, menu = (e: Event) => e.preventDefault(), release = () => pilot.release();
    addEventListener('keydown', key); addEventListener('keyup', key); addEventListener('resize', resize); addEventListener('blur', release); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerdown', down); canvas.addEventListener('contextmenu', menu);
    return () => {
      saveBest(race.best); document.removeEventListener('visibilitychange', leave); removeEventListener('pagehide', leave);
      pilot.frame = undefined; setHandler(null); street.current = null; world.dispose();
      removeEventListener('keydown', key); removeEventListener('keyup', key); removeEventListener('resize', resize); removeEventListener('blur', release); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('contextmenu', menu);
    };
  }, [race, pilot, camera, quality, kit, how]);
  useEffect(() => { race.craft = craft; }, [race, craft]);
  useEffect(() => { if (street.current) street.current.through = see ? .45 : 0; }, [see, quality, kit]);

  const press = (name: 'pressed' | 'back', on: boolean) => () => { pilot[name] = on; }, hold = (name: 'pressed' | 'back') => ({ onPointerDown: press(name, true), onPointerUp: press(name, false), onPointerCancel: press(name, false), onPointerLeave: press(name, false) });
  return (
    <>
      <canvas key={quality} ref={view} className="wrecklight-view" aria-label="The street ahead" />
      <svg ref={wheel} className="race-wheel" viewBox="0 0 100 100" style={{ display: 'none' }} aria-hidden="true"><circle cx="50" cy="50" r="42" strokeWidth="3" /><circle cx="50" cy="50" r="9" strokeWidth="2" /><path d="M8 50h33M59 50h33M50 59v33" strokeWidth="2" /></svg>
      <header className="race-top">
        <button data-tap onClick={onExit}>Menu</button><span className="spacer" />
        <button data-tap onClick={() => setCraft(craft === 'car' ? 'ship' : 'car')}>{craft === 'car' ? <><em>Fly the </em>ship</> : <><em>Drive the </em>car</>}</button>
        {camera && <button data-tap onClick={() => setSee(!see)}>{see ? 'Hide camera' : 'Show camera'}</button>}
        <button data-tap title="Pause (P)" onClick={() => setPaused(true)}>Pause</button>
        <FullScreenButton />
        <HelpButton onOpen={() => setHelp(true)} />
      </header>
      {debugging && <pre ref={debug} className="debug">Measuring...</pre>}
      <p ref={combo} className="race-combo" style={{ opacity: 0 }} />
      <p ref={hint} className="race-hint">{failed || (!kit ? 'Loading the city...' : HOW[how])}</p>
      <p className="race-speed"><span ref={speed}>0</span><small>km/h</small><b ref={gear} className="race-gear">Stop</b></p>
      <canvas ref={map} className="race-map" role="img" aria-label="Map of the city round you" />
      <p className="race-count"><span ref={count}>0</span><small ref={best}>smashed</small><small ref={folk} /></p>
      {paused && !help && <section className="paused"><p>Paused</p><button data-tap className="primary" onClick={() => setPaused(false)}>Carry on</button></section>}
      {help && <Help game="wrecklight" onClose={() => setHelp(false)}><QualityChoice value={quality} onChange={(q) => { saveQuality(q); setQuality(q); }} /><p className="credits"><a data-tap href={`${import.meta.env.BASE_URL}credits/wrecklight.txt`} target="_blank" rel="noreferrer">Who made the people, cars and street objects</a></p></Help>}
      <button className="race-boost" data-tap {...hold('pressed')}>Boost</button>
      <button className="race-boost race-back" data-tap {...hold('back')}>Reverse</button>
    </>
  );
}
