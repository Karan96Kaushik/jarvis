import { useEffect, useState } from 'react';
import type { Engine } from '../engine';
import { resetLayout } from '../interaction';
import { say, useStore } from '../store';
import { Core } from './Core';
import { FullScreenButton } from './FullScreen';
import { Help, HelpButton, useHelp } from './Help';
import { Biometrics, Comms, Deck, Globe, Systems } from './panels';

export function Jarvis({ engine }: { engine: Engine }) {
  const [help, setHelp] = useHelp();
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') engine.cancelCalibration();
      if (e.key === 'g') engine.calibrate();
      if (e.key === 'c') engine.recentre();
      if (e.key === 'r') { resetLayout(); say('Panels back in place.'); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [engine]);
  return (
    <>
      <Status onHelp={() => setHelp(true)} onStop={() => engine.stop()} onRecentre={() => engine.recentre()} onCalibrate={() => engine.calibrate()} />
      <Biometrics /><Comms /><Globe /><Systems /><Deck />
      <Core />
      {help && <Help game="jarvis" onClose={() => setHelp(false)} />}
      <CalibrationDot />
    </>
  );
}

function Status({ onHelp, onStop, onRecentre, onCalibrate }: Record<'onHelp' | 'onStop' | 'onRecentre' | 'onCalibrate', () => void>) {
  const source = useStore((s) => s.source), hands = useStore((s) => s.tel.handRate), eyes = useStore((s) => s.tel.eyeRate);
  const cam = useStore((s) => s.tel.camRate), light = useStore((s) => s.tel.light), dot = useStore((s) => s.dot);
  const centring = useStore((s) => s.tel.centring);
  const [time, setTime] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setTime(new Date()), 1000); return () => clearInterval(t); }, []);
  return (
    <>
      <header className="status">
        <button data-tap onClick={onStop}>Menu</button>
        <span className={source === 'camera' ? 'on' : 'sim'}>{source === 'camera' ? `Camera ${cam}` : 'Demo feed'}</span>
        <span title="Hand results a second">Hands {hands}/s</span>
        <span title="Eye results a second">Eyes {eyes}/s</span>
        {light !== null && light < 60 && <span className="sim">Too dark</span>}
        <time>{time.toLocaleTimeString('en-GB')}</time>
        <button data-tap onClick={onCalibrate} title="Calibrate gaze (G)">Calibrate<em> gaze</em></button>
        <button data-tap onClick={onRecentre} title="Recentre (C)">Recentre</button>
        <button data-tap onClick={() => { resetLayout(); say('Panels back in place.'); }} title="Put the panels back (R)">Reset</button>
        <FullScreenButton onRefused={say} />
        <HelpButton onOpen={onHelp} />
              </header>
      {centring && !dot && <div className="aim"><i />Look here</div>}
    </>
  );
}

function CalibrationDot() {
  const dot = useStore((s) => s.dot);
  if (!dot) return null;
  return (
    <div className="calibrate">
      <p>Follow the dot with your eyes. Turn your head a little if that is natural. Esc to stop.</p>
      <i key={dot.n} style={{ left: `${dot.x * 100}%`, top: `${dot.y * 100}%` }} />
    </div>
  );
}
