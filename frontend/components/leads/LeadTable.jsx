'use client';
/** 3.0 leads screen: pipeline tabs, summary cards and the desktop table. 2.0 keeps its own grid in LeadsWorkspace.jsx. */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRightLeft, CalendarClock, Copy, FileText, Globe2, Handshake, Mail, MapPin, Phone, Sparkles, Sun, Trophy, UserPlus, UserRoundX, Users } from 'lucide-react';
import { cn, formatDate, formatDateTime, formatTime, timeAgo } from '@/lib/utils';
import { PIPELINES, usePipelineOrder } from '@/lib/pipelines';
import { Badge, WEBSITE_LOGOS } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/controls';
import { UserAvatar } from '@/components/ui/avatar';
import { MetaMark } from '@/components/integrations/MetaLogo';
import { FacebookLogo, GoogleLogo, InstagramLogo } from '@/components/integrations/BrandLogos';
import { leadChannel } from '@/components/leads/LeadSource';

const num = (n) => Number(n || 0).toLocaleString('en-IN');

export function LeadTabs({ active, counts }) {
  return (
    <nav aria-label="Lead pipelines" className="lead-tabs flex snap-x gap-1 overflow-x-auto overscroll-x-contain px-4 sm:px-6 lg:px-7 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {['all', ...usePipelineOrder()].map((k) => {
        const p = PIPELINES[k]; const c = counts?.[k]; const on = active === k;
        return (
          <Link key={k} href={k === 'all' ? '/crm/leads' : `/crm/pipeline/${k}`} aria-current={on ? 'page' : undefined}
            className={cn('relative flex min-h-[52px] shrink-0 snap-start items-center gap-2.5 whitespace-nowrap px-3.5 text-[13.5px] font-medium transition-colors', on ? 'text-slate-900' : 'text-slate-500 hover:text-slate-900')}>
            {p.logo ? <img src={p.logo} alt="" className="h-6 w-6 object-contain" /> : <Users className="h-[18px] w-[18px]" />}
            {k === 'all' ? 'All leads' : p.short}
            {c && <span className={cn('rounded-full px-2 py-0.5 text-[11.5px] font-semibold tabular-nums', on ? 'bg-primary text-white' : 'bg-slate-200/70 text-slate-600')}>{num(c.total)}</span>}
            {on && <span className="absolute inset-x-2 bottom-0 h-[3px] rounded-t-full bg-primary" aria-hidden />}
          </Link>
        );
      })}
    </nav>
  );
}

const STATS = [
  ['total', 'Total leads', Users, 'bg-blue-50 text-blue-600'],
  ['new_leads', 'New', Sparkles, 'bg-violet-50 text-violet-600'],
  ['today', 'Arrived today', Sun, 'bg-sky-50 text-sky-600'],
  ['unassigned', 'Unassigned', UserRoundX, 'bg-amber-50 text-amber-600'],
  ['overdue', 'Overdue', CalendarClock, 'bg-rose-50 text-rose-600'],
  ['converted', 'Converted', Trophy, 'bg-emerald-50 text-emerald-600'],
];

/** Adds the per-business counts together for the All leads tab. */
export function sumCounts(counts, order) {
  if (!counts) return null;
  return Object.fromEntries(STATS.map(([k]) => [k, order.reduce((n, p) => n + Number(counts[p]?.[k] || 0), 0)]));
}

export function LeadStats({ stats }) {
  return (
    <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
      {STATS.map(([key, label, Icon, tone]) => (
        <div key={key} className="gloss flex min-w-0 items-center gap-3 rounded-xl px-3.5 py-3">
          <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg', tone)}><Icon className="h-[18px] w-[18px]" /></span>
          <div className="min-w-0">
            <p className="text-[20px] font-semibold leading-tight tabular-nums text-slate-900">{num(stats[key])}</p>
            <p className="truncate text-[12px] text-slate-500">{label}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

const PORTALS = [[/99\s?acres/i, '/brands/99acres.png'], [/housing/i, '/brands/housing.svg'], [/magic\s?bricks/i, '/brands/magicbricks.png'], [/just\s?dial/i, '/brands/justdial.svg'], [/india\s?mart/i, '/brands/indiamart.svg'], [/linkedin/i, '/brands/linkedin.svg']];

function SourceIcon({ lead: l }) {
  const s = String(l.source || '');
  if (/insta|^ig$/i.test(s)) return <InstagramLogo className="h-6 w-6" />;
  if (/facebook|^fb$/i.test(s)) return <FacebookLogo className="h-6 w-6" />;
  if (/meta/i.test(s) || leadChannel(l) === 'meta') return <MetaMark className="h-6 w-6" />;
  if (/google/i.test(s)) return <GoogleLogo className="h-5 w-5" />;
  const portal = PORTALS.find(([re]) => re.test(s));
  if (portal) return <img src={portal[1]} alt="" className="h-6 w-6 object-contain" />;
  const Icon = leadChannel(l) === 'client' ? Handshake : Globe2;
  return <Icon className="h-5 w-5 text-slate-400" strokeWidth={1.8} />;
}

const TONES = ['bg-blue-100 text-blue-700', 'bg-violet-100 text-violet-700', 'bg-emerald-100 text-emerald-700', 'bg-amber-100 text-amber-800', 'bg-rose-100 text-rose-700', 'bg-cyan-100 text-cyan-800'];
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const toneOf = (n) => TONES[[...String(n || '')].reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length];
const isFresh = (at) => Date.now() - new Date(at).getTime() < 10 * 60_000;
const Dash = () => <span className="text-slate-300">—</span>;

/** Ids that arrived since the list was first shown, so a live refresh can highlight them. A new filter or page starts over. */
function useArrivals(rows, listKey) {
  const seen = useRef({ key: null, ids: new Set() });
  const [fresh, setFresh] = useState(() => new Set());
  useEffect(() => {
    if (seen.current.key !== listKey) { seen.current = { key: listKey, ids: new Set(rows.map((r) => r.id)) }; setFresh(new Set()); return; }
    const added = rows.filter((r) => !seen.current.ids.has(r.id)).map((r) => r.id);
    if (!added.length) return;
    added.forEach((id) => seen.current.ids.add(id));
    setFresh(new Set(added));
  }, [rows, listKey]);
  return fresh;
}

const CELL = 'border-b border-[#edf0f6] px-3.5 py-2.5 align-middle';
const PIN = 'sticky z-[1] bg-white group-hover:bg-[#f5f8ff] group-data-[state=selected]:bg-[#eaf1fe]';
const HEAD = 'sticky top-0 z-[2] h-11 whitespace-nowrap border-b border-[#e3e8f1] bg-[#f7f9fd] px-3.5 text-left align-middle text-[12.5px] font-semibold text-slate-600';
const GUTTER = 48;

export function LeadTable({ rows, listKey, p, pipelineKey, channel, me, can, selected, allSelected, onToggle, onToggleAll, onTransfer, renderStatus, whatsappHref, WhatsAppIcon, junkLabels }) {
  const router = useRouter();
  const fresh = useArrivals(rows, listKey);
  const cols = [
    { key: 'lead', label: 'Lead', w: 232 },
    { key: 'arrived', label: 'Arrived', w: 130 },
    { key: 'contact', label: 'Contact', w: 200 },
    p.showWebsite && { key: 'site', label: 'Business', w: 104 },
    { key: 'interest', label: channel === 'client' ? 'Client / project' : p.interestLabel, w: 180 },
    p.showResume && { key: 'resume', label: 'Resume', w: 96 },
    p.showSource && { key: 'source', label: 'Source', w: 180 },
    { key: 'status', label: 'Status', w: 132 },
    { key: 'owner', label: 'Owner', w: 140 },
    { key: 'followup', label: 'Next follow-up', w: 124 },
  ].filter(Boolean);

  // Anywhere on the row opens the lead, except on its own links/buttons or while selecting text.
  const open = (l) => (e) => {
    if (e.target.closest('a, button, input, label, [role="menuitem"]') || !e.currentTarget.contains(e.target) || window.getSelection()?.toString()) return;
    router.push(`/crm/leads/${l.id}`);
  };

  return (
    <div className="hidden xl:block">
      <div className="grid-scroll max-h-[calc(100dvh-190px)] min-h-[320px] overflow-auto overscroll-x-contain">
        <table className="w-full table-fixed border-separate border-spacing-0 text-[13px] text-slate-700" style={{ minWidth: GUTTER + cols.reduce((n, c) => n + c.w, 0) }}>
          <colgroup><col style={{ width: GUTTER }} />{cols.map((c) => <col key={c.key} style={{ width: c.w }} />)}</colgroup>
          <thead>
            <tr>
              <th className={cn(HEAD, 'left-0 z-[4] px-4')}><Checkbox checked={allSelected} onCheckedChange={onToggleAll} aria-label="Select all" /></th>
              {cols.map((c) => <th key={c.key} className={cn(HEAD, c.key === 'lead' && 'z-[3] pl-1')} style={c.key === 'lead' ? { left: GUTTER } : undefined}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((l) => {
              const sel = selected.includes(l.id);
              const canMove = l.assigned_user_id ? can('lead.reassign') : can('lead.assign');
              const at = l.received_at || l.created_at;
              const wa = whatsappHref(l.phone);
              const form = ['LANDING_PAGE', 'META_FORM', 'META'].includes(l.source_type) ? l.form_name : null;
              const interest = l.interest || form;
              const overdue = l.next_followup_at && new Date(l.next_followup_at) < new Date();
              const mine = l.assigned_user_id && l.assigned_user_id === me?.user?.id;
              return (
                <tr key={l.id} data-state={sel ? 'selected' : undefined} onClick={open(l)} className={cn('group cursor-pointer bg-white data-[state=selected]:bg-[#eaf1fe]', fresh.has(l.id) && 'lead-arrived')}>
                  <td className={cn(CELL, PIN, 'left-0 px-4', sel && 'shadow-[inset_3px_0_0_hsl(var(--primary))]')}>
                    <label className="-m-2 flex cursor-pointer p-2"><Checkbox checked={sel} onCheckedChange={() => onToggle(l.id)} aria-label={`Select ${l.name || 'lead'}`} /></label>
                  </td>

                  <td className={cn(CELL, PIN, 'pl-1')} style={{ left: GUTTER }}>
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold', toneOf(l.name))} aria-hidden>{initials(l.name)}</span>
                      <div className="min-w-0 flex-1">
                        <Link href={`/crm/leads/${l.id}`} className="block truncate text-[13.5px] font-semibold text-slate-900 hover:text-primary" title={l.name || ''}>{l.name || 'Unnamed lead'}</Link>
                        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11.5px] text-slate-400">
                          <span className="truncate" title={[l.external_lead_id, l.form_type].filter(Boolean).join(' · ')}>{l.external_lead_id}</span>
                          {l.junk_reason && !(pipelineKey === 'career' && l.junk_reason === 'career') && <Badge variant="danger" className="shrink-0 px-1.5 py-0 text-[10px]">{junkLabels[l.junk_reason] || l.junk_reason}</Badge>}
                          {!!l.is_duplicate_suspect && <Badge variant="warning" className="shrink-0 px-1.5 py-0 text-[10px]" title="Possible duplicate"><Copy className="mr-1 h-2.5 w-2.5" />Duplicate?</Badge>}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className={CELL} title={`Arrived: ${formatDateTime(at)}\nImported to CRM: ${formatDateTime(l.created_at)}`}>
                    <div className={cn('flex items-center gap-1.5 truncate font-medium', isFresh(at) ? 'text-emerald-700' : 'text-slate-800')}>
                      {isFresh(at) && <span className="lead-live-dot h-2 w-2 shrink-0 rounded-full bg-emerald-500" aria-hidden />}{timeAgo(at)}
                    </div>
                    <div className="mt-0.5 truncate text-[11.5px] tabular-nums text-slate-400">{formatDate(at).replace(/\s\d{4}$/, '')}, {formatTime(at)}</div>
                  </td>

                  <td className={cn(CELL, 'relative')}>
                    <div>
                      <div className="min-w-0">
                        {l.phone ? <a href={`tel:${l.phone}`} className="block truncate font-medium tabular-nums text-slate-800 hover:text-primary">{l.phone}</a> : !l.email && <Dash />}
                        {l.email && <a href={`mailto:${l.email}`} className="mt-0.5 block truncate text-[12px] text-slate-500 hover:text-primary" title={l.email}>{l.email}</a>}
                      </div>
                      <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                        {l.phone
                          ? <a href={`tel:${l.phone}`} aria-label={`Call ${l.name || 'lead'}`} title="Call" className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-50 text-blue-600 hover:bg-blue-100"><Phone className="h-3.5 w-3.5" /></a>
                          : l.email && <a href={`mailto:${l.email}`} aria-label={`Email ${l.name || 'lead'}`} title="Email" className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-50 text-blue-600 hover:bg-blue-100"><Mail className="h-3.5 w-3.5" /></a>}
                        {wa && <a href={wa} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${l.name || 'lead'}`} title="WhatsApp" className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-50 text-emerald-600 hover:bg-emerald-100"><WhatsAppIcon className="h-3.5 w-3.5" /></a>}
                      </div>
                    </div>
                  </td>

                  {p.showWebsite && (
                    <td className={CELL}>
                      <span className="flex items-center gap-2 text-[12.5px] font-medium text-slate-700">
                        {WEBSITE_LOGOS[l.website_code] && <img src={WEBSITE_LOGOS[l.website_code]} alt="" className="h-7 w-7 shrink-0 object-contain" />}{l.website_code}
                      </span>
                    </td>
                  )}

                  <td className={CELL}>
                    {l.client_logo && <img src={l.client_logo} alt="" className="mb-1 h-3 w-auto max-w-[80px] object-contain object-left" />}
                    <div className="truncate font-medium text-slate-800" title={[...new Set([form, l.interest])].filter(Boolean).join('\n')}>{interest || <Dash />}</div>
                    {l.location && <div className="mt-0.5 flex items-center gap-1 text-[11.5px] text-slate-400" title={l.location}><MapPin className="h-3 w-3 shrink-0" /><span className="truncate">{l.location}</span></div>}
                  </td>

                  {p.showResume && <td className={CELL}>{l.resume_url ? <a href={l.resume_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"><FileText className="h-4 w-4" />View</a> : <Dash />}</td>}

                  {p.showSource && (
                    <td className={CELL}>
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center"><SourceIcon lead={l} /></span>
                        <div className="min-w-0">
                          <div className="truncate font-medium text-slate-800"><span className="capitalize">{l.source || '—'}</span>{l.medium && l.medium !== 'none' && <span className="font-normal text-slate-400"> · {l.medium.replace(/_/g, ' ')}</span>}</div>
                          {l.campaign && <div className="mt-0.5 truncate text-[11.5px] text-slate-400" title={l.campaign}>{l.campaign}</div>}
                        </div>
                      </div>
                    </td>
                  )}

                  <td className={CELL}>{renderStatus(l)}</td>

                  <td className={CELL}>
                    <div className="flex items-center gap-2">
                      {l.assigned_user_name
                        ? <><UserAvatar name={l.assigned_user_name} className="h-7 w-7 shrink-0 text-[10.5px]" /><span className={cn('min-w-0 flex-1 truncate', mine && 'font-medium text-slate-900')}>{mine ? 'You' : l.assigned_user_name}</span>
                          {canMove && <button type="button" onClick={() => onTransfer(l)} title="Transfer lead" aria-label={`Transfer ${l.name || 'lead'}`} className="shrink-0 rounded-md p-1.5 text-slate-400 opacity-0 hover:bg-slate-100 hover:text-primary focus-visible:opacity-100 group-hover:opacity-100"><ArrowRightLeft className="h-3.5 w-3.5" /></button>}</>
                        : canMove
                          ? <button type="button" onClick={() => onTransfer(l)} aria-label={`Assign ${l.name || 'lead'}`} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-dashed border-slate-300 px-2.5 text-[12.5px] font-medium text-slate-600 hover:border-primary hover:bg-blue-50 hover:text-primary"><UserPlus className="h-3.5 w-3.5" />Assign</button>
                          : <span className="text-amber-700">Unassigned</span>}
                    </div>
                  </td>

                  <td className={CELL}>
                    {l.next_followup_at
                      ? <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px]', overdue ? 'font-medium text-red-700' : 'text-slate-700')} title={formatDateTime(l.next_followup_at)}><CalendarClock className="h-3.5 w-3.5" />{overdue ? 'Overdue' : timeAgo(l.next_followup_at)}</span>
                      : <Dash />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
