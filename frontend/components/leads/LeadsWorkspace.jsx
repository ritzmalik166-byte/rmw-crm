'use client';
import { useUiVersion, useUiLevel } from '@/lib/useUiVersion';
import { LeadStats, LeadTable, LeadTabs, sumCounts } from '@/components/leads/LeadTable';
import { LeadsWorkspace as LegacyLeadsWorkspace } from '@/components/legacy/LeadsWorkspace';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { Download, Plus, Search, UserPlus, Tag, Copy, X, Phone, Mail, CalendarClock, Clock, SlidersHorizontal, RefreshCw, ArrowRightLeft, ChevronDown, Check, FileText, CircleDot, UserRound, ArrowDownUp } from 'lucide-react';
import { toast } from 'sonner';
import { api, apiMessage } from '@/lib/api';
import { useAreaBusy } from '@/lib/useAreaBusy';
import { useAuth } from '@/providers/AuthProvider';
import { useDebounced, useLookups } from '@/lib/hooks';
import { PIPELINES, PipelineLogo, usePipelineOrder } from '@/lib/pipelines';
import { cn, formatDate, formatDateTime, formatTime, timeAgo, toQuery } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { SearchInput } from '@/components/ui/search-input';
import { DateRangeFilter, FILTER_MIN_DATE, filterMaxDate, useLeadsRange } from '@/components/ui/date-range';
import { Checkbox, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/controls';
import { StatusBadge, WebsiteBadge, Badge } from '@/components/ui/badge';
import { EmptyState, ErrorState, Pagination, TableSkeleton } from '@/components/ui/feedback';
import { AssignDialog, BulkStatusDialog, CreateLeadDialog } from '@/components/leads/LeadForms';
import { LEAD_SOURCE_OPTIONS } from '@/lib/leadSources';

const STATUS_DOT = { blue: '#3b82f6', sky: '#0ea5e9', violet: '#8b5cf6', amber: '#f59e0b', indigo: '#6366f1', green: '#10b981', slate: '#94a3b8', red: '#ef4444' };

/** Status badge that doubles as a one-click status picker for users who can edit leads. */
function StatusCell({ lead, editable }) {
  const qc = useQueryClient();
  const { data: lk } = useLookups();
  const m = useMutation({
    mutationFn: (statusId) => api(`/crm/leads/${lead.id}`, { method: 'PATCH', body: { statusId } }),
    onSuccess: (_r, statusId) => { toast.success(`Status set to ${lk?.statuses?.find((s) => s.id === statusId)?.name || 'updated'}`); qc.invalidateQueries({ queryKey: ['leads'] }); qc.invalidateQueries({ queryKey: ['lead'] }); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  const badge = <StatusBadge name={lead.status_name} color={lead.status_color} />;
  if (!editable) return badge;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="group inline-flex items-center gap-0.5 rounded disabled:opacity-60" disabled={m.isPending} aria-label={`Change status of ${lead.name || 'lead'}`}>
          {badge}<ChevronDown className="h-3 w-3 text-slate-400 group-hover:text-slate-700" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Change status</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {lk?.statuses?.filter((s) => s.is_active).map((s) => (
          <DropdownMenuItem key={s.id} onSelect={() => s.id !== lead.status_id && m.mutate(s.id)}>
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: STATUS_DOT[s.color] || s.color || '#94a3b8' }} />
            <span className="flex-1">{s.name}</span>
            {s.id === lead.status_id && <Check className="text-primary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const JUNK_LABELS = { career: 'Job application', job_seeker: 'Job seeker / vendor', spam: 'Spam', test: 'Test', internal: 'Internal', repeat: 'Repeat submit', bad_phone: 'Fake phone', bad_name: 'Bad name', empty: 'Empty' };
const FILTER_KEYS = ['search', 'view', 'websiteId', 'statusId', 'source', 'sourceType', 'formId', 'pageId', 'pages', 'clientName', 'channel', 'campaign', 'metaCampaign', 'adSet', 'ad', 'interest', 'formType', 'assignedUserId', 'from', 'to', 'duplicates', 'junk', 'sort', 'dir', 'page'];
const VIEWS = [
  { key: '', label: 'All' },
  { key: 'mine', label: 'My leads' },
  { key: 'unassigned', label: 'Unassigned', perm: 'lead.view_all' },
  { key: 'new', label: 'New' },
  { key: 'duplicates', label: 'Possible duplicates' },
];

function PipelineTabs({ active, counts }) {
  const tabs = ['all', ...usePipelineOrder()];
  return (
    <div className="flex snap-x snap-mandatory scroll-px-2 overflow-x-auto overflow-y-hidden overscroll-x-contain border-b bg-white px-2 sm:px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {tabs.map((k) => {
        const p = PIPELINES[k];
        const href = k === 'all' ? '/crm/leads' : `/crm/pipeline/${k}`;
        const c = k === 'all' ? null : counts?.[k];
        return (
          <Link key={k} href={href} className={cn('-mb-px flex min-h-[44px] shrink-0 snap-start items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-[13px] font-medium transition-colors sm:px-4',
            active === k ? 'border-[hsl(var(--primary))] text-primary' : 'border-transparent text-slate-600 hover:text-slate-900')}>
            <PipelineLogo src={p.logo} />{p.short === 'All' ? 'All leads' : `${p.short} Leads`}
            {c && <span className={cn('rounded-sm px-1.5 text-[11px] tabular-nums', active === k ? 'bg-[color:var(--hb-94)]' : 'bg-slate-100')}>{c.total}</span>}
            {c?.new_leads > 0 && <span className="rounded-sm bg-blue-600 px-1 text-[10px] font-semibold text-white" title="New">{c.new_leads}</span>}
          </Link>
        );
      })}
    </div>
  );
}

function FollowupCell({ at }) {
  if (!at) return <span className="text-slate-400">—</span>;
  const overdue = new Date(at) < new Date();
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap', overdue ? 'font-medium text-red-700' : 'text-slate-700')} title={formatDateTime(at)}>
      <CalendarClock className="h-3.5 w-3.5" />{overdue ? `Overdue · ${timeAgo(at)}` : timeAgo(at)}
    </span>
  );
}

/** wa.me needs digits with a country code; bare 10-digit numbers are Indian mobiles. */
export function whatsappHref(phone) {
  const d = String(phone || '').replace(/\D/g, '');
  if (!d) return null;
  return `https://wa.me/${d.length === 10 ? `91${d}` : d.replace(/^0+/, '')}`;
}

export function WhatsAppIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...props}>
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35zM12.05 21.5h-.01a9.4 9.4 0 0 1-4.8-1.32l-.34-.2-3.57.94.95-3.48-.22-.36a9.4 9.4 0 0 1-1.44-5.02c0-5.2 4.23-9.43 9.44-9.43 2.52 0 4.89.98 6.67 2.77a9.37 9.37 0 0 1 2.76 6.67c0 5.2-4.24 9.43-9.44 9.43zm8.03-17.46A11.27 11.27 0 0 0 12.05.72C5.8.72.7 5.8.7 12.07c0 2 .52 3.95 1.52 5.67L.6 23.5l5.9-1.55a11.32 11.32 0 0 0 5.54 1.41h.01c6.26 0 11.35-5.09 11.35-11.35 0-3.03-1.18-5.88-3.32-8.02z" />
    </svg>
  );
}

/** Phone layout: one tappable card per lead with one-tap call / WhatsApp. */
function LeadCard({ lead: l, pipelineKey, editable, canTransfer, me, onTransfer, showWebsite, selecting, selected, onToggle }) {
  const wa = whatsappHref(l.phone);
  return (
    <li className={cn('min-w-0 px-3 py-3 active:bg-slate-50', selected && 'bg-[color:var(--hb-97)]')}>
      <Link href={`/crm/leads/${l.id}`} className="block" onClick={selecting ? (e) => { e.preventDefault(); onToggle(l.id); } : undefined} aria-pressed={selecting ? selected : undefined}>
        <div className="flex items-start gap-3">
          <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[14px] font-semibold', selected ? 'bg-[hsl(var(--primary))] text-white' : 'bg-[color:var(--hb-94)] text-primary')}>
            {selected ? <Check className="h-5 w-5" /> : (l.name || '?').trim().charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="truncate text-[15px] font-semibold text-slate-900">{l.name || 'Unnamed lead'}</p>
              {showWebsite && <WebsiteBadge code={l.website_code} />}
              <span className="ml-auto shrink-0 text-[11px] text-slate-400">{timeAgo(l.received_at || l.created_at)}</span>
            </div>
            <p className="truncate text-[12.5px] text-slate-600">{['LANDING_PAGE', 'META_FORM', 'META'].includes(l.source_type) && l.form_name ? <b className="font-semibold text-indigo-600">{l.form_name} · </b> : null}{l.interest || l.form_type || l.external_lead_id}</p>
            {l.phone && <p className="truncate text-[12px] tabular-nums text-slate-500">{l.phone}</p>}
            <p className="flex items-center gap-1 truncate text-[11.5px] tabular-nums text-slate-500"><Clock className="h-3 w-3 shrink-0 text-slate-400" />Arrived {formatDateTime(l.received_at || l.created_at)}</p>
            {(l.location || l.source) && (
              <p className="truncate text-[11.5px] text-slate-400">{[l.location, l.source && `${l.source}${l.medium && l.medium !== 'none' ? ` / ${l.medium}` : ''}`].filter(Boolean).join(' · ')}</p>
            )}
            {(l.junk_reason || !!l.is_duplicate_suspect) && <div className="mt-1 flex flex-wrap items-center gap-1">
              {l.junk_reason && !(pipelineKey === 'career' && l.junk_reason === 'career') && <Badge variant="danger" className="px-1.5 py-0 text-[10px]">{JUNK_LABELS[l.junk_reason] || l.junk_reason}</Badge>}
              {!!l.is_duplicate_suspect && <Badge variant="warning" className="px-1.5 py-0 text-[10px]">Duplicate?</Badge>}
            </div>}
          </div>
        </div>
      </Link>
      <div className="mt-1.5 flex items-center gap-2 pl-[52px] [&_button]:min-h-0">
        <StatusCell lead={l} editable={editable} />
        <span className="min-w-0 flex-1 truncate text-[12px] text-slate-500">
          {l.assigned_user_name ? (l.assigned_user_id === me?.user?.id ? 'You' : l.assigned_user_name) : <span className="text-amber-700">Unassigned</span>}
        </span>
        {l.next_followup_at && <span className="text-[11px]"><FollowupCell at={l.next_followup_at} /></span>}
      </div>
      {!selecting && <div className="mt-2 grid grid-cols-3 gap-2 pl-[52px] [&>*]:h-10 [&>*]:min-h-0">
        {l.phone
          ? <a href={`tel:${l.phone}`} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[color:var(--hb-94)] text-[12.5px] font-semibold text-primary"><Phone className="h-4 w-4" />Call</a>
          : <span className="flex h-10 items-center justify-center rounded-lg bg-slate-50 text-[12px] text-slate-400">No phone</span>}
        {wa
          ? <a href={wa} target="_blank" rel="noopener noreferrer" className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-emerald-50 text-[12.5px] font-semibold text-emerald-700"><WhatsAppIcon className="h-4 w-4" />WhatsApp</a>
          : l.email
            ? <a href={`mailto:${l.email}`} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-slate-100 text-[12.5px] font-semibold text-slate-700"><Mail className="h-4 w-4" />Email</a>
            : <span />}
        {canTransfer
          ? <button onClick={() => onTransfer(l)} className="flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 text-[12.5px] font-semibold text-slate-700">{l.assigned_user_id ? <><ArrowRightLeft className="h-4 w-4" />Transfer</> : <><UserPlus className="h-4 w-4" />Assign</>}</button>
          : l.resume_url
            ? <a href={l.resume_url} target="_blank" rel="noopener noreferrer" className="flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 text-[12.5px] font-semibold text-slate-700"><FileText className="h-4 w-4" />Resume</a>
            : <span />}
      </div>}
    </li>
  );
}

/** Initials chip for the owner column. */
function OwnerChip({ name, you }) {
  const initials = String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[color:var(--hb-92)] to-[color:var(--hb-86)] text-[10px] font-semibold text-primary ring-1 ring-white">{initials}</span>
      <span className={cn('truncate', you && 'font-medium text-slate-900')}>{you ? 'You' : name}</span>
    </span>
  );
}

/*
 * Desktop spreadsheet grid. Row-number gutter, hairline gridlines, sticky header and a sticky lead column, so the
 * sheet scrolls sideways inside its frame instead of pushing the page wider. Sticky cells need an opaque background
 * that tracks the row state (zebra / hover / selected), hence the group-* classes.
 */
const CELL = 'border-b border-r border-slate-200/70 px-3 py-2 align-middle';
const STICKY_BG = 'bg-white group-even:bg-tint-soft group-hover:bg-tint-blue group-data-[state=selected]:bg-tint-blue';
const HEAD = 'sticky top-0 z-[2] h-9 border-b border-r border-slate-200 bg-tint px-3 text-left align-middle text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-500 whitespace-nowrap';

function LeadGrid({ rows, p, pipelineKey, channel, me, can, selected, allSelected, onToggle, onToggleAll, onTransfer, rowOffset }) {
  const editable = can('lead.edit');
  const cols = [
    { key: 'lead', label: 'Lead', w: 240 },
    { key: 'received', label: 'Arrived on', w: 150 },
    { key: 'contact', label: 'Contact', w: 220 },
    p.showWebsite && { key: 'site', label: 'Site', w: 88 },
    { key: 'interest', label: channel === 'client' ? 'Client / project' : p.interestLabel, w: 250 },
    p.showResume && { key: 'resume', label: 'Resume', w: 96 },
    p.showSource && { key: 'source', label: 'Source / campaign', w: 200 },
    { key: 'status', label: 'Status', w: 136 },
    { key: 'owner', label: 'Owner', w: 170 },
    { key: 'followup', label: 'Next follow-up', w: 150 },
  ].filter(Boolean);
  const GUTTER = 68;
  const minWidth = GUTTER + cols.reduce((s, c) => s + c.w, 0);

  return (
    <div className="hidden xl:block">
      <div className="max-h-[calc(100dvh-230px)] min-h-[320px] grid-scroll overflow-auto overscroll-x-contain">
        <table className="w-full table-fixed border-separate border-spacing-0 text-[12.5px] text-slate-700" style={{ minWidth }}>
          <colgroup>
            <col style={{ width: GUTTER }} />
            {cols.map((c) => <col key={c.key} style={{ width: c.w }} />)}
          </colgroup>
          <thead>
            <tr>
              <th className={cn(HEAD, 'left-0 z-[4] px-2')}>
                <label className="flex items-center gap-2">
                  <Checkbox checked={allSelected} onCheckedChange={onToggleAll} aria-label="Select all" />
                  <span className="text-[10px] text-slate-400">#</span>
                </label>
              </th>
              {cols.map((c) => (
                <th key={c.key} className={cn(HEAD, c.key === 'lead' && 'z-[3] shadow-[1px_0_0_rgb(var(--l-slate-300))]')} style={c.key === 'lead' ? { left: GUTTER } : undefined}>{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((l, i) => {
              const sel = selected.includes(l.id);
              const canMove = l.assigned_user_id ? can('lead.reassign') : can('lead.assign');
              const formName = ['LANDING_PAGE', 'META_FORM', 'META'].includes(l.source_type) && l.form_name;
              const arrived = l.received_at || l.created_at;
              return (
                <tr key={l.id} data-state={sel ? 'selected' : undefined} className="group bg-white transition-colors even:bg-tint-soft hover:bg-tint-blue data-[state=selected]:bg-tint-blue">
                  {/* Gutter: checkbox + row number */}
                  <td className={cn(CELL, STICKY_BG, 'sticky left-0 z-[1] px-2', sel && 'shadow-[inset_3px_0_0_hsl(var(--primary))]')}>
                    <label className="flex cursor-pointer items-center gap-2">
                      <Checkbox checked={sel} onCheckedChange={() => onToggle(l.id)} aria-label={`Select ${l.name}`} />
                      <span className="font-mono text-[10.5px] tabular-nums text-slate-400">{rowOffset + i + 1}</span>
                    </label>
                  </td>

                  {/* Lead (sticky) */}
                  <td className={cn(CELL, STICKY_BG, 'sticky z-[1] shadow-[1px_0_0_rgb(var(--l-slate-300))]')} style={{ left: GUTTER }}>
                    <Link href={`/crm/leads/${l.id}`} className="block truncate text-[13px] font-semibold text-slate-900 hover:text-primary hover:underline" title={l.name || ''}>{l.name || 'Unnamed lead'}</Link>
                    <div className="mt-0.5 flex min-w-0 items-center gap-1 text-[10.5px] text-slate-400">
                      <span className="truncate font-mono" title={l.external_lead_id}>{l.external_lead_id}</span>
                      {l.junk_reason && !(pipelineKey === 'career' && l.junk_reason === 'career') && <Badge variant="danger" className="shrink-0 px-1 py-0 text-[9.5px]">{JUNK_LABELS[l.junk_reason] || l.junk_reason}</Badge>}
                      {!!l.is_duplicate_suspect && <Badge variant="warning" className="shrink-0 px-1 py-0 text-[9.5px]" title="Possible duplicate"><Copy className="mr-0.5 h-2.5 w-2.5" />Dup?</Badge>}
                    </div>
                    {l.form_type && pipelineKey !== 'career' && <div className="truncate text-[10.5px] text-slate-400">{l.form_type}</div>}
                  </td>

                  {/* Arrival date + time */}
                  <td className={CELL} title={`Arrived: ${formatDateTime(arrived)} (${timeAgo(arrived)})\nImported to CRM: ${formatDateTime(l.created_at)}`}>
                    <div className="truncate font-medium tabular-nums text-slate-800">{formatDate(arrived)}</div>
                    <div className="mt-0.5 flex items-center gap-1 truncate text-[11px] tabular-nums text-slate-500"><Clock className="h-3 w-3 shrink-0 text-slate-400" />{formatTime(arrived)}</div>
                    <div className="truncate text-[10.5px] text-slate-400">{timeAgo(arrived)}</div>
                  </td>

                  {/* Contact */}
                  <td className={CELL}>
                    {l.phone
                      ? <a href={`tel:${l.phone}`} className="flex items-center gap-1.5 truncate font-medium tabular-nums text-slate-800 hover:text-primary"><Phone className="h-3 w-3 shrink-0 text-slate-400" />{l.phone}</a>
                      : <span className="text-slate-300">—</span>}
                    {l.email && <a href={`mailto:${l.email}`} className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-slate-500 hover:text-primary" title={l.email}><Mail className="h-3 w-3 shrink-0 text-slate-400" /><span className="truncate">{l.email}</span></a>}
                  </td>

                  {p.showWebsite && <td className={CELL}><WebsiteBadge code={l.website_code} /></td>}

                  {/* Interest */}
                  <td className={CELL}>
                    {formName && <div className="truncate text-[10px] font-semibold uppercase tracking-wide text-indigo-600" title={l.form_name}>{l.form_name}</div>}
                    <div className="truncate text-slate-800" title={l.interest || ''}>{l.interest || <span className="text-slate-300">—</span>}</div>
                    {l.location && <div className="truncate text-[11px] text-slate-400" title={l.location}>{l.location}</div>}
                  </td>

                  {p.showResume && (
                    <td className={CELL}>
                      {l.resume_url
                        ? <a href={l.resume_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:underline"><FileText className="h-3.5 w-3.5" />View</a>
                        : <span className="text-slate-300">—</span>}
                    </td>
                  )}

                  {p.showSource && (
                    <td className={CELL}>
                      <div className="truncate text-slate-800">{l.source || '—'}{l.medium && l.medium !== 'none' ? <span className="text-slate-400"> / {l.medium}</span> : ''}</div>
                      {l.campaign && <div className="truncate text-[11px] text-slate-400" title={l.campaign}>{l.campaign}</div>}
                    </td>
                  )}

                  <td className={CELL}><StatusCell lead={l} editable={editable} /></td>

                  {/* Owner */}
                  <td className={CELL}>
                    <div className="flex items-center gap-1">
                      {l.assigned_user_name
                        ? <OwnerChip name={l.assigned_user_name} you={l.assigned_user_id === me?.user?.id} />
                        : <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-inset ring-amber-200"><span className="h-1.5 w-1.5 rounded-full bg-amber-500" />Unassigned</span>}
                      {canMove && (
                        <button className="ml-auto shrink-0 rounded-md p-1 text-slate-400 opacity-60 transition hover:bg-white hover:text-primary hover:shadow-sm group-hover:opacity-100" onClick={() => onTransfer(l)} title={l.assigned_user_id ? 'Transfer lead' : 'Assign lead'} aria-label={`${l.assigned_user_id ? 'Transfer' : 'Assign'} ${l.name || 'lead'}`}>
                          {l.assigned_user_id ? <ArrowRightLeft className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
                        </button>
                      )}
                    </div>
                  </td>

                  <td className={cn(CELL, 'border-r-0 text-[12px]')}><FollowupCell at={l.next_followup_at} /></td>

                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * `channel` ('meta' | 'website') embeds the workspace inside the MPF channel view: no pipeline tabs, channel title,
 * and the summary strip counts only that channel.
 */
function LeadsWorkspaceV2({ pipelineKey = 'all', channel = null, title = null, description = null, icon = null, filterBar = null }) {
  const p = PIPELINES[pipelineKey];
  const embedded = Boolean(channel);
  const v3 = useUiLevel() >= 3;
  const order = usePipelineOrder();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { can, me } = useAuth();
  const { data: lk } = useLookups();
  const qc = useQueryClient();
  const urlPageId = channel === 'meta' ? params.get('pageId') || undefined : undefined;
  const filters = useMemo(() => Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) || ''])), [params]);
  // CRM-wide date range (shared with the dashboard). Explicit from/to in the URL (Filters panel) win over it.
  const [range, setRange] = useLeadsRange();
  const dateFrom = filters.from || filters.to ? filters.from : range.from;
  const dateTo = filters.from || filters.to ? filters.to : range.to;
  const countRange = dateFrom && dateTo ? { from: dateFrom, to: dateTo } : {};
  const { data: pipe } = useQuery({ queryKey: ['leads', 'pipelines', channel, urlPageId, countRange.from, countRange.to], queryFn: () => api(`/crm/pipelines${toQuery({ channel, pageId: urlPageId, ...countRange })}`), staleTime: 60_000 });
  const [search, setSearch] = useState(filters.search);
  const debounced = useDebounced(search);
  const [selected, setSelected] = useState([]);
  const [dialog, setDialog] = useState(null);
  const [rowLead, setRowLead] = useState(null); // lead being transferred from its row
  const [moreFilters, setMoreFilters] = useState(false);
  const [selecting, setSelecting] = useState(false); // touch bulk-select mode for the card list

  const setFilter = (patch) => {
    const next = { ...filters, ...patch };
    if (!('page' in patch)) next.page = '';
    router.replace(`${pathname}${toQuery(next)}`, { scroll: false });
    setSelected([]);
  };
  useEffect(() => {
    if (debounced !== filters.search) setFilter({ search: debounced });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);
  // Search removed from the URL by a link (e.g. the Leads tab): empty the box too, unless the user is still typing.
  useEffect(() => {
    if (!filters.search && search && search === debounced) { setSearch(''); setSelected([]); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.search]);

  const viewFilters = {
    mine: { assignedUserId: 'me' }, unassigned: { assignedUserId: 'unassigned' }, duplicates: { duplicates: 'true' },
    new: { statusId: lk?.statuses?.find((s) => s.code === 'NEW')?.id || '' },
  }[filters.view] || {};
  const { view, pages, ...apiFilters } = filters; // `pages` only says which Meta view is open
  // The `channel` prop always wins over the URL, so embedded channel views (MPF website, Meta) never mix channels.
  const query = { ...apiFilters, summary: (channel === 'meta' || (v3 && channel === 'client')) && filters.junk !== 'only' ? true : undefined, from: dateFrom, to: dateTo, ...viewFilters, ...(channel ? { channel } : {}), pipeline: p.apiPipeline || pipelineKey, page: filters.page || 1, limit: 50 };

  const { data, isLoading, isError, error, refetch, isFetching, isPlaceholderData } = useQuery({
    queryKey: ['leads', query], queryFn: () => api(`/crm/leads${toQuery(query)}`), placeholderData: keepPreviousData,
    // Keep the list live: new leads appear without a manual reload.
    refetchInterval: 30_000, refetchOnWindowFocus: true,
  });

  const busy = useAreaBusy(isPlaceholderData);
  const rows = data?.rows || [];
  const allSelected = rows.length > 0 && rows.every((r) => selected.includes(r.id));
  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const has = (f) => p.filters.includes(f);
  const activeFilters = ['websiteId', 'statusId', 'source', 'sourceType', 'campaign', 'interest', 'formType', 'assignedUserId', 'from', 'to', 'junk'].filter((k) => filters[k]).length;
  // Filters that live only in the "More filters" panel (status and owner have their own chips on wider screens).
  const panelFilters = ['websiteId', 'source', 'sourceType', 'campaign', 'interest', 'formType', 'from', 'to', 'junk'].filter((k) => filters[k]).length;
  const clearFilters = () => {
    setSearch('');
    // Channel pages stay on the Page or client that is open.
    if (v3 && embedded) { router.replace(`${pathname}${toQuery({ channel: filters.channel, pageId: filters.pageId, pages: filters.pages, clientName: filters.clientName })}`, { scroll: false }); return; }
    router.replace(params.get('channel') ? `${pathname}?channel=${params.get('channel')}` : pathname);
  };
  const formTypes = (pipe?.formTypes || []).filter((f) => !p.website || f.website === p.website).filter((f) => pipelineKey !== 'rmw' || f.form_type?.toLowerCase() !== 'career');
  const stats = pipelineKey === 'all' && !channel ? (v3 ? sumCounts(pipe?.counts, order) : null) : query.summary ? data?.summary : pipelineKey === 'all' ? null : pipe?.counts?.[pipelineKey];

  const exportCsv = async () => {
    try {
      const res = await api(`/crm/leads/export${toQuery({ ...query, page: 1, limit: 100 })}`, { raw: true });
      const url = URL.createObjectURL(await res.blob());
      Object.assign(document.createElement('a'), { href: url, download: `${pipelineKey}-leads-${new Date().toISOString().slice(0, 10)}.csv` }).click();
      URL.revokeObjectURL(url);
    } catch (e) { toast.error(apiMessage(e)); }
  };

  const canAdd = can('lead.create') && pipelineKey !== 'career' && channel !== 'meta' && channel !== 'client';
  // Reload the list and every count around it (summary strip, tabs, page cards).
  const reloadAll = () => { qc.invalidateQueries({ queryKey: ['leads'] }); qc.invalidateQueries({ queryKey: ['meta'] }); refetch(); };

  const colCount = 7 + (p.showWebsite ? 1 : 0) + (p.showSource ? 1 : 0);

  return (
    <div className={embedded ? 'crm-wide min-w-0' : 'crm-wide min-w-0 -mx-4 -mt-4 sm:-mx-6 sm:-mt-5 lg:-mx-7 lg:-mt-2'}>
      {!p.standalone && !embedded && (v3
        ? <LeadTabs active={pipelineKey} counts={pipe?.counts && { ...pipe.counts, all: sumCounts(pipe.counts, order) }} />
        : <PipelineTabs active={pipelineKey} counts={pipe?.counts} />)}

      <div className={cn(!embedded && 'px-4 sm:px-6 lg:px-7', embedded ? 'pt-0' : p.standalone ? 'pt-4' : 'pt-3')}>
        {/* Title row */}
        {v3 && !embedded && <h1 className="sr-only">{title || p.title}</h1>}
        {!v3 && (!embedded || canAdd) && <div className={cn('mb-2 flex items-center gap-2', embedded ? 'justify-end' : 'justify-between')}>
          {!embedded && (
            <div>
              <h1 className="flex items-center gap-2 text-[17px] font-semibold text-slate-900">{icon || <PipelineLogo src={p.logo} className="h-6 w-6" />}{title || p.title}</h1>
              <p className="hidden text-[12px] text-muted-foreground sm:block">{description || p.description}</p>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {canAdd && <Button size="sm" className="hidden lg:inline-flex" onClick={() => setDialog('create')}><Plus />Add lead</Button>}
          </div>
        </div>}

        {/* Date range: applies to the summary strip, the list and exports */}
        <div className={v3 ? cn('mb-4 flex flex-wrap items-center gap-3', !filterBar && 'justify-between') : undefined}>
        {filters.junk !== 'only' && (
          <DateRangeFilter className={v3 ? 'min-w-0' : 'mb-3'} value={filters.from || filters.to ? { preset: 'custom', from: filters.from, to: filters.to } : range}
            onChange={(r) => { setRange(r); if (filters.from || filters.to) setFilter({ from: '', to: '' }); }} />
        )}
        {filterBar}
        {v3 && canAdd && <Button className="ml-auto hidden lg:inline-flex" onClick={() => setDialog('create')}><Plus />Add lead</Button>}
        </div>

        {/* Pipeline summary strip */}
        {v3 && stats && filters.junk !== 'only' && <LeadStats stats={stats} />}
        {!v3 && stats && filters.junk !== 'only' && (
          <div className="crm-sticky-summary mb-3 grid grid-cols-3 gap-px overflow-hidden rounded-xl border bg-slate-200/70 sm:grid-cols-6">
            {[['Total', stats.total], ['New', stats.new_leads], ['Today', stats.today], ['Unassigned', stats.unassigned, stats.unassigned > 0 && 'text-amber-700'], ['Overdue follow-ups', stats.overdue, stats.overdue > 0 && 'text-red-700'], ['Converted', stats.converted, 'text-emerald-700']].map(([label, val, tone]) => (
              <div key={label} className="bg-white px-3 py-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
                <p className={cn('text-[17px] font-semibold tabular-nums text-slate-900', tone)}>{val ?? 0}</p>
              </div>
            ))}
          </div>
        )}

        {/* Toolbar */}
        <div className="rounded-t-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/80 px-2.5 py-2">
            <div className="order-2 flex max-w-full shrink-0 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-0.5 sm:order-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {VIEWS.filter((v) => !v.perm || can(v.perm)).map((v) => (
                <button key={v.key} onClick={() => setFilter({ view: v.key })} className={cn('whitespace-nowrap rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors', filters.view === v.key ? 'bg-white text-primary shadow-sm ring-1 ring-slate-200' : 'text-slate-600 hover:text-slate-900')}>{v.label}</button>
              ))}
            </div>
            <div className="relative order-1 basis-full sm:order-none sm:min-w-[200px] sm:flex-1 sm:basis-auto">
              <SearchInput
                shortcut
                value={search}
                onChange={setSearch}
                placeholder={channel === 'meta' ? 'Search name, phone, email, form, campaign…' : 'Search name, phone, email, lead ID…'}
                aria-label="Search leads"
              />
            </div>
            <div className="order-3 flex w-full items-center gap-2 sm:order-none sm:w-auto sm:flex-wrap">
              {/* Filter chips (tablet/desktop). Each tints blue while it narrows the list. */}
              <div className="hidden min-w-0 flex-wrap items-center gap-1.5 sm:flex">
                {has('status') && (
                  <Select variant="filter" icon={CircleDot} label="Status" value={filters.statusId} onChange={(e) => setFilter({ statusId: e.target.value })} aria-label="Status">
                    <option value="">Any status</option>{lk?.statuses?.map((s) => <option key={s.id} value={s.id} data-dot={s.color || 'slate'}>{s.name}</option>)}
                  </Select>
                )}
                {has('owner') && (
                  <Select variant="filter" icon={UserRound} label="Owner" value={filters.assignedUserId} onChange={(e) => setFilter({ assignedUserId: e.target.value })} aria-label="Owner">
                    <option value="">Any owner</option><option value="me">Me</option>
                    {can('lead.view_all') && <option value="unassigned">Unassigned</option>}
                    {can('lead.view_all') && lk?.users?.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
                  </Select>
                )}
                <Select variant="filter" icon={ArrowDownUp} resetValue="created_at:desc" value={`${filters.sort || 'created_at'}:${filters.dir || 'desc'}`} onChange={(e) => { const [sort, dir] = e.target.value.split(':'); setFilter({ sort, dir }); }} aria-label="Sort">
                  <option value="created_at:desc">Newest first</option><option value="created_at:asc">Oldest first</option>
                  <option value="updated_at:desc">Recently updated</option><option value="name:asc">Name A–Z</option><option value="status:asc">By status</option>
                </Select>
                <Button className={cn('min-w-0 sm:h-9 lg:h-8', (moreFilters || panelFilters) && 'border-[hsl(var(--primary)/0.35)] bg-[hsl(var(--primary)/0.06)] text-primary hover:bg-[hsl(var(--primary)/0.09)] hover:text-primary')} variant="outline" size="sm" onClick={() => setMoreFilters((v) => !v)} aria-expanded={moreFilters}>
                  <SlidersHorizontal />More filters{panelFilters ? <span className="ml-0.5 rounded-full bg-[hsl(var(--primary))] px-1.5 text-[10.5px] font-semibold leading-[18px] text-white">{panelFilters}</span> : null}
                </Button>
                {activeFilters > 0 && <Button className="min-w-0 text-slate-500 sm:h-9 lg:h-8" variant="ghost" size="sm" onClick={clearFilters}><X />Clear</Button>}
              </div>
              {/* Phones: one Filters button opens the panel that holds every filter. */}
              <Button className="flex-1 sm:hidden" variant={moreFilters || activeFilters ? 'secondary' : 'outline'} size="sm" onClick={() => setMoreFilters((v) => !v)} aria-expanded={moreFilters}>
                <SlidersHorizontal />Filters{activeFilters ? <span className="ml-0.5 rounded-full bg-[hsl(var(--primary))] px-1.5 text-[10.5px] font-semibold leading-[18px] text-white">{activeFilters}</span> : null}
              </Button>
              <span className="mx-0.5 hidden h-5 w-px bg-slate-200 sm:block" aria-hidden />
              <Button className="min-w-0 sm:h-9 lg:h-8" variant="ghost" size="sm" onClick={reloadAll} disabled={isFetching} title="Reload leads">
                <RefreshCw className={isFetching ? 'animate-spin' : ''} /><span className="sr-only xl:not-sr-only">Reload</span>
              </Button>
              {can('lead.export') && <Button className="min-w-0 sm:h-9 lg:h-8" variant="ghost" size="sm" onClick={exportCsv} title="Export these leads as CSV"><Download /><span className="max-sm:sr-only">Export</span></Button>}
            </div>
          </div>

          {moreFilters && (
            <div className="grid grid-cols-1 gap-2 border-b bg-slate-50/70 px-2.5 py-2 min-[400px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
              {/* Phones: the primary selects live in this panel so the toolbar stays one row. */}
              {has('status') && (
                <Select className="sm:hidden" value={filters.statusId} onChange={(e) => setFilter({ statusId: e.target.value })} aria-label="Status">
                  <option value="">Any status</option>{lk?.statuses?.map((s) => <option key={s.id} value={s.id} data-dot={s.color || 'slate'}>{s.name}</option>)}
                </Select>
              )}
              {has('owner') && (
                <Select className="sm:hidden" value={filters.assignedUserId} onChange={(e) => setFilter({ assignedUserId: e.target.value })} aria-label="Owner">
                  <option value="">Any owner</option><option value="me">Me</option>
                  {can('lead.view_all') && <option value="unassigned">Unassigned</option>}
                  {can('lead.view_all') && lk?.users?.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
                </Select>
              )}
              <Select className="sm:hidden" value={`${filters.sort || 'created_at'}:${filters.dir || 'desc'}`} onChange={(e) => { const [sort, dir] = e.target.value.split(':'); setFilter({ sort, dir }); }} aria-label="Sort">
                <option value="created_at:desc">Newest first</option><option value="created_at:asc">Oldest first</option>
                <option value="updated_at:desc">Recently updated</option><option value="name:asc">Name A–Z</option><option value="status:asc">By status</option>
              </Select>
              {has('website') && <Select value={filters.websiteId} onChange={(e) => setFilter({ websiteId: e.target.value })} aria-label="Website"><option value="">All websites</option>{lk?.websites?.map((w) => <option key={w.id} value={w.id}>{w.code}</option>)}</Select>}
              {has('source') && <Select value={filters.source} onChange={(e) => setFilter({ source: e.target.value })} aria-label="Source"><option value="">Any source</option>{lk?.sources?.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}</Select>}
              {has('source') && <Select value={filters.sourceType} onChange={(e) => setFilter({ sourceType: e.target.value })} aria-label="Channel"><option value="">Any channel</option>{LEAD_SOURCE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>}
              {has('campaign') && <Input value={filters.campaign} onChange={(e) => setFilter({ campaign: e.target.value })} placeholder="Campaign" aria-label="Campaign" />}
              {has('interest') && <Input value={filters.interest} onChange={(e) => setFilter({ interest: e.target.value })} placeholder={p.interestPlaceholder} aria-label={p.interestLabel} />}
              {has('formType') && formTypes.length > 0 && (
                <Select value={filters.formType} onChange={(e) => setFilter({ formType: e.target.value })} aria-label="Form">
                  <option value="">{`Any ${(p.formTypeLabel || 'form').toLowerCase()}`}</option>
                  {[...new Set(formTypes.map((f) => f.form_type))].map((f) => <option key={f} value={f}>{f}</option>)}
                </Select>
              )}
              {has('dates') && <Input type="date" min={FILTER_MIN_DATE} max={filters.to || filterMaxDate()} value={filters.from} onChange={(e) => setFilter({ from: e.target.value })} aria-label="Received from" title="Received from" />}
              {has('dates') && <Input type="date" min={filters.from || FILTER_MIN_DATE} max={filterMaxDate()} value={filters.to} onChange={(e) => setFilter({ to: e.target.value })} aria-label="Received to" title="Received to" />}
              {has('quality') && <Select value={filters.junk} onChange={(e) => setFilter({ junk: e.target.value })} aria-label="Lead quality"><option value="">Genuine leads</option><option value="only">Junk / spam only</option><option value="all">Include junk</option></Select>}
              <Button variant="outline" size="sm" className="sm:hidden" onClick={() => setMoreFilters(false)}>Done</Button>
              {activeFilters > 0 && <Button variant="ghost" size="sm" onClick={clearFilters}><X />Clear all</Button>}
            </div>
          )}

          {selected.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-b bg-[color:var(--hb-97)] px-2.5 py-1.5 text-[12px]">
              <span className="font-semibold text-primary">{selected.length} selected</span>
              {(can('lead.assign') || can('lead.reassign')) && <Button size="sm" variant="outline" onClick={() => setDialog('assign')}><UserPlus />Assign owner</Button>}
              {can('lead.edit') && <Button size="sm" variant="outline" onClick={() => setDialog('status')}><Tag />Change status</Button>}
              <Button size="sm" variant="ghost" onClick={() => { setSelected([]); setSelecting(false); }}>Clear selection</Button>
            </div>
          )}
        </div>

        {/* Table */}
        <div className="overflow-hidden rounded-b-2xl border border-t-0 border-slate-200/90 bg-white shadow-[0_8px_24px_-16px_rgb(15_23_42/0.18)]">
          {isLoading ? <TableSkeleton cols={colCount} /> : isError ? <ErrorState error={error} onRetry={refetch} /> : rows.length === 0 ? (
            <EmptyState title="No leads match" description={activeFilters || filters.search || filters.view ? 'Try another view or remove some filters.' : 'Leads from this source will appear here automatically.'} />
          ) : (
            <div className={busy}>
              {(can('lead.edit') || can('lead.assign') || can('lead.reassign')) && (
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-1 text-[12px] text-slate-500 xl:hidden">
                  {selecting
                    ? <button className="min-h-[40px] font-medium text-primary" onClick={() => setSelected(allSelected ? [] : rows.map((r) => r.id))}>{allSelected ? 'Deselect all' : 'Select all on page'}</button>
                    : <span>{data?.meta?.total != null ? `${data.meta.total.toLocaleString('en-IN')} leads` : ''}</span>}
                  <button className="min-h-[40px] rounded-md px-3 font-medium text-slate-700 active:bg-slate-100" onClick={() => { if (selecting) setSelected([]); setSelecting((v) => !v); }}>{selecting ? 'Cancel' : 'Select'}</button>
                </div>
              )}
              <ul className="divide-y divide-slate-100 md:grid md:grid-cols-2 md:divide-y-0 md:[&>li:nth-child(odd)]:border-r md:[&>li]:border-b md:[&>li]:border-slate-100 xl:hidden">
                {rows.map((l) => (
                  <LeadCard key={l.id} lead={l} pipelineKey={pipelineKey} editable={can('lead.edit')} me={me} showWebsite={p.showWebsite}
                    selecting={selecting} selected={selected.includes(l.id)} onToggle={toggle}
                    canTransfer={l.assigned_user_id ? can('lead.reassign') : can('lead.assign')} onTransfer={setRowLead} />
                ))}
              </ul>
              {v3 ? (
                <LeadTable rows={rows} listKey={JSON.stringify(query)} p={p} pipelineKey={pipelineKey} channel={channel} me={me} can={can} selected={selected} allSelected={allSelected}
                  onToggle={toggle} onToggleAll={(v) => setSelected(v ? rows.map((r) => r.id) : [])} onTransfer={setRowLead}
                  renderStatus={(l) => <StatusCell lead={l} editable={can('lead.edit')} />} whatsappHref={whatsappHref} WhatsAppIcon={WhatsAppIcon} junkLabels={JUNK_LABELS} />
              ) : <LeadGrid rows={rows} p={p} pipelineKey={pipelineKey} channel={channel} me={me} can={can} selected={selected} allSelected={allSelected}
                onToggle={toggle} onToggleAll={(v) => setSelected(v ? rows.map((r) => r.id) : [])} onTransfer={setRowLead} rowOffset={((Number(filters.page) || 1) - 1) * 50} />}
            </div>
          )}
          <Pagination meta={data?.meta} onPage={(page) => setFilter({ page: String(page) })} />
        </div>
      </div>

      {can('lead.create') && pipelineKey !== 'career' && (
        <button onClick={() => setDialog('create')} aria-label="Add lead"
          className="fixed bottom-[calc(max(env(safe-area-inset-bottom),14px)+80px)] right-4 md:bottom-[calc(max(env(safe-area-inset-bottom),18px)+92px)] md:right-6 z-30 flex h-14 w-14 items-center justify-center rounded-2xl bg-[hsl(var(--primary))] text-white shadow-lg shadow-[hsl(var(--primary))]/30 lg:hidden">
          <Plus className="h-6 w-6" />
        </button>
      )}
      <CreateLeadDialog open={dialog === 'create'} onOpenChange={(o) => !o && setDialog(null)} />
      <AssignDialog open={dialog === 'assign'} onOpenChange={(o) => !o && setDialog(null)} leadIds={selected} sourceTypes={rows.filter((r) => selected.includes(r.id)).map((r) => r.source_type)} onDone={() => setSelected([])} />
      {rowLead && <AssignDialog open onOpenChange={(o) => !o && setRowLead(null)} leadIds={[rowLead.id]} currentOwner={rowLead.assigned_user_id ? { id: rowLead.assigned_user_id, name: rowLead.assigned_user_name } : null} leadName={rowLead.name} sourceTypes={[rowLead.source_type]} />}
      <BulkStatusDialog open={dialog === 'status'} onOpenChange={(o) => !o && setDialog(null)} leadIds={selected} onDone={() => setSelected([])} />
    </div>
  );
}

export function LeadsWorkspace(props) { const v = useUiVersion(); if (v === null) return null; return v === 2 ? <LeadsWorkspaceV2 {...props} /> : <LegacyLeadsWorkspace {...props} />; }
