'use client';
import { useEffect, useSyncExternalStore } from 'react';
import { useAuth } from '@/providers/AuthProvider';
import { UI_KEY } from '@/lib/uiVersion';

const subs = new Set();
const read = () => { try { const v = Number(localStorage.getItem(UI_KEY)); return v >= 2 ? v : 1; } catch { return 1; } };

/**
 * Installed UI level: 1, 2 or 3 (null = not known yet, render nothing rather than the wrong version).
 * The higher of this browser's and the signed-in account's saved choice wins, so an install shows on any browser.
 */
export function useUiLevel() {
  const local = useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, read, () => null);
  const { me, loading } = useAuth();
  const account = Number(me?.user?.ui_version) || 1;
  // Remember the account's newer choice in this browser too (also sets the theme attribute).
  useEffect(() => { if (local !== null && !loading && account > local) setUiVersion(account); }, [account, local, loading]);
  if (local === null) return null;
  if (local >= 2) return Math.max(local, account);
  if (loading) return null; // this browser says 1.0, but the account may be newer: wait for it
  return account;
}

/** Which screens to show: 1 = legacy (components/legacy), 2 = the new ones (3.0 reuses them with its own theme). */
export function useUiVersion() {
  const level = useUiLevel();
  return level === null ? null : level >= 2 ? 2 : 1;
}

export function setUiVersion(v) {
  try { if (v >= 2) localStorage.setItem(UI_KEY, String(v)); else localStorage.removeItem(UI_KEY); } catch { /* blocked */ }
  const el = document.documentElement;
  if (v >= 3) el.dataset.ui = 'v3'; else if (v === 2) el.removeAttribute('data-ui'); else el.dataset.ui = 'v1';
  subs.forEach((cb) => cb());
}
