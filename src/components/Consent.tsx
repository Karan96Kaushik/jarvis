import { choose } from '../consent';

/** Asks before any analytics load. Both answers are equally easy to give. */
export function Consent({ onDone }: { onDone: () => void }) {
  const pick = (c: 'yes' | 'no') => { choose(c); onDone(); };
  return (
    <section className="consent" aria-label="Analytics cookies">
      <p><b>Can we count visits?</b> With your OK, Google Analytics sets cookies and records which pages you open and how you use them. Your camera picture is never part of it. The games work the same either way.</p>
      <div><button data-tap onClick={() => pick('no')}>Decline</button><button data-tap onClick={() => pick('yes')}>Accept</button></div>
    </section>
  );
}
