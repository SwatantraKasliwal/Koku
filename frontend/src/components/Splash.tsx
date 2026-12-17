'use client';

import { useEffect, useState } from 'react';
import { APP_NAME } from '@/lib/version';

/** The mark: a K of three strokes, the last one in the app's green. */
export function Mark({ size = 72, animated }: { size?: number; animated?: boolean }) {
  return (
    <svg viewBox="0 0 72 72" width={size} height={size} aria-hidden fill="none" strokeWidth="10" strokeLinecap="round"
      className={animated ? 'mark' : undefined} style={{ overflow: 'visible' }}>
      <path pathLength="1" d="M18 13v46" stroke="currentColor" />
      <path pathLength="1" d="M56 13 33 36" stroke="currentColor" />
      <path pathLength="1" d="m33 36 23 23" stroke="var(--good)" />
    </svg>
  );
}

const PLAY = 1250;
const FADE = 350;

/** On every start: the K is drawn while the notebook loads behind it. Never holds up a page that isn't ready. */
export default function Splash({ ready }: { ready: boolean }) {
  const [played, setPlayed] = useState(false);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Timed from the page's own start, so a slow load doesn't add the whole animation on top.
    const t = setTimeout(() => setPlayed(true), still ? 0 : Math.max(300, PLAY - performance.now()));
    return () => clearTimeout(t);
  }, []);
  const leaving = played && ready;
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setGone(true), FADE);
    return () => clearTimeout(t);
  }, [leaving]);
  if (gone) return null;
  return (
    <div aria-hidden className={`splash ${leaving ? 'splash-out' : ''}`}>
      <Mark size={84} animated />
      <p className="mt-6 flex text-4xl font-semibold tracking-tight">
        {[...APP_NAME.toLowerCase()].map((c, i) => <span key={i} className="splash-letter" style={{ animationDelay: `${520 + i * 55}ms` }}>{c}</span>)}
      </p>
    </div>
  );
}
