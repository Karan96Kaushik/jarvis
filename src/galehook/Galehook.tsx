import { useEffect, useRef, useState } from 'react';
import { FullScreenButton } from '../components/FullScreen';
import { Help, HelpButton, QualityChoice, useHelp } from '../components/Help';
import { GpuClock } from '../gpu';
import { setHandler, TOUCH } from '../interaction';
import { loadQuality, saveQuality, type Quality } from '../quality';
import { useStore } from '../store';
import { CFG, Flight, type Happening } from './flight';
import { ENDING, HUNTS, lights, load, saveLamps, saveWin } from './hunts';
import { Reins } from './reins';
import { Scene } from './scene';
import { loadMusic, loadSound, saveMusic, saveSound, Sound } from './sound';

const CAMERA_GAP = 24;   // ms between pictures while the camera runs, leaving graphics time for hand tracking
const DO = {
  camera: { hook: 'Pinch or grab the air on a rock stack to throw a line', hold: 'Hold on to swing', go: 'Open your hand as you swing up', pull: 'Open your hand!' },
  touch: { hook: 'Press a rock stack to throw a line', hold: 'Keep holding to swing', go: 'Lift your finger as you swing up', pull: 'Lift your finger!' },
  mouse: { hook: 'Press and hold on a rock stack to throw a line', hold: 'Keep holding to swing', go: 'Let go as you swing up', pull: 'Let go!' },
};
const TOLD: Partial<Record<Happening['type'], [string, number]>> = {
  pull: ['Bolt out!', 900], buck: ['Held on too long', 1100], bare: ['Now take the lamp', 1900], stage: ['The tower bolts are open', 1900], mend: ['Mended', 900], draw: ['Hold a line!', 1700], held: ['Held fast', 900], near: ['Close shave', 800], won: ['Lamp home', 2200],
};
const clock_ = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** What to do next, worked out from what is going on. */
function advice(f: Flight, words: (typeof DO)['mouse'], thrown: number): string {
  if (!f.begun) return words.hook; const lines = [...f.lines.values()], bolt = lines.find((l) => l.to.kind === 'bolt'), q = f.quarry;
  if (bolt) return bolt.load >= 1 ? words.pull : f.bolts < 3 ? 'Hold until the ring closes' : ''; if (lines.some((l) => l.to.kind === 'lamp')) return ''; if (q?.state === 'bare') return 'Throw a line at the lamp';
  if (thrown < 4) return !lines.length ? words.hook : f.vel.y > 4 ? words.go : words.hold;
  if (q?.breed === 'scuttle' && f.bolts < 3 && !q.bolts.some((b) => b.open)) return 'Shuttered. They open when it shines at you'; if (f.bolts < 2 && q) return q.bolts.some((b) => b.open) ? 'Get close and hook a glowing bolt' : 'It has covered up. Swing round again'; return '';
}

export default function Galehook({ onExit }: { onExit: () => void }) {
  const camera = useStore((s) => s.source) === 'camera', words = camera ? DO.camera : TOUCH ? DO.touch : DO.mouse;
  const view = useRef<HTMLCanvasElement>(null), count = useRef<HTMLSpanElement>(null), under = useRef<HTMLElement>(null), hint = useRef<HTMLParagraphElement>(null), shout = useRef<HTMLParagraphElement>(null), oil = useRef<HTMLDivElement>(null), hurt = useRef<HTMLDivElement>(null), wind = useRef<HTMLDivElement>(null), edge = useRef<HTMLDivElement>(null), debug = useRef<HTMLPreElement>(null);
  const [flight] = useState(() => { const f = new Flight(); if (camera) f.gentle = 1.35; f.best = load().lamps; return f; }), [reins] = useState(() => new Reins(flight, camera)), scene = useRef<Scene | null>(null), sound = useRef<Sound | null>(null);
  /** The hunt chosen, null for the all-night watch. */
  const [hunt, setHunt] = useState<number | null>(0), [choosing, setChoosing] = useState(true), [end, setEnd] = useState<'won' | 'down' | null>(null), [saved, setSaved] = useState(load), [failed, setFailed] = useState(false), [debugging, setDebugging] = useState(false);
  const [help, setHelp] = useHelp(), [quality, setQuality] = useState<Quality>(loadQuality), [paused, setPaused] = useState(false), [loud, setLoud] = useState(loadSound), [tune, setTune] = useState(loadMusic), quiet = help || paused || choosing, halted = useRef(false); reins.still = quiet || !!end; halted.current = help || paused;

  // Sound is a bonus: if the browser refuses it, the game carries on in silence.
  useEffect(() => {
    let made: Sound; try { made = new Sound(new AudioContext(), loadSound(), loadMusic()); } catch (e) { console.warn(e); return; } sound.current = made;
    const wake = () => { if (!reins.still) made.wake(); }; addEventListener('pointerdown', wake); addEventListener('keydown', wake); return () => { removeEventListener('pointerdown', wake); removeEventListener('keydown', wake); sound.current = null; made.close(); };
  }, [reins]);
  const start = (n: number | null) => { flight.play(n); flight.best = load().lamps; reins.thrown = 0; setHunt(n); setEnd(null); setPaused(false); setChoosing(false); }, list = () => { flight.play(hunt); setEnd(null); setPaused(false); setChoosing(true); };
  /** The same hunt from the start, for the R key. */
  const again = useRef(() => {}); again.current = () => { if (!choosing && !help) start(hunt); };
  useEffect(() => { if (quiet) sound.current?.rest(); else sound.current?.wake(); }, [quiet]); useEffect(() => { sound.current?.mute(loud); saveSound(loud); }, [loud]); useEffect(() => { sound.current?.music(tune); saveMusic(tune); }, [tune]);

  useEffect(() => {
    const canvas = view.current!; let world: Scene; try { world = new Scene(canvas, flight, camera, TOUCH || quality === 'fast', quality); } catch (e) { console.error(e); setFailed(true); return; }
    scene.current = world; reins.eye = world; setHandler(reins); if (import.meta.env.DEV) Object.assign(window, { galehook: { flight, reins, world } });   // for testing in the console
    const clock = new GpuClock(canvas.getContext('webgl2')), text = (el: HTMLElement | null, t: string) => { if (el && el.textContent !== t) el.textContent = t; }; let last = 0, told = 0, shown = 0, frames = 0, spent = 0, until = 0, over = 0, resized = false, tip = '', since = 0; const say = (t: string, ms: number) => { text(shout.current, t); until = performance.now() + ms; };
    const show = world.show.bind(world); world.show = (e) => {
      show(e); sound.current?.play(e, flight); const b = flight.beasts.find((o) => o.id === e.beast), t = e.type === 'free' && b ? [`${b.spec.name} sleeps`, 2100] as const : e.type === 'wave' ? [`Watch ${e.size}`, 1800] as const : TOLD[e.type]; if (t && !(e.type === 'near' && performance.now() < until)) say(t[0], t[1]);
      if (e.type === 'hurt' && hurt.current) { hurt.current.classList.remove('on'); void hurt.current.offsetWidth; hurt.current.classList.add('on'); }
      if (e.type === 'down') { if (!flight.hunt) setSaved(saveLamps(flight.lamps)); over = performance.now() + 1500; } if (e.type === 'won') { setSaved(saveWin(HUNTS.indexOf(flight.hunt!), flight.time)); over = performance.now() + 3400; }
    };
    reins.frame = (now) => {
      if (camera && now - last < CAMERA_GAP) return; const gap = now - (last || now), dt = Math.min(gap / 1000, .1), began = performance.now(); last = now;
      if (halted.current) { if (resized || world.stale) { resized = world.stale = false; world.frame(0, []); } shown = now; frames = spent = 0; return; }
      const at = reins.read(); flight.step(dt * world.tempo); sound.current?.follow(flight); if (debug.current) clock.begin(); world.hush = reins.still; world.frame(dt, reins.still ? [] : at); clock.end(); frames++; spent += performance.now() - began; if (over && now > over) { over = 0; if (flight.won || flight.over) setEnd(flight.won ? 'won' : 'down'); }
      if (edge.current) { const c = world.compass(), el = edge.current; el.style.opacity = c ? '1' : '0'; if (c) { el.style.left = `${c.x * 100}%`; el.style.top = `${c.y * 100}%`; el.style.rotate = `${c.turn}rad`; el.toggleAttribute('data-hot', c.hot); } }
      if (now - told > 80) {
        told = now; text(count.current, flight.hunt ? clock_(flight.time) : String(flight.lamps)); text(under.current, flight.hunt ? (flight.left ? `${flight.left} bolt${flight.left > 1 ? 's' : ''} left` : flight.won ? 'Done' : 'Take the lamp') : flight.best ? `Lamps, best ${Math.max(flight.best, flight.lamps)}` : 'Lamps');
        [...oil.current?.children ?? []].forEach((el, i) => el.toggleAttribute('data-lost', i >= flight.hearts)); oil.current?.setAttribute('aria-label', `${flight.hearts} of ${CFG.hearts} lives left`); if (wind.current) { wind.current.style.setProperty('--full', flight.wind.toFixed(3)); wind.current.setAttribute('aria-valuenow', String(Math.round(flight.wind * 100))); }
        if (shout.current) shout.current.style.opacity = now < until ? '1' : '0'; if (hint.current) { const t = flight.over || flight.won || reins.still ? '' : advice(flight, words, reins.thrown), hot = t === words.pull;
          // Each hint stays long enough to read, except that `pull` cannot wait, and does not outstay its moment.
          if (t !== tip && (hot || tip === words.pull || now - since > 1300)) { tip = t; since = now; if (t) text(hint.current, t); hint.current.style.opacity = t ? '1' : '0'; hint.current.toggleAttribute('data-now', hot); } }
      }
      if (now - shown > 500) { const l = world.load(); if (debug.current) debug.current.textContent = `Picture   ${(frames / (now - shown) * 1000).toFixed(0)} fps, ${(spent / frames).toFixed(1)} ms of processor each\nGraphics  ${clock.text}\nDrawing   ${l.calls} calls, ${l.triangles.toLocaleString('en-GB')} triangles, sharpness ${l.ratio.toFixed(2)}, quality ${l.level}\nFlight    ${flight.speed.toFixed(0)} m/s, ${flight.p.y.toFixed(0)} m up`; shown = now; frames = spent = 0; }
    };
    const key = (e: KeyboardEvent) => { if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return; const k = e.key.toLowerCase(); if (k === 'p') setPaused((p) => !p); if (k === 'r') again.current(); if (k === 'm') setLoud((on) => !on); if (k === 'n') setTune((on) => !on); if (k === 'i') setDebugging((on) => !on); };
    // The right button throws the other hand's line.
    const press = (e: PointerEvent) => { if (e.pointerType === 'mouse' && e.button === 2) reins.grab('mouse2', { x: e.clientX, y: e.clientY }, canvas); }, release = (e: PointerEvent) => { if (e.pointerType === 'mouse' && e.button === 2) reins.drop('mouse2', { x: e.clientX, y: e.clientY }, false); };
    // With both buttons in use the browser reports the second one as a move, so buttons are compared too.
    let was = 0; const move = (e: PointerEvent) => { if (e.pointerType === 'touch') return; reins.pointAt({ x: e.clientX, y: e.clientY }); const at = { x: e.clientX, y: e.clientY }, now = e.buttons; if ((now ^ was) & 2 && was) { if (now & 2) reins.grab('mouse2', at, canvas); else reins.drop('mouse2', at, false); } if ((now ^ was) & 1 && was & 2) { if (now & 1) reins.grab('mouse', at, canvas); else reins.drop('mouse', at, false); } was = now; }, note = (e: PointerEvent) => { if (e.pointerType !== 'touch') was = e.buttons; };
    const resize = () => { world.resize(); resized = true; }, menu = (e: Event) => e.preventDefault(), leave = () => { if (document.hidden) setPaused(true); };
    addEventListener('keydown', key); addEventListener('resize', resize); document.addEventListener('visibilitychange', leave); addEventListener('pointermove', move); addEventListener('pointerdown', note); addEventListener('pointerup', note); canvas.addEventListener('pointerdown', press); addEventListener('pointerup', release); canvas.addEventListener('contextmenu', menu);
    return () => { reins.frame = undefined; setHandler(null); reins.eye = null; scene.current = null; world.dispose(); removeEventListener('keydown', key); removeEventListener('resize', resize); document.removeEventListener('visibilitychange', leave); removeEventListener('pointermove', move); removeEventListener('pointerdown', note); removeEventListener('pointerup', note); canvas.removeEventListener('pointerdown', press); removeEventListener('pointerup', release); canvas.removeEventListener('contextmenu', menu); };
  }, [flight, reins, camera, quality, words]);
  useEffect(() => { scene.current?.travel(hunt === null ? 'night' : HUNTS[hunt].sky); }, [hunt, quality]);

  const h = hunt === null ? null : HUNTS[hunt], open = Math.min(saved.won, HUNTS.length - 1), Lights = ({ n }: { n: number }) => <span className="gale-lights" role="img" aria-label={`${n} of 3 lights`}>{[1, 2, 3].map((i) => <i key={i} data-lit={i <= n || undefined} />)}</span>;
  return (
    <>
      <canvas key={quality} ref={view} className="galehook-view" aria-label="A keeper swinging between rock stacks above a sea of cloud" />
      <div ref={hurt} className="hurt" aria-hidden="true" /><div ref={edge} className="gale-edge" aria-hidden="true" />
      <header className="race-top"><button data-tap onClick={onExit}>Menu</button><span className="spacer" /><button data-tap title="Sound (M)" onClick={() => setLoud(!loud)}>{loud ? 'Mute' : 'Unmute'}</button><button data-tap title="Pause (P)" onClick={() => setPaused(true)}>Pause</button><FullScreenButton /><HelpButton onOpen={() => setHelp(true)} /></header>
      {debugging && <pre ref={debug} className="debug">Measuring...</pre>}
      <p ref={shout} className="race-combo" style={{ opacity: 0 }} role="status" /><p ref={hint} className="race-hint">{failed ? 'This browser could not start 3D graphics.' : ''}</p>
      <div ref={oil} className="gale-oil" role="img" hidden={choosing}>{Array.from({ length: CFG.hearts }, (_, i) => <i key={i} />)}</div>
      <div ref={wind} className="gale-wind" role="meter" aria-label="Wind" aria-valuemin={0} aria-valuemax={100} aria-valuenow={0} hidden={choosing}><span>Wind</span><i /></div>
      <p className="race-count" hidden={choosing}><span ref={count}>0:00</span><small ref={under} /></p>
      {end === 'down' && !help && !choosing && <section className="paused"><p>Lost to the clouds</p><span>{h ? `${h.name} is still out there.` : `${flight.lamps} lamp${flight.lamps === 1 ? '' : 's'} brought home, watch ${flight.wave}`}</span><button data-tap autoFocus className="primary" onClick={() => start(hunt)}>Go again</button><button data-tap onClick={list}>Hunts</button></section>}
      {end === 'won' && h && hunt !== null && !help && !choosing && <section className="paused"><Lights n={lights(h, flight.time)} /><p>{hunt < HUNTS.length - 1 ? 'Lamp home' : 'All lamps home'}</p><span>{h.after}{hunt === HUNTS.length - 1 && ` ${ENDING}`}</span><span>{`${clock_(flight.time)}${saved.times[hunt] !== null && saved.times[hunt]! < flight.time ? `, best ${clock_(saved.times[hunt]!)}` : ', your best yet'}${lights(h, flight.time) < 3 ? `. ${lights(h, flight.time) === 2 ? 'Three' : 'Two'} lights under ${clock_(h.par[lights(h, flight.time) === 2 ? 0 : 1])}` : ''}`}</span>
        <button data-tap autoFocus className="primary" onClick={() => start(hunt < HUNTS.length - 1 ? hunt + 1 : null)}>{hunt < HUNTS.length - 1 ? `On to ${HUNTS[hunt + 1].name}` : 'All-night watch'}</button><button data-tap onClick={() => start(hunt)}>Go again</button><button data-tap onClick={list}>Hunts</button></section>}
      {choosing && !help && <section className="paused levels gale-hunts"><p>Galehook</p><span>{HUNTS[open].before}</span><div>{HUNTS.map((l, i) => { const t = saved.times[i]; return <button key={l.name} data-tap disabled={i > saved.won} className={i === open ? 'primary' : ''} onClick={() => start(i)}><b>{l.name}</b>{t ? <Lights n={lights(l, t)} /> : null}<small>{i > saved.won ? `Bring ${HUNTS[i - 1].name} home first` : t ? `Best ${clock_(t)}` : l.task}</small></button>; })}</div><button data-tap onClick={() => start(null)}>All-night watch{saved.lamps ? `, best ${saved.lamps}` : ''}</button></section>}
      {paused && !help && !choosing && !end && <section className="paused"><p>Paused</p>{h && <span>{h.task}</span>}<button data-tap autoFocus className="primary" onClick={() => setPaused(false)}>Carry on</button><button data-tap onClick={() => start(hunt)}>Start again</button><button data-tap onClick={list}>Hunts</button></section>}
      {help && <Help game="galehook" onClose={() => setHelp(false)}><div className="choice tune" role="group" aria-label="Music"><h3>Music</h3><div><button data-tap aria-pressed={tune} onClick={() => setTune(true)}>On</button><button data-tap aria-pressed={!tune} onClick={() => setTune(false)}>Off</button></div></div><QualityChoice value={quality} onChange={(q) => { saveQuality(q); setQuality(q); }} /></Help>}
    </>
  );
}
