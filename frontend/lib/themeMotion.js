'use client';
import { flushSync } from 'react-dom';
import { setPrefs } from '@/lib/preferences';

const DURATION = 1200;
let running = null;

/**
 * Changes the theme with the new one opening as a circle from the control that was used.
 * Browsers without view transitions, and people who ask for less motion, get an instant change.
 */
export function switchTheme(theme, el) {
  const change = () => flushSync(() => setPrefs({ theme }));
  const root = document.documentElement;
  if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { change(); return; }
  const r = el?.getBoundingClientRect();
  // Percentages, so the Appearance text size (page zoom) cannot shift the centre.
  const at = r ? `${((r.left + r.width / 2) / window.innerWidth) * 100}% ${((r.top + r.height / 2) / window.innerHeight) * 100}%` : '50% 50%';
  root.classList.add('theme-moving'); // colours must not fade on their own underneath
  const t = document.startViewTransition(change);
  running = t;
  t.ready.then(() => root.animate(
    { clipPath: [`circle(0% at ${at})`, `circle(145% at ${at})`] },
    { duration: DURATION, easing: 'cubic-bezier(.45, 0, .35, 1)', pseudoElement: '::view-transition-new(root)' },
  )).catch(() => { /* skipped: the theme has still changed */ });
  t.finished.catch(() => {}).finally(() => { if (running === t) root.classList.remove('theme-moving'); });
}
