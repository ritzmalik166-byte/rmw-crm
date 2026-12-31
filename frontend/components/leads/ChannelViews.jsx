'use client';
/** 3.0 Meta Leads and Client Leads: a strip of Pages / clients to switch between, and compact filter buttons. 2.0 keeps its own views. */
import Link from 'next/link';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Building2, Check, ChevronDown, FileText, Handshake, Hash, Image as ImageIcon, Layers, LayoutGrid, Megaphone, Search, ShieldAlert, Users2, X } from 'lucide-react';
import { api } from '@/lib/api';
import { cn, timeAgo, toQuery } from '@/lib/utils';
import { Card } from '@/components/ui/card';
import { EmptyState, Skeleton } from '@/components/ui/feedback';
import { useLeadsRange } from '@/components/ui/date-range';
import { FacebookLogo, InstagramLogo } from '@/components/integrations/BrandLogos';
import { MetaMark } from '@/components/integrations/MetaLogo';
import { MetaLeadFormsList, useMetaLeadForms } from '@/components/marketing/MetaLeadForms';
import { LeadsWorkspace } from '@/components/leads/LeadsWorkspace';
import { AD_LEVELS, Highlight, PageAvatar, matchesWords, useUnseenLeads } from '@/components/leads/MpfChannels';

const num = (n) => Number(n || 0).toLocaleString('en-IN');
const AD_ICONS = { metaCampaign: Megaphone, adSet: Layers, ad: ImageIcon };

/** Change query params in place; any filter change goes back to the first page of results. */
function useSetParams() {
  const router = useRouter(); const pathname = usePathname(); const params = useSearchParams();
  return (patch) => {
    const next = new URLSearchParams(params.toString());
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    next.delete('page');
    router.replace(`${pathname}${next.size ? `?${next}` : ''}`, { scroll: false });
  };
}

/* ── Strip of Pages / clients ── */
function SourceStrip({ label, items }) {
  const ref = useRef(null);
  const active = items.find((i) => i.active)?.key;
  useEffect(() => {
    const box = ref.current; const el = box?.querySelector('[aria-current="page"]');
    if (el) box.scrollLeft = el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2;
  }, [active]);
  return (
    <nav ref={ref} aria-label={label} className="relative flex gap-1 overflow-x-auto overscroll-x-contain p-2 [scrollbar-width:thin]">
      {items.map((i) => {
        const Tag = i.href ? Link : 'div';
        return (
          <Tag key={i.key} {...(i.href ? { href: i.href, scroll: false } : {})} aria-current={i.active ? 'page' : undefined} title={i.title || i.name}
            className={cn('flex min-h-[52px] max-w-[280px] shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 transition-colors', i.active ? 'bg-primary/10 ring-1 ring-inset ring-primary/30' : i.href && 'hover:bg-tint-soft')}>
            <span className="relative shrink-0">{i.avatar}
              {i.unseen > 0 && <span className="absolute -right-1.5 -top-1.5 min-w-[17px] rounded-full bg-red-600 px-1 text-center text-[10.5px] font-semibold leading-[17px] text-white ring-2 ring-white">{i.unseen > 99 ? '99+' : i.unseen}<span className="sr-only"> new</span></span>}
            </span>
            <span className="min-w-0 leading-tight">
              <span className={cn('block truncate text-[13px] font-semibold', i.active ? 'text-primary' : 'text-slate-800')}>{i.name}</span>
              <span className="mt-0.5 block whitespace-nowrap text-[11.5px] tabular-nums text-slate-500">{num(i.total)} leads{i.today > 0 && <span className="font-medium text-emerald-700"> · {num(i.today)} today</span>}</span>
            </span>
          </Tag>
        );
      })}
    </nav>
  );
}

const IconTile = ({ icon: Icon, children }) => <span className="flex h-8 w-8 items-center justify-center rounded-full bg-tint text-slate-600">{children || <Icon className="h-4 w-4" />}</span>;
/** Client's own logo (from the API), or its initials when there is none. */
function ClientMark({ client: c }) {
  const [failed, setFailed] = useState(false);
  if (!c.logo || failed) return <Initials name={c.client} />;
  return <img src={c.logo} alt="" onError={() => setFailed(true)} className="h-8 w-[68px] object-contain" />;
}
const TONES = ['bg-blue-100 text-blue-800', 'bg-emerald-100 text-emerald-800', 'bg-amber-100 text-amber-900', 'bg-rose-100 text-rose-800', 'bg-cyan-100 text-cyan-900'];
function Initials({ name }) {
  const s = String(name || '?');
  return <span className={cn('flex h-8 w-8 items-center justify-center rounded-full text-[11.5px] font-semibold', TONES[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length])}>{s.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}</span>;
}

/* ── Filter button with a searchable list. Bars show each option's leads next to the busiest one. ── */
function FilterPill({ icon: Icon, label, items, value, onChange, freeText = false }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const [shift, setShift] = useState(0);
  const box = useRef(null); const pop = useRef(null); const btn = useRef(null); const listId = useId();
  const close = (focus) => { setOpen(false); setQ(''); setHi(0); if (focus) btn.current?.focus(); };
  useEffect(() => {
    if (!open) return undefined;
    const out = (e) => { if (!box.current?.contains(e.target)) close(); };
    document.addEventListener('pointerdown', out);
    return () => document.removeEventListener('pointerdown', out);
  }, [open]);
  // Keep the list inside the screen when the button sits near the right edge.
  useLayoutEffect(() => {
    if (!open || !pop.current) return;
    const left = box.current.getBoundingClientRect().left;
    setShift(Math.min(0, document.documentElement.clientWidth - 12 - left - pop.current.offsetWidth));
  }, [open]);
  useEffect(() => { if (open) document.getElementById(`${listId}-${hi}`)?.scrollIntoView({ block: 'nearest' }); }, [hi, open, listId]);

  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const list = (words.length ? items.filter((i) => matchesWords(i.code ? `${i.name} ${i.code}` : i.name, words)) : items).slice(0, 50);
  const options = freeText && q.trim() && !list.some((i) => i.name.toLowerCase() === q.trim().toLowerCase()) ? [...list, { id: q.trim(), name: `Contains “${q.trim()}”` }] : list;
  const max = Math.max(1, ...items.map((i) => i.total || 0));
  const current = value ? items.find((i) => i.id === value)?.name || value : '';
  const pick = (id) => { close(true); onChange(id === value ? '' : id); };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, options.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter' && options[hi]) { e.preventDefault(); pick(options[hi].id); }
    else if (e.key === 'Escape') { e.preventDefault(); close(true); }
    else if (e.key === 'Tab') close();
  };
  const off = !items.length && !value && !freeText;
  return (
    <div ref={box} className={cn('relative max-w-full', open && 'z-40')}>
      <div className={cn('flex h-10 max-w-full items-center rounded-lg border bg-white text-[13px] transition-colors lg:h-9', value ? 'border-primary/40 bg-[linear-gradient(hsl(var(--primary)/0.1),hsl(var(--primary)/0.1))] text-primary' : open ? 'border-primary text-slate-900' : 'border-line-field text-slate-700 hover:border-slate-400', off && 'opacity-50')}>
        <button ref={btn} type="button" disabled={off} onClick={() => (open ? close() : setOpen(true))} aria-haspopup="listbox" aria-expanded={open} title={current || undefined}
          className={cn('flex h-full min-w-0 items-center gap-2 rounded-lg pl-3 font-medium outline-none focus-visible:ring-2 focus-visible:ring-primary/40', value ? 'pr-1' : 'pr-2.5')}>
          <Icon className="h-4 w-4 shrink-0 opacity-70" /><span className="shrink-0">{label}{value && ':'}</span>
          {value ? <span className="max-w-[190px] truncate font-semibold">{current}</span> : <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform', open && 'rotate-180')} />}
        </button>
        {value && <button type="button" onClick={() => onChange('')} aria-label={`Remove ${label.toLowerCase()} filter`} className="flex h-full w-8 shrink-0 items-center justify-center rounded-r-lg hover:bg-primary/10"><X className="h-3.5 w-3.5" /></button>}
      </div>
      {open && (
        <div ref={pop} style={{ left: shift }} className="absolute top-[calc(100%+6px)] w-[min(380px,calc(100vw-24px))] overflow-hidden rounded-[10px] border border-line bg-white shadow-[0_12px_32px_-10px_rgb(27_37_71/0.28)]">
          <div className="relative border-b border-line">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setHi(0); }} onKeyDown={onKey} role="combobox" aria-expanded aria-controls={listId} aria-activedescendant={options[hi] ? `${listId}-${hi}` : undefined}
              aria-label={`Search ${label.toLowerCase()}`} placeholder={freeText ? `Search or type a ${label.toLowerCase()}` : `Search ${items.length} ${label.toLowerCase()}${items.length === 1 ? '' : 's'}`}
              className="h-11 w-full bg-transparent pl-10 pr-3 text-[16px] outline-none sm:text-[13.5px]" />
          </div>
          <div id={listId} role="listbox" aria-label={label} className="max-h-[320px] overflow-y-auto p-1.5">
            {options.map((i, n) => (
              <button key={i.id} id={`${listId}-${n}`} type="button" role="option" tabIndex={-1} aria-selected={i.id === value} onMouseMove={() => setHi(n)} onClick={() => pick(i.id)}
                className={cn('block w-full rounded-md px-2.5 py-2 text-left', n === hi && 'bg-tint')}>
                <span className="flex items-start gap-3">
                  <span className={cn('line-clamp-2 min-w-0 flex-1 break-words text-[13px] leading-snug', i.id === value ? 'font-semibold text-primary' : 'text-slate-800')}><Highlight text={i.name} term={words[0]} /></span>
                  {i.id === value && <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />}
                  {i.total != null && <span className="shrink-0 text-[13px] font-semibold tabular-nums text-slate-900">{num(i.total)}</span>}
                </span>
                {i.total != null && <span aria-hidden className="mt-1.5 block h-[3px] rounded-full bg-track"><span className="block h-full rounded-full bg-primary/70" style={{ width: `${(100 * i.total) / max}%` }} /></span>}
                {(i.code || i.lastLeadAt) && (
                  <span className="mt-1 flex flex-wrap gap-x-2 text-[11.5px] tabular-nums text-slate-500">
                    {i.code && <span>ID <Highlight text={i.code} term={words.find((w) => i.code.includes(w))} /></span>}
                    {i.metaLeads != null && <span title="Lead count reported by Meta for this form">Meta: {num(i.metaLeads)}</span>}
                    {i.lastLeadAt && <span>Last lead {timeAgo(i.lastLeadAt)}</span>}
                  </span>
                )}
              </button>
            ))}
            {!options.length && <p className="px-3 py-6 text-center text-[13px] text-slate-500">{q ? `Nothing matches “${q}”.` : 'Nothing to choose from yet.'}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

/** Small box to open a form's leads by its Meta form ID. Pasted text such as "f:1234567890" is reduced to the number. */
function FormIdFilter({ value, onChange }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const apply = (e) => { e.preventDefault(); if (v !== value) onChange(v); };
  return (
    <form onSubmit={apply} role="search" className={cn('flex h-10 items-center rounded-lg border bg-white text-[13px] focus-within:border-slate-400 lg:h-9', value ? 'border-primary/40 text-primary' : 'border-line-field text-slate-700')}>
      <Hash aria-hidden className="ml-2.5 h-4 w-4 shrink-0 opacity-70" />
      <input value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, '').slice(0, 32))} inputMode="numeric" autoComplete="off" aria-label="Form ID" placeholder="Form ID"
        className="h-full w-[150px] !border-0 bg-transparent px-2 !shadow-none text-[16px] tabular-nums outline-none sm:text-[13px]" />
      {v && v !== value && <button type="submit" aria-label="Show leads for this form ID" className="flex h-full w-8 shrink-0 items-center justify-center rounded-r-lg hover:bg-primary/10"><Search className="h-3.5 w-3.5" /></button>}
      {value && v === value && <button type="button" onClick={() => onChange('')} aria-label="Remove form ID filter" className="flex h-full w-8 shrink-0 items-center justify-center rounded-r-lg hover:bg-primary/10"><X className="h-3.5 w-3.5" /></button>}
    </form>
  );
}

const PLATFORMS = [['', 'All', null], ['facebook', 'Facebook', FacebookLogo], ['instagram', 'Instagram', InstagramLogo]];
function PlatformSwitch({ value, onChange }) {
  return (
    <div role="group" aria-label="Platform" className="flex h-10 items-center rounded-lg border border-line-field bg-white p-[3px] lg:h-9">
      {PLATFORMS.map(([k, label, Icon]) => (
        <button key={label} type="button" aria-pressed={value === k} onClick={() => onChange(k)}
          className={cn('flex h-full items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium transition-colors', value === k ? 'bg-primary/10 text-primary' : 'text-slate-600 hover:text-slate-900')}>
          {Icon && <Icon className="h-4 w-4" />}{label}
        </button>
      ))}
    </div>
  );
}

const FilterRow = ({ children, onClear }) => (
  <div className="relative z-[25] flex max-w-full flex-wrap items-center gap-2">
    {children}
    {onClear && <button type="button" onClick={onClear} className="h-10 rounded-md px-2 text-[13px] font-medium text-slate-600 hover:text-slate-900 hover:underline lg:h-9">Clear filters</button>}
  </div>
);

/* ── Meta Leads ── */
const TABS = [['leads', 'Leads', Users2], ['junk', 'Junk & test', ShieldAlert], ['forms', 'Lead forms', FileText]];

export function MetaChannelV3() {
  const params = useSearchParams(); const pathname = usePathname(); const set = useSetParams();
  const get = (k) => params.get(k) || '';
  const pageId = get('pageId'); const formId = get('formId'); const source = get('source');
  const tab = get('tab') === 'forms' ? 'forms' : get('junk') === 'only' ? 'junk' : 'leads';
  const [range] = useLeadsRange();
  const dates = get('from') || get('to') ? { from: get('from') || undefined, to: get('to') || undefined } : { from: range.from || undefined, to: range.to || undefined };
  const { data: forms } = useMetaLeadForms();
  const { data: pages, isLoading } = useQuery({ queryKey: ['meta', 'page-cards'], queryFn: () => api('/crm/meta/pages'), staleTime: 15_000, refetchInterval: 30_000, refetchOnWindowFocus: true });
  const unseen = useUnseenLeads(pages, pageId || null);
  const { data: junkCount } = useQuery({
    queryKey: ['leads', 'channel', 'meta', 'junk', pageId, dates.from, dates.to],
    queryFn: () => api(`/crm/leads${toQuery({ pipeline: 'mpf', channel: 'meta', junk: 'only', limit: 1, pageId: pageId || undefined, ...dates })}`).then((r) => r?.meta?.total ?? 0), staleTime: 60_000,
  });
  const landing = tab !== 'forms' && Boolean(pages?.length) && !pageId && get('pages') !== 'all' && !formId;
  const sel = Object.fromEntries(AD_LEVELS.map((l) => [l.key, get(l.key)]));
  const fq = { channel: 'meta', pipeline: 'mpf', pageId: pageId || undefined, formId: formId || undefined, source: source || undefined, junk: get('junk') || undefined, ...dates, ...sel };
  const { data: facets } = useQuery({ queryKey: ['meta', 'ad-facets', fq], queryFn: () => api(`/crm/meta/ad-facets${toQuery(fq)}`), staleTime: 30_000, placeholderData: (prev) => prev, enabled: !landing && tab !== 'forms' });

  const all = !pageId;
  const view = pageId ? { pageId } : { pages: 'all' };
  const href = (q) => `${pathname}${toQuery({ channel: 'meta', ...q })}`;
  const keepTab = tab === 'junk' ? { junk: 'only' } : tab === 'forms' ? { tab: 'forms' } : {};
  // Switching between Leads, Junk and Forms keeps every chosen filter. Clicking Leads while already on it shows all leads again.
  const tabHref = (k) => {
    if (k === 'leads' && tab === 'leads') return href(view);
    const next = Object.fromEntries(params);
    ['page', 'junk', 'tab'].forEach((x) => delete next[x]);
    return href({ ...next, ...view, ...(k === 'junk' ? { junk: 'only' } : k === 'forms' ? { tab: 'forms' } : {}) });
  };
  const pageForms = (forms || []).filter((f) => all || f.pageId === pageId);
  const sum = (k) => (pages || []).reduce((n, p) => n + Number(p[k] || 0), 0);
  const counts = { leads: pages ? (all ? sum('total') : pages.find((p) => p.id === pageId)?.total) : undefined, junk: junkCount, forms: forms ? pageForms.length : undefined };
  const formItems = pageForms.map((f) => ({ id: f.formId, code: String(f.formId), name: String(f.name || f.formId), metaLeads: f.metaLeads, total: Number(f.total || 0), lastLeadAt: f.lastLeadAt })).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  // An ID typed by hand may belong to another Page: move to that Page, or the Page filter would hide its leads.
  const pickFormId = (id) => {
    const owner = id && (forms || []).find((f) => f.formId === id)?.pageId;
    set({ formId: id, metaCampaign: '', adSet: '', ad: '', ...(owner && pageId && owner !== pageId ? { pageId: owner } : {}) });
  };
  const filtered = formId || source || AD_LEVELS.some((l) => sel[l.key]);

  if (isLoading) return <div className="space-y-4" aria-label="Loading"><Skeleton className="h-28 w-full rounded-[10px]" /><Skeleton className="h-64 w-full rounded-[10px]" /></div>;
  if (landing) return <PageCards pages={pages} unseen={unseen} hrefFor={(q) => href({ ...q, ...keepTab })} junk={tab === 'junk'} total={sum('total')} today={sum('today')} />;

  const filterBar = (
    <FilterRow onClear={filtered ? () => set({ formId: '', source: '', metaCampaign: '', adSet: '', ad: '' }) : null}>
      <PlatformSwitch value={source} onChange={(v) => set({ source: v, metaCampaign: '', adSet: '', ad: '' })} />
      <FilterPill icon={FileText} label="Form" items={formItems} value={formId} onChange={(v) => set({ formId: v, metaCampaign: '', adSet: '', ad: '' })} />
      <FormIdFilter value={formId} onChange={pickFormId} />
      {AD_LEVELS.map((l) => (
        <FilterPill key={l.key} icon={AD_ICONS[l.key]} label={l.label} value={sel[l.key]} items={(facets?.[l.facet] || []).map((i) => ({ ...i, id: String(i.name), name: String(i.name) }))}
          onChange={(v) => set({ [l.key]: v, ...Object.fromEntries(l.clears.map((k) => [k, ''])) })} />
      ))}
    </FilterRow>
  );
  return (
    <>
      <h1 className="sr-only">Meta Leads</h1>
      <div className="gloss mb-4 overflow-hidden rounded-xl">
        {pages?.length > 0 && (
          <SourceStrip label="Facebook Pages" items={[
            { key: 'all', name: 'All Pages', href: href({ pages: 'all', ...keepTab }), active: all, total: sum('total'), today: sum('today'), avatar: <IconTile><MetaMark className="h-[18px] w-[18px]" /></IconTile> },
            ...pages.map((p) => ({ key: p.id, name: p.name, href: href({ pageId: p.id, ...keepTab }), active: p.id === pageId, total: p.total, today: p.today, unseen: unseen(p), avatar: <PageAvatar page={p} className="h-8 w-8 text-[13px]" /> })),
          ]} />
        )}
        <div className="flex items-center justify-between gap-3 border-t border-line px-2">
          <nav aria-label="Meta Leads sections" className="flex min-w-0 overflow-x-auto [scrollbar-width:none]">
            {TABS.map(([k, label, Icon]) => (
              <Link key={k} scroll={false} aria-current={tab === k ? 'page' : undefined} href={tabHref(k)} title={k === 'leads' && tab === 'leads' ? 'Show all leads (clears filters)' : undefined}
                className={cn('relative flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap px-3 text-[13px] font-medium', tab === k ? 'text-primary' : 'text-slate-500 hover:text-slate-900')}>
                <Icon className="hidden h-4 w-4 sm:block" />{label}{counts[k] != null && <span className="text-[12px] tabular-nums opacity-80">{num(counts[k])}</span>}
                {tab === k && <span aria-hidden className="absolute inset-x-2 bottom-0 h-[2px] rounded-t-full bg-primary" />}
              </Link>
            ))}
          </nav>
          {pages?.length > 0 && <Link href={pathname} title="Pages overview" className="flex min-h-[40px] shrink-0 items-center gap-1.5 px-2 text-[13px] font-medium text-slate-600 hover:text-slate-900"><LayoutGrid className="h-4 w-4" /><span className="max-sm:sr-only">Overview</span></Link>}
        </div>
      </div>
      {tab === 'forms' ? <Card className="overflow-hidden"><MetaLeadFormsList pageId={pageId || undefined} /></Card> : (
        <>
          {tab === 'junk' && <p className="mb-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />Test leads, repeat submissions within 24 hours, fake numbers and spam. Each row shows the reason. These are never counted in the main numbers.<Link href={tabHref('leads')} scroll={false} className="ml-auto shrink-0 font-semibold underline-offset-2 hover:underline">Back to leads</Link></p>}
          {/* The key resets ticked rows, so a bulk change can never touch leads that a filter has hidden. */}
          <LeadsWorkspace key={['meta', tab, pageId, formId, source, ...Object.values(sel)].join('|')} pipelineKey="mpf" channel="meta" filterBar={filterBar} />
        </>
      )}
    </>
  );
}

/** First screen of Meta Leads: one card per Page. */
function PageCards({ pages, unseen, hrefFor, total, today, junk }) {
  const card = 'gloss gloss-hover flex flex-col rounded-xl border p-4 outline-none focus-visible:ring-2 focus-visible:ring-primary/40';
  const fig = (label, v, tone) => <div><p className={cn('text-[15px] font-semibold tabular-nums', v > 0 ? tone : 'text-slate-400')}>{num(v)}</p><p className="text-[12px] text-slate-500">{label}</p></div>;
  return (
    <>
      <h1 className="sr-only">Meta Leads</h1>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[14px] text-slate-600">{junk ? 'Choose a Page to see its junk and test leads.' : <><b className="font-semibold text-slate-900">{num(total)}</b> leads from {pages.length} Page{pages.length === 1 ? '' : 's'}, <b className="font-semibold text-slate-900">{num(today)}</b> today.</>}</p>
        <Link href={hrefFor({ pages: 'all' })} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-[13px] font-semibold text-white hover:bg-primary/90 lg:h-9"><Users2 className="h-4 w-4" />View all together</Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {pages.map((p) => (
          <Link key={p.id} href={hrefFor({ pageId: p.id })} className={card}>
            <div className="flex items-center gap-3">
              <PageAvatar page={p} className="h-11 w-11 shrink-0" />
              <div className="min-w-0 flex-1"><p className="truncate text-[15px] font-semibold text-slate-900">{p.name}</p><p className="truncate text-[12px] text-slate-500">{p.active === false ? <span className="text-amber-700">Switched off, new leads paused</span> : p.lastLeadAt ? `Last lead ${timeAgo(p.lastLeadAt)}` : p.category || 'Facebook Page'}</p></div>
              {unseen(p) > 0 && <span className="shrink-0 rounded-full bg-red-600 px-2 text-[11.5px] font-semibold leading-5 text-white">{num(unseen(p))} new</span>}
            </div>
            <div className="mt-4 flex items-end justify-between gap-4 border-t border-line pt-3">
              <div><p className="text-[24px] font-semibold leading-none tabular-nums text-slate-900">{num(p.total)}</p><p className="mt-1.5 text-[12px] text-slate-500">Total leads</p></div>
              <div className="flex gap-6 text-right">{fig('Today', p.today, 'text-emerald-700')}{fig('Status: New', p.newLeads, 'text-primary')}</div>
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}

/* ── Client Leads ── */
export function ClientChannelV3() {
  const params = useSearchParams(); const set = useSetParams();
  const active = params.get('clientName') || ''; const interest = params.get('interest') || '';
  const { data, isLoading } = useQuery({ queryKey: ['leads', 'client-sources'], queryFn: () => api('/crm/client-sources'), staleTime: 30_000 });
  const clients = data || [];
  const sum = (k) => clients.reduce((n, c) => n + Number(c[k] || 0), 0);
  if (!isLoading && !clients.length && !active) {
    return <EmptyState icon={Handshake} title="No client leads yet" description="Create an API key in Super Admin → Integrations → Lead capture API and share the code with the client. Their landing-page leads will appear here." />;
  }
  // The API takes up to 100 characters and matches part of the name.
  const projects = [...new Set(clients.filter((c) => !active || c.clientName === active).flatMap((c) => c.projects))].map((n) => ({ id: n.slice(0, 100), name: n }));
  const to = (clientName) => `/crm/client-leads${toQuery({ clientName })}`;
  return (
    <>
      <h1 className="sr-only">Client Leads</h1>
      <div className="gloss mb-4 overflow-hidden rounded-xl">
        {isLoading ? <Skeleton className="m-2 h-[52px]" /> : (
          <SourceStrip label="Clients" items={[
            { key: 'all', name: 'All clients', href: to(), active: !active, total: sum('total'), today: sum('today'), avatar: <IconTile icon={Handshake} /> },
            ...clients.map((c) => ({ key: c.client, name: c.client, title: [c.client, ...c.projects].join('\n'), href: c.clientName ? to(c.clientName) : null, active: Boolean(active) && active === c.clientName, total: c.total, today: c.today, avatar: <ClientMark client={c} /> })),
          ]} />
        )}
      </div>
      <LeadsWorkspace key={`client|${active}|${interest}`} pipelineKey="all" channel="client" filterBar={(
        <FilterRow><FilterPill icon={Building2} label="Project" items={projects} value={interest} onChange={(v) => set({ interest: v.slice(0, 100) })} freeText /></FilterRow>
      )} />
    </>
  );
}
