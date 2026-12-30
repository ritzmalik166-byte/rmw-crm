'use client';
import { useEffect, useRef, useState } from 'react';

/** Runs `step` every `ms` while the element is on screen and the visitor has not paused it or asked for less motion. */
export function useTicker(step, ms) {
  const ref = useRef(null);
  const fn = useRef(step);
  fn.current = step;
  const [seen, setSeen] = useState(false);
  const [paused, setPaused] = useState(false);
  useEffect(() => { if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setPaused(true); }, []);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.15 });
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!seen || paused) return undefined;
    const t = setInterval(() => { if (!document.hidden) fn.current(); }, ms);
    return () => clearInterval(t);
  }, [seen, paused, ms]);
  return { ref, paused, toggle: () => setPaused((p) => !p), pause: () => setPaused(true) };
}
