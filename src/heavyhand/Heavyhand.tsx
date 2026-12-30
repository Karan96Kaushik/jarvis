import { useEffect, useRef, useState } from 'react';
import { FullScreenButton } from '../components/FullScreen';
import { Help, HelpButton, QualityChoice, useHelp } from '../components/Help';
import { GpuClock } from '../gpu';
import { setHandler, TOUCH } from '../interaction';
import { RoomLight } from '../palmstead/room';
import { loadQuality, saveQuality, type Quality } from '../quality';
import { useStore } from '../store';
import { loadPeople, people, savePeople } from '../tracking/people';
import { loadBest, saveBest } from './best';
import { CFG, Fight, type Happening } from './fight';
import { Grip } from './grip';
import { ENDING, LEVELS, loadWon, saveWon } from './levels';
import { loadMusic, saveMusic, tension } from './music';
import { Scene } from './scene';
import { loadSound, saveSound, Sound } from './sound';

const ROOM_GAP = 700;    // ms between looks at how the room is lit, in AR
const CAMERA_GAP = 24;   // ms between pictures while the camera runs, leaving graphics time for hand tracking
const HOW = {
  camera: { grab: 'Pinch to grab a boulder, wagon or house', fling: 'Flick your hand at a gold ring and open it', punch: 'Make a fist when the ring turns white', catch: 'Pinch the boulder out of the air' },
  touch: { grab: 'Hold a finger on a boulder, wagon or house', fling: 'Flick it at a gold ring and let go', punch: 'Tap when the ring turns white', catch: 'Touch the boulder to catch it' },
  mouse: { grab: 'Press and hold on a boulder, wagon or house', fling: 'Flick it at a gold ring and let go', punch: 'Click when the ring turns white', catch: 'Press on the boulder to catch it' },
};
/** How often each tip is worth giving. After that you know. */
type Learnt = { counter: number; catch: number; far: number };
/** What to do next, worked out from what is going on. The most urgent thing comes first. */
function advice(f: Fight, how: (typeof HOW)['mouse'], thrown: number, learnt: Learnt): string {
  if (!f.begun) return how.grab; const held = f.things.some((t) => t.state === 'held');
  if (learnt.catch < 2 && !held && f.things.some((t) => t.state === 'foe')) return how.catch;
  if (learnt.counter < 2 && f.giants.some((g) => g.state === 'windup')) return held ? 'Keep holding that to block the blow' : how.punch;
  if (thrown < 3) return held ? (f.giants.some((g) => g.state !== 'fall' && !f.distant(g)) ? how.fling : 'Hold on. Let them come closer') : how.grab;
  return f.level && thrown < 6 ? f.level.task : '';
}
const TOLD: Partial<Record<Happening['type'], string>> = {
  catch: 'Boulder caught!',
  block: 'Blocked!',
  struck: 'Direct hit!',
  arm: 'Arm off! Throw it back',
  roar: 'Colossal Steam Blast!',
  transform: 'Attack Titan!',
  regen: 'Titan regenerating!',
  won: 'The breach holds!',
  counter: 'Counter!',
  fury: 'Fury! Double damage',
  sprint: 'Sprinter! Hit it',
};
const SHIFTER: Record<string, string> = { female: 'Female Titan', armored: 'Armored Titan', beast: 'Beast Titan', colossal: 'Colossal Titan', aberrant: 'Aberrant' };
/** Everyday news gives way to anything more important that is still on show. */
const MINOR = new Set<Happening['type']>(['hit', 'crack', 'arm', 'regen', 'far', 'block', 'fell']);

const clock_ = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export default function Heavyhand({ onExit }: { onExit: () => void }) {
  const camera = useStore((s) => s.source) === 'camera', how = camera ? HOW.camera : TOUCH ? HOW.touch : HOW.mouse;
  const view = useRef<HTMLCanvasElement>(null), count = useRef<HTMLSpanElement>(null), best = useRef<HTMLElement>(null), hint = useRef<HTMLParagraphElement>(null), shout = useRef<HTMLParagraphElement>(null), hearts = useRef<HTMLDivElement>(null), hurt = useRef<HTMLDivElement>(null), fury = useRef<HTMLDivElement>(null), chain = useRef<HTMLParagraphElement>(null), debug = useRef<HTMLPreElement>(null);
  const [fight] = useState(() => { const f = new Fight(); if (camera) f.gentle = 1.3; f.best = loadBest(); return f; }), [grip] = useState(() => new Grip(fight, camera)), scene = useRef<Scene | null>(null);
  const [see, setSee] = useState(camera), [among, setAmong] = useState(loadPeople), [failed, setFailed] = useState(false), [debugging, setDebugging] = useState(false), [down, setDown] = useState(false);
  /** The battle chosen, null for endless defence. `choosing` shows the campaign list, `cleared` the result. */
  const [level, setLevel] = useState<number | null>(null), [choosing, setChoosing] = useState(true), [cleared, setCleared] = useState(false), [won, setWon] = useState(loadWon);
  const [help, setHelp] = useHelp(), [quality, setQuality] = useState<Quality>(loadQuality), [paused, setPaused] = useState(false); grip.still = help || paused || choosing;
  const sound = useRef<Sound | null>(null), [loud, setLoud] = useState(loadSound), [tune, setTune] = useState(loadMusic), quiet = help || paused || choosing;

  // Sound is a bonus: if the browser refuses it, the game carries on in silence.
  useEffect(() => {
    let made: Sound; try { made = new Sound(new AudioContext(), loadSound(), loadMusic()); } catch (e) { console.warn(e); return; }
    sound.current = made; const wake = () => { if (!grip.still) made.wake(); }; wake(); addEventListener('pointerdown', wake); addEventListener('keydown', wake);
    return () => { removeEventListener('pointerdown', wake); removeEventListener('keydown', wake); sound.current = null; made.close(); };
  }, [grip]);
  const start = (n: number | null) => { fight.play(n); grip.flung = 0; setLevel(n); setDown(false); setCleared(false); setPaused(false); setChoosing(false); };
  /** The same battle from the start, for the R key. */
  const again = useRef(() => {}); again.current = () => { if (!choosing && !help) start(level); };
  const levels = () => { setDown(false); setCleared(false); setPaused(false); setChoosing(true); };
  useEffect(() => { if (quiet) sound.current?.rest(); else sound.current?.wake(); }, [quiet]);
  useEffect(() => { sound.current?.mute(loud); saveSound(loud); }, [loud]);
  useEffect(() => { sound.current?.music.play(tune); saveMusic(tune); }, [tune]);

  useEffect(() => {
    const canvas = view.current!; let world: Scene;
    try { world = new Scene(canvas, fight, camera, TOUCH || quality === 'fast', quality); } catch (e) { console.error(e); setFailed(true); return; }
    scene.current = world; grip.eye = world; grip.onPunch = (side) => world.lunge(side); setHandler(grip);
    if (import.meta.env.DEV) Object.assign(window, { heavyhand: { fight, grip, world } });   // for testing in the console
    const clock = new GpuClock(canvas.getContext('webgl2')), text = (el: HTMLElement | null, t: string) => { if (el && el.textContent !== t) el.textContent = t; };
    const film = document.querySelector<HTMLVideoElement>('.stage > video')!, room = camera ? new RoomLight(film) : null; let looked = 0;
    let last = 0, told = 0, shown = 0, frames = 0, spent = 0, until = 0, resized = false, wonAt = 0, major = 0, tip = '', since = 0; const learnt: Learnt = { counter: 0, catch: 0, far: 0 }, say = (t: string, ms: number) => { text(shout.current, t); until = performance.now() + ms; };
    const show = world.show.bind(world);
    world.show = (e) => {
      show(e); sound.current?.play(e);
      const breed = e.giant ? fight.giants.find((g) => g.id === e.giant)?.breed : undefined;
      const t = e.type === 'wave' ? `Wave ${e.size}`
        : e.type === 'bolt' ? `${(breed && SHIFTER[breed]) || (e.size > 1.5 ? 'Colossal Titan' : 'Titan Shifter')}!`
        : e.type === 'fell' && breed && SHIFTER[breed] ? `${SHIFTER[breed]} slain!`
        : e.type === 'fell' && e.size > 1.9 ? 'Colossal Titan slain!'
        : e.type === 'fell' && e.size > 1.35 ? 'Aberrant slain!'
        : e.type === 'crack' ? (e.size > 1 ? 'Armour shattered!' : 'Armour held')
        : e.type === 'hit' && e.zone === 'nape' ? 'Nape strike!'
        : e.type === 'far' ? (learnt.far++ < 3 ? 'Too far away' : undefined)
        : TOLD[e.type];
      if (e.type === 'counter' || e.type === 'catch') learnt[e.type]++;
      const long = e.type === 'wave' || e.type === 'bolt' || e.type === 'transform' || e.type === 'fury' || e.type === 'sprint', minor = MINOR.has(e.type); if (t && !fight.over && !(minor && performance.now() < major)) { say(t, long ? 1600 : 1050); if (!minor) major = until - 500; }
      if (e.type === 'struck' && hurt.current) { hurt.current.classList.remove('on'); void hurt.current.offsetWidth; hurt.current.classList.add('on'); }
      if (e.type === 'down') { saveBest(fight.best); setDown(true); until = 0; }
      if (e.type === 'won') { const n = LEVELS.indexOf(fight.level!) + 1; saveBest(fight.best); saveWon(n); setWon(loadWon()); wonAt = performance.now(); }
    };
    grip.frame = (now) => {
      if (camera && now - last < CAMERA_GAP) return; const gap = now - (last || now), dt = Math.min(gap / 1000, .1), began = performance.now(); last = now;
      if (grip.still) { if (resized || world.stale) { resized = world.stale = false; world.frame(0, grip.read(0)); } shown = now; frames = spent = 0; return; }
      if (room && world.clear && now - looked > ROOM_GAP) { looked = now; world.match(room.read()); }
      if (camera) world.crowd(people.wanted ? people.mask : null, film.videoWidth, film.videoHeight);
      const hands = grip.read(dt); fight.step(dt * world.tempo); sound.current?.score(tension(fight)); if (debug.current) clock.begin(); world.frame(dt, hands); clock.end(); frames++; spent += performance.now() - began;
      if (wonAt && now - wonAt > 2600) { wonAt = 0; if (fight.won) setCleared(true); }
      if (now - told > 90) {
        told = now; const { goal } = fight.level ?? {}, { done, of } = fight.progress;
        text(count.current, !goal ? String(fight.felled) : goal.kind === 'hold' ? clock_(Math.ceil(of - done)) : `${done}/${of}`);
        text(best.current, !goal ? (fight.best > 0 ? `Titans slain, best ${fight.best}` : 'Titans slain') : goal.kind === 'hold' ? 'left to hold' : goal.kind === 'plates' ? 'Armored Titans' : 'waves');
        [...hearts.current?.children ?? []].forEach((el, i) => el.toggleAttribute('data-lost', i >= fight.hearts)); hearts.current?.setAttribute('aria-label', `${fight.hearts} of ${CFG.hearts} Titan stamina left`);
        if (fury.current) { fury.current.style.setProperty('--full', fight.fury.toFixed(3)); fury.current.toggleAttribute('data-on', fight.raging > 0); fury.current.setAttribute('aria-valuenow', String(Math.round(fight.fury * 100))); }
        if (chain.current) { text(chain.current, fight.chain > 1 ? `${fight.chain} hits` : ''); }
        if (shout.current) shout.current.style.opacity = now < until ? '1' : '0';
        if (hint.current) { // A tip stays long enough to read, unless there is something more urgent to say.
          const t = fight.over || fight.won ? '' : advice(fight, how, grip.flung, learnt), urgent = t === how.punch || t === how.catch; if (t !== tip && (urgent || now - since > 1100)) { tip = t; since = now; if (t) text(hint.current, t); hint.current.style.opacity = t ? '1' : '0'; } }
      }
      if (now - shown > 500) { const l = world.load(); if (debug.current) debug.current.textContent = `Picture   ${(frames / (now - shown) * 1000).toFixed(0)} fps, ${(spent / frames).toFixed(1)} ms of processor each\nGraphics  ${clock.text}\nDrawing   ${l.calls} calls, ${l.triangles.toLocaleString('en-GB')} triangles, sharpness ${l.ratio.toFixed(2)}, quality ${l.level}\nBattle    ${fight.giants.length} Titans, ${fight.things.length} objects, ${l.bits} pieces`; shown = now; frames = spent = 0; }
    };
    const key = (e: KeyboardEvent) => { if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return; const k = e.key.toLowerCase(); if (k === 'p') setPaused((p) => !p); if (k === 'r') again.current(); if (k === 'm') setLoud((on) => !on); if (k === 'n') setTune((on) => !on); if (k === 'v' && camera) setSee((on) => !on); if (k === 'i') setDebugging((on) => !on); };
    const move = (e: PointerEvent) => { if (e.pointerType !== 'touch') grip.pointAt({ x: e.clientX, y: e.clientY }); }, away = () => grip.pointAt(null), resize = () => { world.resize(); resized = true; }, menu = (e: Event) => e.preventDefault(), leave = () => { saveBest(fight.best); if (document.hidden) setPaused(true); };
    addEventListener('keydown', key); addEventListener('resize', resize); addEventListener('pagehide', leave); document.addEventListener('visibilitychange', leave); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerleave', away); canvas.addEventListener('contextmenu', menu);
    return () => {
      saveBest(fight.best); grip.frame = undefined; setHandler(null); grip.eye = null; scene.current = null; world.dispose();
      removeEventListener('keydown', key); removeEventListener('resize', resize); removeEventListener('pagehide', leave); document.removeEventListener('visibilitychange', leave); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerleave', away); canvas.removeEventListener('contextmenu', menu);
    };
  }, [fight, grip, camera, quality, how]);
  useEffect(() => { people.wanted = camera && see && among && !quiet; return () => { people.wanted = false; }; }, [camera, see, among, quiet]);
  useEffect(() => savePeople(among), [among]);
  useEffect(() => { if (scene.current) scene.current.clear = see; }, [see, quality]);
  useEffect(() => { scene.current?.travel(level === null ? 'trost' : LEVELS[level].place); }, [level, quality]);

  return (
    <>
      <canvas key={quality} ref={view} className="heavyhand-view" aria-label="The walled district, seen through the Attack Titan's eyes" />
      <div ref={hurt} className="hurt" aria-hidden="true" />
      <header className="race-top">
        <button data-tap onClick={onExit}>Menu</button><span className="spacer" />
        {camera && <button data-tap aria-pressed={see} title="Fight in your own room (V)" onClick={() => setSee(!see)}>{see ? 'District' : 'AR'}</button>}
        <button data-tap title="Sound (M)" onClick={() => setLoud(!loud)}>{loud ? 'Mute' : 'Unmute'}</button>
        <button data-tap title="Pause (P)" onClick={() => setPaused(true)}>Pause</button><FullScreenButton /><HelpButton onOpen={() => setHelp(true)} />
      </header>
      {debugging && <pre ref={debug} className="debug">Measuring...</pre>}
      {level !== null && !choosing && !down && !cleared && !paused && !help && <p key={level} className="battle-banner">{LEVELS[level].banner}</p>}
      <p ref={shout} className="race-combo" style={{ opacity: 0 }} role="status" />
      <p ref={hint} className="race-hint">{failed ? 'This browser could not start 3D graphics.' : how.grab}</p>
      <div ref={hearts} className="stones" role="img">{Array.from({ length: CFG.hearts }, (_, i) => <i key={i} />)}</div>
      <div ref={fury} className="fury" role="meter" aria-label="Fury" aria-valuemin={0} aria-valuemax={100} aria-valuenow={0}><span>Fury</span><i /></div>
      <p ref={chain} className="chain" />
      <p className="race-count"><span ref={count}>0</span><small ref={best}>Titans slain</small></p>
      {down && !help && !choosing && <section className="paused"><p>Attack Titan down</p><span>{level === null ? `${fight.felled} Titans slain, reached wave ${fight.wave}` : `${LEVELS[level].name}: ${LEVELS[level].goal.kind === 'hold' ? `${Math.floor(fight.progress.done)} of ${fight.progress.of} seconds held` : LEVELS[level].goal.kind === 'plates' ? `${fight.progress.done} of ${fight.progress.of} Armored Titans broken` : `reached wave ${fight.wave} of ${fight.progress.of}`}`}</span><button data-tap autoFocus className="primary" onClick={() => start(level)}>Transform again</button><button data-tap onClick={levels}>Battles</button></section>}
      {cleared && level !== null && !help && !choosing && (level < LEVELS.length - 1
        ? <section className="paused"><p>{LEVELS[level].name} held</p><span>{LEVELS[level].after}</span><span>{`${fight.felled} Titans slain, ${fight.hearts} of ${CFG.hearts} stamina left`}</span><button data-tap autoFocus className="primary" onClick={() => start(level + 1)}>{`On to ${LEVELS[level + 1].name}`}</button><button data-tap onClick={levels}>Battles</button></section>
        : <section className="paused ending"><p>Wall Maria reclaimed</p><span>{LEVELS[level].after}</span><span>{ENDING}</span><button data-tap className="primary" onClick={() => start(null)}>Endless defence</button><button data-tap onClick={levels}>Battles</button></section>)}
      {choosing && !help && <section className="paused levels"><p>Attack on Titan</p><div>{LEVELS.map((l, i) => <button key={l.name} data-tap disabled={i > won} className={i === Math.min(won, LEVELS.length - 1) ? 'primary' : ''} onClick={() => start(i)}><b>{`${i + 1}. ${l.name}`}</b><em>{l.banner}</em><small>{i > won ? `Win ${LEVELS[i - 1].name} first` : i < won ? `Won. ${l.task}` : l.task}</small></button>)}</div>
        <span>{LEVELS[Math.min(won, LEVELS.length - 1)].before}</span><button data-tap onClick={() => start(null)}>Endless defence</button></section>}
      {paused && !help && !choosing && <section className="paused"><p>Paused</p>{level !== null && <span>{LEVELS[level].task}</span>}<button data-tap autoFocus className="primary" onClick={() => setPaused(false)}>Carry on</button><button data-tap onClick={() => start(level)}>Start again</button><button data-tap onClick={levels}>Battles</button></section>}
      {help && <Help game="heavyhand" onClose={() => setHelp(false)}>
        <div className="choice tune" role="group" aria-label="Music"><h3>Music</h3><div><button data-tap aria-pressed={tune} onClick={() => setTune(true)}>On</button><button data-tap aria-pressed={!tune} onClick={() => setTune(false)}>Off</button></div><p>{loud ? 'It follows the battle.' : 'All sound is muted at the moment.'}</p></div>
        {camera && <div className="choice tune" role="group" aria-label="People in AR"><h3>People in AR</h3><div><button data-tap aria-pressed={among} onClick={() => setAmong(true)}>In front</button><button data-tap aria-pressed={!among} onClick={() => setAmong(false)}>Off</button></div><p>Distant Titans pass behind people. Turn it off if the picture slows down.</p></div>}
        <QualityChoice value={quality} onChange={(q) => { saveQuality(q); setQuality(q); }} /></Help>}
    </>
  );
}
