import { Component, useEffect, useState, type ReactNode } from 'react';
import { useStore } from '../store';

/** If a game cannot load or stops with an error, there is still a way back to the menu. */
export class Safety extends Component<{ onExit: () => void; children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  componentDidCatch(e: Error) { console.error(e); }
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <section className="waiting" role="alert">
        <p>This one could not open.</p><small>Check your connection, then try again from the menu.</small>
        <button data-tap onClick={this.props.onExit}>Back to the menu</button>
      </section>
    );
  }
}

export const Waiting = ({ name }: { name: string }) => <section className="waiting" role="status"><p>Opening {name}</p><i aria-hidden="true" /></section>;

const PATIENCE = 5000;   // ms without a hand before saying so
/** Trouble with the camera, or nobody in front of it. Palmstead and Wrecklight already say when they see no hands. */
export function Notice({ onExit }: { onExit: () => void }) {
  const notice = useStore((s) => s.notice), empty = useStore((s) => s.source === 'camera' && !s.dot && s.tel.hands === 0 && (s.game === 'rustbloom' || s.game === 'jarvis'));
  const [alone, setAlone] = useState(false);
  useEffect(() => {
    if (!empty) { setAlone(false); return; }
    const t = setTimeout(() => setAlone(true), PATIENCE);
    return () => clearTimeout(t);
  }, [empty]);
  if (notice) return <div className="notice" role="alert"><p>{notice}</p><button data-tap onClick={onExit}>Back to the menu</button></div>;
  return alone ? <div className="notice quiet" role="status"><p>No hands in view. Hold one up, palm to the camera.</p></div> : null;
}
