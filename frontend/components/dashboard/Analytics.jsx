'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3, Building2, Clock3, Filter, PieChart as PieIcon, RotateCcw, Sparkles, Table2, TrendingUp, UserX, Users, UsersRound, Workflow } from 'lucide-react';
import { api } from '@/lib/api';
import { cn, toQuery } from '@/lib/utils';
import { useAreaBusy } from '@/lib/useAreaBusy';
import { useAuth } from '@/providers/AuthProvider';
import { DateRangeFilter, previousRange, rangeLabel } from '@/components/ui/date-range';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { AnimatedNumber, Delta } from '@/components/dashboard/widgets';

/* Colour follows the channel everywhere (same hues as the lead source chips). Validated for colour-blind separation. */
const CHANNELS = [
  { key: 'meta', label: 'Meta', color: '#257de0', perm: 'lead.channel.meta' },
  { key: 'website', label: 'Website / App', color: '#00b894' },
  { key: 'client', label: 'Client', color: '#6a4ce2', perm: 'lead.channel.client' },
];
const HEAT = ['var(--heat-0)', 'var(--heat-1)', 'var(--heat-2)', '#73a9ec', '#257de0', '#17569f'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const SLOTS = ['12am', '3am', '6am', '9am', '12pm', '3pm', '6pm', '9pm'];
const AXIS = { fontSize: 11, fill: 'var(--axis)' };
const nf = (n) => Number(n || 0).toLocaleString('en-IN');
const share = (n, t) => (t ? `${((n / t) * 100).toFixed(n && n / t < 0.1 ? 1 : 0)}%` : '0%');
const bucketLabel = (b, long) => {
  if (b.length === 13) { const h = Number(b.slice(11)); return `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`; }
  return new Date(`${b}T00:00:00`).toLocaleDateString('en-IN', long ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' });
};

export function ChartCard({ title, note, icon: Icon, action, busy, className, children }) {
  return (
    <section className={cn('panel flex min-w-0 flex-col overflow-hidden', className)}>
      <div className="panel-head">
        <div className="min-w-0">
          <h3 className="panel-title">{Icon && <Icon className="h-[18px] w-[18px]" strokeWidth={1.9} />}{title}</h3>
          {note && <p className="mt-0.5 text-[12px] text-slate-500">{note}</p>}
        </div>
        {action}
      </div>
      <div className={cn('min-h-[120px] flex-1 px-4 pb-4 pt-1 sm:px-5', busy)}>{children}</div>
    </section>
  );
}

const TipRow = ({ color, label, value }) => (
  <p className="flex items-center gap-2 text-slate-500">
    {color && <span className="h-[3px] w-3 rounded-full" style={{ background: color }} />}<span className="font-semibold tabular-nums text-slate-900">{value}</span>{label}
  </p>
);
const TipBox = ({ title, children }) => <div className="space-y-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[12px] shadow-lg"><p className="font-semibold text-slate-900">{title}</p>{children}</div>;

function TrendTip({ active, payload, channels }) {
  const d = active && payload?.[0]?.payload;
  if (!d) return null;
  return (
    <TipBox title={bucketLabel(d.bucket, true)}>
      {channels.map((c) => <TipRow key={c.key} color={c.color} value={nf(d[c.key])} label={c.label} />)}
      <div className="border-t border-slate-100 pt-1"><TipRow value={nf(d.total)} label="Total" /></div>
    </TipBox>
  );
}

const Legend = ({ items }) => (
  <ul className="flex flex-wrap gap-x-4 gap-y-1 pb-2 text-[12px] text-slate-600">
    {items.map((c) => <li key={c.key} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: c.color }} />{c.label}</li>)}
  </ul>
);

export function Trend({ data, channels, table, converted = true }) {
  if (table) {
    return (
      <div className="max-h-[270px] overflow-auto">
        <table className="w-full text-[12.5px]">
          <thead className="sticky top-0"><tr><th className="px-3 py-2 text-left">Period</th>{channels.map((c) => <th key={c.key} className="px-3 py-2 text-right">{c.label}</th>)}<th className="px-3 py-2 text-right">Total</th>{converted && <th className="px-3 py-2 text-right">Converted</th>}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {data.map((d) => <tr key={d.bucket}><td className="px-3 py-1.5">{bucketLabel(d.bucket, true)}</td>{channels.map((c) => <td key={c.key} className="px-3 py-1.5 text-right tabular-nums">{nf(d[c.key])}</td>)}<td className="px-3 py-1.5 text-right font-semibold tabular-nums">{nf(d.total)}</td>{converted && <td className="px-3 py-1.5 text-right tabular-nums">{nf(d.converted)}</td>}</tr>)}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <>
      {channels.length > 1 && <Legend items={channels} />}
      <div className="h-[244px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 6, right: 4, left: -14, bottom: 0 }} barCategoryGap="22%" accessibilityLayer>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="bucket" tickFormatter={(b) => bucketLabel(b)} tick={AXIS} axisLine={false} tickLine={false} minTickGap={18} />
            <YAxis allowDecimals={false} tickFormatter={nf} tick={AXIS} axisLine={false} tickLine={false} />
            <Tooltip content={<TrendTip channels={channels} />} cursor={{ fill: 'rgb(37 125 224 / .06)' }} />
            {channels.map((c, i) => <Bar key={c.key} dataKey={c.key} stackId="a" fill={c.color} stroke="var(--surface)" strokeWidth={1} maxBarSize={24} radius={i === channels.length - 1 ? [4, 4, 0, 0] : 0} animationDuration={500} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

export function SourceDonut({ parts, total }) {
  const shown = parts.filter((p) => p.value > 0);
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4">
      <div className="relative h-[168px] w-[168px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={shown} dataKey="value" nameKey="label" innerRadius={58} outerRadius={80} paddingAngle={shown.length > 1 ? 2 : 0} minAngle={4} cornerRadius={4} stroke="none" startAngle={90} endAngle={-270} animationDuration={600}>
              {shown.map((p) => <Cell key={p.key} fill={p.color} />)}
            </Pie>
            <Tooltip content={({ active, payload }) => (active && payload?.[0] ? <TipBox title={payload[0].payload.label}><TipRow color={payload[0].payload.color} value={nf(payload[0].value)} label={`leads · ${share(payload[0].value, total)}`} /></TipBox> : null)} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"><AnimatedNumber value={total} className="text-[24px] font-semibold leading-none text-slate-900" /><span className="mt-1 text-[11.5px] text-slate-500">leads</span></div>
      </div>
      <ul className="w-full space-y-1.5 text-[12.5px]">
        {parts.map((p) => <li key={p.key} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: p.color }} /><span className="flex-1 text-slate-600">{p.label}</span><span className="font-semibold tabular-nums text-slate-900">{nf(p.value)}</span><span className="w-11 text-right tabular-nums text-slate-400">{share(p.value, total)}</span></li>)}
      </ul>
    </div>
  );
}

/** Ranked bars: name, bar, count. One hue, because length already carries the value. */
export function RankBars({ rows, href, empty }) {
  if (!rows.length) return <EmptyState title={empty.title} description={empty.text} />;
  const max = Math.max(1, ...rows.map((r) => r.total));
  const sum = rows.reduce((a, r) => a + r.total, 0);
  return (
    <ul className="space-y-3 pt-1">
      {rows.map((r) => {
        const body = (
          <>
            <span className="flex items-baseline justify-between gap-3 text-[12.5px]"><span className="truncate text-slate-700 group-hover:text-primary">{r.name}</span><span className="font-semibold tabular-nums text-slate-900">{nf(r.total)}</span></span>
            <span className="mt-1.5 block h-2 rounded-full bg-tint"><span className="block h-full rounded-full bg-[#257de0] transition-[width] duration-700" style={{ width: `${Math.max(r.total ? 1.5 : 0, (r.total / max) * 100)}%` }} /></span>
          </>
        );
        const tip = `${r.name}: ${nf(r.total)} leads (${share(r.total, sum)})${r.converted === undefined ? '' : `, ${nf(r.converted)} converted`}`;
        const to = href?.(r);
        return <li key={r.id} title={tip}>{to ? <Link href={to} className="group block">{body}</Link> : <span className="group block">{body}</span>}</li>;
      })}
    </ul>
  );
}

function ArrivalHeatmap({ cells }) {
  const at = new Map(cells.map((c) => [`${c.dow}-${c.slot}`, c.total]));
  const max = Math.max(1, ...cells.map((c) => c.total));
  const tone = (n) => (n ? HEAT[Math.max(1, Math.ceil((n / max) * 5))] : HEAT[0]);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[330px] table-fixed border-separate border-spacing-[3px] text-[11px] text-slate-500 [&_td]:!p-0 [&_th]:!h-auto [&_th]:!bg-transparent [&_th]:!px-0 [&_tr]:!bg-transparent [&_thead]:!bg-transparent">
        <thead><tr><th className="w-9"><span className="sr-only">Day</span></th>{SLOTS.map((s) => <th key={s} className="pb-1 text-center font-normal">{s}</th>)}</tr></thead>
        <tbody className="[&_tr:hover]:!bg-transparent">
          {DAYS.map((d, i) => (
            <tr key={d}><th className="pr-1 text-left font-normal">{d}</th>
              {SLOTS.map((s, j) => { const n = at.get(`${i}-${j}`) || 0; return <td key={s} title={`${d}, from ${s}: ${nf(n)} leads`}><span className="block h-6 rounded-[4px] transition-[background-color,box-shadow] duration-500 hover:shadow-[inset_0_0_0_2px_#1b2547]" style={{ background: tone(n) }}><span className="sr-only">{n}</span></span></td>; })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 flex items-center justify-end gap-1 text-[11px] text-slate-500">Fewer{HEAT.map((c) => <span key={c} className="h-2.5 w-4 rounded-[2px]" style={{ background: c }} />)}More</p>
    </div>
  );
}

export function Stat({ label, icon: Icon, logo, tone, value, format, delta, hint, href }) {
  const body = (
    <>
      <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', tone)}>{logo ? <img src={logo} alt="" className="h-7 w-7 object-contain" /> : <Icon className="h-5 w-5" strokeWidth={1.9} />}</span>
      <span className="min-w-0 flex-1"><span className="block truncate text-[12.5px] text-slate-500">{label}</span><span className="mt-0.5 flex items-end justify-between gap-2"><AnimatedNumber value={value} format={format} className="text-[26px] font-semibold leading-tight text-slate-900" /><span className="pb-0.5 text-right [&>span]:items-end">{delta}</span></span>{hint && <span className="block truncate text-[12px] text-slate-500">{hint}</span>}</span>
    </>
  );
  const cls = 'gloss flex min-w-0 items-center gap-3.5 rounded-xl p-4';
  return href ? <Link href={href} className={cn(cls, 'gloss-hover')}>{body}</Link> : <div className={cls}>{body}</div>;
}

export const selectCls = 'h-9 min-w-0 max-w-[150px] rounded-lg border border-slate-200 bg-white px-2.5 pr-7 text-[13px] text-slate-700 outline-none hover:border-slate-300';

/** Dashboard analytics: one filter bar, headline numbers and charts. The area that is reloading shows its own loader. */
export function DashboardAnalytics({ range, setRange }) {
  const { me, can } = useAuth();
  const [f, setF] = useState({ websiteId: '', channel: '', ownerId: '' });
  const [table, setTable] = useState(false);
  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));
  const allTeam = can('lead.view_all');
  const { data: lookups } = useQuery({ queryKey: ['lookups'], queryFn: () => api('/crm/lookups'), staleTime: 300_000, enabled: allTeam });
  const q = { from: range.from, to: range.to, ...f };
  const { data, isLoading, isError, error, refetch, isPlaceholderData } = useQuery({
    queryKey: ['dashboard', 'charts', q], queryFn: () => api(`/crm/dashboard/charts${toQuery(q)}`), placeholderData: keepPreviousData, refetchInterval: 60_000,
  });
  const busy = useAreaBusy(isPlaceholderData);
  const label = rangeLabel(range);
  const prev = previousRange(range);
  const channels = CHANNELS.filter((c) => !c.perm || can(c.perm));
  const plotted = channels.filter((c) => !f.channel || c.key === f.channel);
  const active = Object.values(f).filter(Boolean).length;
  const t = data?.totals;
  const listHref = (extra) => `/crm/leads${toQuery({ from: range.from, to: range.to, websiteId: f.websiteId, ...(f.channel ? { channel: f.channel } : {}), ...extra })}`;
  const delta = (k, up = true) => data && <Delta current={t[k]} previous={data.previous[k]} compareLabel={prev.label} goodWhenUp={up} />;

  return (
    <section aria-label="Analytics" className="space-y-4">
      <div className="panel flex flex-wrap items-center gap-2 p-3" data-filter-bar>
        <DateRangeFilter value={range} onChange={setRange} />
        <Filter className="ml-1 hidden h-4 w-4 text-slate-400 2xl:block" aria-hidden />
        <select className={selectCls} value={f.websiteId} onChange={set('websiteId')} aria-label="Business">
          <option value="">All businesses</option>{(me?.websites || []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
        <select className={selectCls} value={f.channel} onChange={set('channel')} aria-label="Lead source">
          <option value="">All sources</option>{channels.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
        {allTeam && (
          <select className={selectCls} value={f.ownerId} onChange={set('ownerId')} aria-label="Lead owner">
            <option value="">All owners</option><option value="unassigned">Unassigned</option>{(lookups?.users || []).map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
          </select>
        )}
        {active > 0 && <button type="button" onClick={() => setF({ websiteId: '', channel: '', ownerId: '' })} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium text-primary hover:bg-slate-50"><RotateCcw className="h-3.5 w-3.5" />Clear {active}</button>}
      </div>

      {isLoading ? (
        <div className="grid gap-4 lg:grid-cols-3" aria-busy="true" aria-label="Loading charts"><Skeleton className="h-[88px] lg:col-span-3" /><Skeleton className="h-[340px] lg:col-span-2" /><Skeleton className="h-[340px]" /></div>
      ) : isError ? <div className="panel"><ErrorState error={error} onRetry={refetch} /></div> : (
        <>
          <div className={cn('grid grid-cols-1 gap-4 rounded-xl sm:grid-cols-2 xl:grid-cols-4', busy)}>
            <Stat label={`Leads · ${label}`} icon={Users} tone="bg-blue-50 text-blue-600" value={t.total} delta={delta('total')} href={listHref()} />
            <Stat label="Still new" icon={Sparkles} tone="bg-violet-50 text-violet-600" value={t.new_leads} delta={delta('new_leads', false)} />
            <Stat label="Unassigned" icon={UserX} tone="bg-amber-50 text-amber-600" value={t.unassigned} delta={delta('unassigned', false)} href={listHref({ view: 'unassigned' })} />
            <Stat label="Converted" icon={TrendingUp} tone="bg-emerald-50 text-emerald-600" value={t.converted} delta={delta('converted')} />
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <ChartCard className="lg:col-span-2" title="Leads received" note={`${data.range.hourly ? 'By hour' : 'By day'} · ${label}`} icon={BarChart3} busy={busy}
              action={<button type="button" onClick={() => setTable((v) => !v)} aria-pressed={table} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[12px] font-medium text-slate-600">{table ? <BarChart3 className="h-3.5 w-3.5" /> : <Table2 className="h-3.5 w-3.5" />}{table ? 'Chart' : 'Table'}</button>}>
              {t.total ? <Trend data={data.series} channels={plotted} table={table} /> : <EmptyState title="No leads match these filters" description="Try a wider date range or clear a filter." />}
            </ChartCard>
            <ChartCard title="Where leads come from" icon={PieIcon} busy={busy}>
              {t.total ? <SourceDonut total={t.total} parts={plotted.map((c) => ({ ...c, value: data.series.reduce((a, d) => a + d[c.key], 0) }))} /> : <EmptyState title="No leads in this period" />}
            </ChartCard>
          </div>
          <div className="grid gap-4 md:grid-cols-2 [&>*]:min-w-0">
            <ChartCard title="Leads by status" icon={Workflow} busy={busy}><RankBars rows={data.byStatus} href={(r) => listHref({ statusId: r.id })} empty={{ title: 'No leads in this period' }} /></ChartCard>
            <ChartCard title="Leads by business" icon={Building2} busy={busy}><RankBars rows={data.byWebsite} href={(r) => listHref({ websiteId: r.id })} empty={{ title: 'No leads in this period' }} /></ChartCard>
            <ChartCard title="When leads arrive" note="Indian time, in 3-hour blocks" icon={Clock3} busy={busy}><ArrivalHeatmap cells={data.heat} /></ChartCard>
            {allTeam && <ChartCard title="Leads by owner" note="Top 8 people" icon={UsersRound} busy={busy}><RankBars rows={data.byOwner} href={(r) => listHref({ assignedUserId: r.id })} empty={{ title: 'No leads assigned yet', text: 'Assign leads to see who is handling how many.' }} /></ChartCard>}
          </div>
        </>
      )}
    </section>
  );
}
