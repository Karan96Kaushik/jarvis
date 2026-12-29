import { useEffect, useRef, useState } from 'react';
import { FullScreenButton } from '../components/FullScreen';
import { setHandler, TOUCH } from '../interaction';
import { useStore } from '../store';
import type { Pt } from '../tracking/types';
import { Pilot } from './pilot';
import { Race, type Craft } from './race';
import { Space } from './space';

const CAMERA_GAP = 24;   // ms between pictures while the camera runs, leaving graphics time for hand tracking
const KEYS = ['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's', ' ', 'shift'];
const HOW = {
  camera: 'Hold up both hands like a steering wheel. Tilt to steer, push them forward to boost.',
  touch: 'Slide a finger to steer. Hold Boost to go faster.', keys: 'Arrow keys or A and D steer. Hold Space to boost.',
};

export default function Wrecklight({ onExit }: { onExit: () => void }) {
  const camera = useStore((s) => s.source) === 'camera';
  const view = useRef<HTMLCanvasElement>(null), speed = useRef<HTMLSpanElement>(null), count = useRef<HTMLSpanElement>(null), best = useRef<HTMLElement>(null);
  const combo = useRef<HTMLParagraphElement>(null), hint = useRef<HTMLParagraphElement>(null), wheel = useRef<SVGSVGElement>(null), debug = useRef<HTMLPreElement>(null);
  const [race] = useState(() => new Race()), [pilot] = useState(() => new Pilot(camera)), space = useRef<Space | null>(null);
  const [craft, setCraft] = useState<Craft>('car'), [see, setSee] = useState(camera), [failed, setFailed] = useState(false), [debugging, setDebugging] = useState(false);

  useEffect(() => {
    const canvas = view.current!;
    let world: Space;
    try { world = new Space(canvas, race, camera, TOUCH); } catch (e) { console.error(e); setFailed(true); return; }
    space.current = world; setHandler(pilot);
    if (import.meta.env.DEV) Object.assign(window, { wrecklight: { race, pilot, world } });   // for testing in the console

    let last = 0, mouse: Pt | null = null, told = 0, shown = 0, frames = 0, spent = 0, lastCombo = 0, driving = 0;
    const text = (el: HTMLElement | null, t: string) => { if (el && el.textContent !== t) el.textContent = t; };
    pilot.frame = (now) => {
      if (camera && now - last < CAMERA_GAP) return;
      const gap = now - (last || now), dt = Math.min(gap / 1000, .1), began = performance.now(); last = now;
      const input = pilot.read(dt, mouse, race.x);
      race.step(dt * world.tempo, input); world.frame(dt, gap);
      frames++; spent += performance.now() - began;

      const w = pilot.wheel, el = wheel.current;
      if (el) { el.style.display = w ? '' : 'none'; if (w) el.style.transform = `translate(${w.x}px, ${w.y}px) rotate(${w.turn}rad) scale(${w.size / 84})`; }
      if (now - told > 90) {
        told = now; driving = input.hands ? driving + 1 : 0;
        text(speed.current, String(Math.round(race.speed * 7))); text(count.current, String(race.smashed)); text(best.current, race.best > 2 ? `smashed, best run ${race.best}` : 'smashed');
        if (combo.current) { combo.current.style.opacity = race.combo > 2 ? '1' : '0'; if (race.combo > 2 && race.combo !== lastCombo) text(combo.current, `${race.combo} in a row`); lastCombo = race.combo; }
        if (hint.current) hint.current.style.opacity = driving > 70 ? '0' : '1';   // about six seconds
      }
      if (now - shown > 500) {
        const l = world.load();
        if (debug.current) debug.current.textContent = `Picture   ${(frames / (now - shown) * 1000).toFixed(0)} fps, ${(spent / frames).toFixed(1)} ms each\nDrawing   ${l.calls} calls, ${l.triangles.toLocaleString('en-GB')} triangles, sharpness ${l.ratio.toFixed(2)}\nRoad      ${l.things} things, ${l.shards} pieces\nSteering  ${input.steer.toFixed(2)}, lift ${input.lift.toFixed(2)}${input.boost ? ', boost' : ''}`;
        shown = now; frames = spent = 0;
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase(), down = e.type === 'keydown';
      if (KEYS.includes(k)) { e.preventDefault(); if (down) (document.activeElement as HTMLElement | null)?.blur?.(); pilot.key(k, down); }
      if (down && !e.repeat && k === 'c') setCraft((c) => (c === 'car' ? 'ship' : 'car'));
      if (down && !e.repeat && k === 'i') setDebugging((on) => !on);
    };
    const move = (e: PointerEvent) => { if (e.pointerType !== 'touch') mouse = { x: e.clientX, y: e.clientY }; };
    const down = (e: PointerEvent) => { if (e.pointerType !== 'touch') mouse = { x: e.clientX, y: e.clientY }; };
    const resize = () => world.resize(), menu = (e: Event) => e.preventDefault(), release = () => pilot.release();
    addEventListener('keydown', key); addEventListener('keyup', key); addEventListener('resize', resize); addEventListener('blur', release); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerdown', down); canvas.addEventListener('contextmenu', menu);
    return () => {
      pilot.frame = undefined; setHandler(null); space.current = null; world.dispose();
      removeEventListener('keydown', key); removeEventListener('keyup', key); removeEventListener('resize', resize); removeEventListener('blur', release); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('contextmenu', menu);
    };
  }, [race, pilot, camera]);
  useEffect(() => { race.craft = craft; }, [race, craft]);
  useEffect(() => { if (space.current) space.current.through = see ? .45 : 0; }, [see]);

  const press = (on: boolean) => () => { pilot.pressed = on; };
  return (
    <>
      <canvas ref={view} className="wrecklight-view" aria-label="The road ahead" />
      <svg ref={wheel} className="race-wheel" viewBox="0 0 100 100" style={{ display: 'none' }} aria-hidden="true"><circle cx="50" cy="50" r="42" strokeWidth="3" /><circle cx="50" cy="50" r="9" strokeWidth="2" /><path d="M8 50h33M59 50h33M50 59v33" strokeWidth="2" /></svg>
      <header className="race-top">
        <button data-tap onClick={onExit}>Menu</button><span className="spacer" />
        <button data-tap onClick={() => setCraft(craft === 'car' ? 'ship' : 'car')}>{craft === 'car' ? 'Fly the ship' : 'Drive the car'}</button>
        {camera && <button data-tap onClick={() => setSee(!see)}>{see ? 'Hide camera' : 'Show camera'}</button>}
        <FullScreenButton />
      </header>
      {debugging && <pre ref={debug} className="debug">Measuring...</pre>}
      <p ref={combo} className="race-combo" style={{ opacity: 0 }} />
      <p ref={hint} className="race-hint">{failed ? 'This browser could not start 3D graphics.' : camera ? HOW.camera : TOUCH ? HOW.touch : HOW.keys}</p>
      <p className="race-speed"><span ref={speed}>0</span><small>km/h</small></p>
      <p className="race-count"><span ref={count}>0</span><small ref={best}>smashed</small></p>
      <button className="race-boost" data-tap onPointerDown={press(true)} onPointerUp={press(false)} onPointerCancel={press(false)} onPointerLeave={press(false)}>Boost</button>
    </>
  );
}
