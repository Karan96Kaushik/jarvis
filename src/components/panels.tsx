import { useEffect, useRef, useState } from 'react';
import { get, say, set, useStore } from '../store';
import { Panel } from './Panel';

const signed = (v: number) => `${Math.round(v) < 0 ? '−' : '+'}${Math.abs(v).toFixed(0).padStart(2, '0')}°`;

export function Biometrics() {
  const t = useStore((s) => s.tel);
  return (
    <Panel id="bio" title="Operator" live order={0}>
      <div className="head-pose">
        {([['Yaw', t.yaw], ['Pitch', t.pitch], ['Roll', t.roll]] as const).map(([k, v]) => (
          <div key={k}><b>{t.face ? signed(v) : '--'}</b><span>{k}</span></div>
        ))}
      </div>
      <div className="gazebox" aria-label="Gaze position">
        {t.face && <i style={{ left: `${t.gazeX * 100}%`, top: `${t.gazeY * 100}%` }} />}
        <span>{t.face ? `Gaze ${(t.gazeX * 100).toFixed(0)} / ${(t.gazeY * 100).toFixed(0)}` : 'No face in view'}</span>
      </div>
      <Meter label="Right eye" v={t.face ? t.eyeRight : 0} /><Meter label="Left eye" v={t.face ? t.eyeLeft : 0} />
      <Meter label="Smile" v={t.face ? t.smile : 0} /><Meter label="Jaw" v={t.face ? t.jaw : 0} />
      <p className="counts"><span>Hands <b>{t.hands}</b></span><span>Pinches <b>{t.pinches}</b></span><span>Blinks <b>{t.blinks}</b></span></p>
    </Panel>
  );
}

function Meter({ label, v }: { label: string; v: number }) {
  return <div className="meter"><span>{label}</span><i><u style={{ transform: `scaleX(${Math.min(1, Math.max(0, v))})` }} /></i></div>;
}

/** Dummy readings that wander about. */
function useWander(start: number[], length = 32) {
  const [rows, setRows] = useState(() => start.map((v) => Array<number>(length).fill(v)));
  useEffect(() => {
    const t = setInterval(() => setRows((r) => r.map((h, i) => {
      const v = h[h.length - 1] + (Math.random() - .5) * 16 + (start[i] - h[h.length - 1]) * .12;
      return [...h.slice(1), Math.min(98, Math.max(4, v))];
    })), 700);
    return () => clearInterval(t);
  }, []);
  return rows;
}

export function Systems() {
  const rows = useWander([42, 68, 27]);
  return (
    <Panel id="systems" title="Systems" order={3}>
      {['Reactor', 'Neural load', 'Uplink'].map((name, i) => (
        <div className="trace" key={name}>
          <span>{name}</span>
          <svg viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true">
            <polyline points={rows[i].map((v, n) => `${n / 31 * 100},${23 - v * .22}`).join(' ')} />
          </svg>
          <b>{rows[i].at(-1)!.toFixed(0)}<small>%</small></b>
        </div>
      ))}
    </Panel>
  );
}

const MESSAGES = [
  ['Workshop', 'Print finished. Left gauntlet is cooling.'],
  ['Perimeter', 'North gate closed at dusk.'],
  ['Kitchen', 'Coffee is ready. It has been for an hour.'],
  ['Garage', 'Charge at 80 per cent.'],
  ['Weather', 'Rain from nine. Take the other jacket.'],
];

export function Comms() {
  const [n, setN] = useState(3);
  useEffect(() => { const t = setInterval(() => setN((v) => v + 1), 6500); return () => clearInterval(t); }, []);
  return (
    <Panel id="comms" title="Comms" order={1}>
      <ul>{[2, 1, 0].map((back) => {
        const i = n - back, [from, text] = MESSAGES[i % MESSAGES.length];
        return <li key={i}><b>{from}</b>{text}</li>;
      })}</ul>
    </Panel>
  );
}

const SITES = [[51.5, -.1], [40.7, -74], [35.7, 139.7], [-33.9, 151.2], [1.35, 103.8], [-23.5, -46.6]];

export function Globe() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!, g = c.getContext('2d')!, S = 220, R = 92, rad = Math.PI / 180, tilt = .38;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    c.width = c.height = S * 2; g.scale(2, 2);
    let raf = 0, drawn = 0;
    const project = (lat: number, lon: number, spin: number) => {
      const a = lat * rad, o = lon * rad + spin, y = Math.sin(a), z = Math.cos(a) * Math.cos(o);
      return { x: S / 2 + R * Math.cos(a) * Math.sin(o), y: S / 2 - R * (y * Math.cos(tilt) - z * Math.sin(tilt)), z: y * Math.sin(tilt) + z * Math.cos(tilt) };
    };
    const line = (pts: { x: number; y: number; z: number }[]) => {
      for (const front of [false, true]) {
        g.beginPath(); let pen = false;
        for (const p of pts) { if ((p.z > 0) !== front) { pen = false; continue; } pen ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); pen = true; }
        g.strokeStyle = front ? '#ff4632' : '#ff463233'; g.lineWidth = .8; g.stroke();
      }
    };
    const draw = (now: number) => {
      if (!still) raf = requestAnimationFrame(draw);
      if (now - drawn < 80) return;   // about 12 a second is plenty
      drawn = now;
      const spin = still ? 0 : now / 5000;
      g.clearRect(0, 0, S, S);
      for (let lat = -60; lat <= 60; lat += 20) line(Array.from({ length: 61 }, (_, i) => project(lat, i * 6, spin)));
      for (let lon = 0; lon < 360; lon += 30) line(Array.from({ length: 37 }, (_, i) => project(-90 + i * 5, lon, spin)));
      SITES.forEach(([lat, lon], i) => {
        const p = project(lat, lon, spin);
        if (p.z < 0) return;
        const pulse = (now / 1400 + i * .3) % 1;
        g.fillStyle = '#f6ebdf'; g.fillRect(p.x - 2, p.y - 2, 4, 4);
        g.globalAlpha = 1 - pulse; g.strokeStyle = '#f6ebdf'; g.beginPath(); g.arc(p.x, p.y, 3 + pulse * 12, 0, 7); g.stroke(); g.globalAlpha = 1;
      });
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <Panel id="globe" title="Orbit" order={2}><canvas ref={ref} aria-label="Rotating globe with six dummy sites" /></Panel>;
}

const COMMANDS = [
  ['Lights', 'Workshop lights on.', 'Lights off.'],
  ['Shields', 'Shields up. They are imaginary, but they are up.', 'Shields down.'],
  ['Scan', 'Scanning the room. Nothing hostile, one cold coffee.', 'Scan stopped.'],
  ['Music', 'Playing something loud.', 'Music off.'],
];

export function Deck() {
  const on = useStore((s) => s.toggles);
  return (
    <Panel id="deck" title="Commands" order={4}>
      <div className="keys">{COMMANDS.map(([name, yes, no], i) => (
        <button key={name} data-tap data-demo-tap={i === 1 ? '' : undefined} aria-pressed={!!on[name]} onClick={() => {
          const next = !get().toggles[name];
          set({ toggles: { ...get().toggles, [name]: next } });
          say(next ? yes : no);
        }}>{name}<span>{on[name] ? 'On' : 'Off'}</span></button>
      ))}</div>
    </Panel>
  );
}
