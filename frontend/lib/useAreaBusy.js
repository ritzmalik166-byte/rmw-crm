'use client';
import { useEffect, useRef, useState } from 'react';

const MIN_MS = 450; // long enough to be seen, short enough not to slow anyone down

/**
 * Loader for one area of a page. Pass the query's `isPlaceholderData` (true only while a filter / page / date change is
 * loading, not during background refreshes) and put the returned class on the area. Styles: .crm-refreshing in globals.css.
 */
export function useAreaBusy(loading) {
  const [busy, setBusy] = useState(false);
  const since = useRef(0);
  useEffect(() => {
    if (loading) { since.current = Date.now(); setBusy(true); return undefined; }
    const t = setTimeout(() => setBusy(false), Math.max(0, MIN_MS - (Date.now() - since.current)));
    return () => clearTimeout(t);
  }, [loading]);
  return busy ? 'crm-refreshing' : 'crm-settled';
}
