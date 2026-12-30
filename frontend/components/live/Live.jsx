'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Activity, ArrowRightLeft, CalendarClock, Radio, Sparkles, UserCheck, Workflow } from 'lucide-react';
import { useSocket } from '@/providers/SocketProvider';
import { cn, timeAgo, titleCase } from '@/lib/utils';

/**
 * 3.0 live layer. One bridge listens to the real-time socket and keeps a short in-memory stream of what just
 * happened (new leads, assignments, status changes, follow-ups). The header chip and the dashboard feed read it.
 */
const MAX = 40;
let events = [];
let sessionCount = 0;
const subs = new Set();
const emit = () => subs.forEach((cb) => cb());

function push(e) {
  // The server can send the same event to the website room and to the user: keep one.
  if (events.some((x) => x.type === e.type && x.leadId === e.leadId && e.at - x.at < 3000)) return;
  events = [e, ...events].slice(0, MAX);
  if (e.type === 'NEW_LEAD') sessionCount += 1;
  emit();
}

const subscribe = (cb) => { subs.add(cb); return () => subs.delete(cb); };
const EMPTY = [];
export const useLiveEvents = () => useSyncExternalStore(subscribe, () => events, () => EMPTY);
const useSessionCount = () => useSyncExternalStore(subscribe, () => sessionCount, () => 0);

const KIND = {
  NEW_LEAD: { icon: Sparkles, tone: 'bg-blue-50 text-blue-600', label: 'New lead' },
  LEAD_ASSIGNED: { icon: UserCheck, tone: 'bg-emerald-50 text-emerald-600', label: 'Assigned' },
  LEAD_REASSIGNED: { icon: ArrowRightLeft, tone: 'bg-violet-50 text-violet-600', label: 'Reassigned' },
  LEAD_STATUS_CHANGED: { icon: Workflow, tone: 'bg-amber-50 text-amber-600', label: 'Status' },
  FOLLOWUP_UPDATED: { icon: CalendarClock, tone: 'bg-rose-50 text-rose-600', label: 'Follow-up' },
};

function describe(type, p = {}) {
  const who = p.name || p.externalLeadId || (p.id || p.leadId ? `Lead #${p.id || p.leadId}` : 'A lead');
  switch (type) {
    case 'NEW_LEAD': return { title: p.title || `New ${p.website || ''} lead`.replace(/\s+/g, ' '), text: p.body || who };
    case 'LEAD_ASSIGNED': return { title: `${who} assigned`, text: p.externalLeadId || 'Owner set' };
    case 'LEAD_REASSIGNED': return { title: `${who} reassigned`, text: p.externalLeadId || 'New owner' };
    case 'LEAD_STATUS_CHANGED': return { title: `${who} moved`, text: p.to ? `Now ${titleCase(String(p.to))}` : 'Status changed' };
    case 'FOLLOWUP_UPDATED': return { title: p.status === 'OVERDUE' ? 'Follow-up overdue' : 'Follow-up updated', text: who };
    default: return { title: titleCase(type), text: who };
  }
}

/** Mount once inside SocketProvider. */
export function LiveBridge() {
  const { socket } = useSocket();
  useEffect(() => {
    if (!socket) return undefined;
    const handlers = Object.keys(KIND).map((type) => {
      const h = (p) => {
        const at = Date.now();
        push({ key: `${type}-${at}-${Math.random().toString(36).slice(2, 6)}`, type, at, leadId: p?.leadId || p?.id || null, ...describe(type, p) });
      };
      socket.on(type, h);
      return [type, h];
    });
    return () => handlers.forEach(([t, h]) => socket.off(t, h));
  }, [socket]);
  return null;
}

/** Re-render every few seconds so "just now / 2 min ago" stays true. */
function useTick(ms = 15000) {
  const [, set] = useState(0);
  useEffect(() => { const t = setInterval(() => set((x) => x + 1), ms); return () => clearInterval(t); }, [ms]);
}

/** Header chip: connection pulse, leads received this session, and the latest event sliding in. */
export function LiveChip() {
  const { connected } = useSocket();
  const list = useLiveEvents();
  const count = useSessionCount();
  const latest = list[0];
  const fresh = latest && Date.now() - latest.at < 8000;
  const [, force] = useState(0);
  useEffect(() => { if (!fresh) return undefined; const t = setTimeout(() => force((x) => x + 1), 8100); return () => clearTimeout(t); }, [fresh, latest?.key]);

  return (
    <Link href="/crm/dashboard#live" data-live-chip title={connected ? 'Live: updates arrive without refreshing' : 'Reconnecting…'}
      className={cn('v3-live-chip hidden h-9 max-w-[340px] items-center gap-2 overflow-hidden rounded-full pl-2.5 pr-3 text-[12px] font-semibold md:flex', fresh && 'is-fresh')}>
      <span className="relative flex h-2.5 w-2.5 shrink-0">
        {connected && <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400 opacity-70" />}
        <span className={cn('relative h-2.5 w-2.5 rounded-full', connected ? 'bg-emerald-500' : 'bg-amber-400')} />
      </span>
      <span className="shrink-0 tracking-wide">{connected ? 'LIVE' : 'SYNC'}</span>
      {fresh ? (
        <span key={latest.key} className="v3-ticker min-w-0 truncate font-medium">{latest.title}</span>
      ) : (
        <span className="min-w-0 truncate font-medium opacity-70">{count ? `${count} new this session` : 'Listening for leads'}</span>
      )}
    </Link>
  );
}

/** Dashboard panel: the live stream, newest first. */
export function LiveFeedPanel() {
  const { connected } = useSocket();
  const list = useLiveEvents();
  useTick();
  return (
    <section id="live" data-live-feed className="panel overflow-hidden">
      <div className="panel-head">
        <h2 className="panel-title"><Radio className="h-[18px] w-[18px]" strokeWidth={1.9} />Live activity</h2>
        <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset', connected ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-amber-50 text-amber-700 ring-amber-200')}>
          <span className={cn('h-1.5 w-1.5 rounded-full', connected ? 'animate-pulse bg-emerald-500' : 'bg-amber-500')} />{connected ? 'Streaming' : 'Reconnecting'}
        </span>
      </div>
      {list.length === 0 ? (
        <div className="flex items-center gap-4 px-5 py-6">
          <span className="v3-radar relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full"><Activity className="h-5 w-5 text-primary" /></span>
          <div>
            <p className="text-[13.5px] font-semibold text-slate-800">Watching for activity</p>
            <p className="text-[12.5px] text-slate-500">New leads, assignments and status changes appear here the moment they happen.</p>
          </div>
        </div>
      ) : (
        <ul className="max-h-[360px] divide-y divide-slate-100 overflow-y-auto">
          {list.map((e) => {
            const k = KIND[e.type] || KIND.NEW_LEAD;
            const row = (
              <>
                <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', k.tone)}><k.icon className="h-4 w-4" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-slate-800">{e.title}</span>
                  <span className="block truncate text-[12px] text-slate-500">{e.text}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{k.label}</span>
                  <span className="block text-[11px] tabular-nums text-slate-400">{Date.now() - e.at < 30000 ? 'just now' : timeAgo(new Date(e.at).toISOString())}</span>
                </span>
              </>
            );
            return (
              <li key={e.key} className="v3-feed-in">
                {e.leadId
                  ? <Link href={`/crm/leads/${e.leadId}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50/80 sm:px-5">{row}</Link>
                  : <div className="flex items-center gap-3 px-4 py-2.5 sm:px-5">{row}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
