'use client';
import { useMemo, useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { BarChart3, Globe2, Megaphone, Percent, PieChart as PieIcon, Table2, TrendingUp, UserX, Users, UsersRound, Workflow } from 'lucide-react';
import { api } from '@/lib/api';
import { cn, toQuery } from '@/lib/utils';
import { useAreaBusy } from '@/lib/useAreaBusy';
import { DateRangeFilter, RANGE_PRESETS, rangeLabel } from '@/components/ui/date-range';
import { ErrorState, PageHeader, Skeleton, EmptyState } from '@/components/ui/feedback';
import { ChartCard, RankBars, SourceDonut, Stat, Trend, selectCls } from '@/components/dashboard/Analytics';
import { WEBSITE_COLORS } from './common';
import { TeamTable } from './panels';

const nf = (n) => Number(n || 0).toLocaleString('en-IN');

function RankTable({ rows, label, empty }) {
  if (!rows.length) return <EmptyState title={empty} />;
  return (
    <div className="-mx-4 overflow-x-auto sm:-mx-5">
      <table className="w-full text-[13px]">
        <thead><tr><th className="px-4 py-2 text-left">{label}</th><th className="px-3 py-2 text-right">Leads</th><th className="px-3 py-2 text-right">Converted</th><th className="px-4 py-2 text-right">Rate</th></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r, i) => (
            <tr key={i}><td className="px-4 py-2 text-slate-800 [overflow-wrap:anywhere]">{r.name}</td><td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900">{nf(r.total)}</td><td className="px-3 py-2 text-right tabular-nums text-emerald-600">{nf(r.converted)}</td><td className="px-4 py-2 text-right tabular-nums text-slate-500">{Number(r.total) ? `${((Number(r.converted || 0) / Number(r.total)) * 100).toFixed(1)}%` : '–'}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AnalyticsView({ title = 'Analytics' }) {
  const [range, setRange] = useState(() => ({ preset: '30d', ...RANGE_PRESETS['30d'].get() }));
  const [websiteId, setWebsiteId] = useState('');
  const [table, setTable] = useState(false);
  const { data: websites } = useQuery({ queryKey: ['admin', 'websites'], queryFn: () => api('/admin/websites') });
  const q = { websiteId, from: range.from, to: `${range.to}T23:59:59` };
  const { data, isLoading, isError, error, refetch, isPlaceholderData } = useQuery({ queryKey: ['admin', 'analytics', q], queryFn: () => api(`/admin/analytics${toQuery(q)}`), placeholderData: keepPreviousData });
  const busy = useAreaBusy(isPlaceholderData);
  const label = rangeLabel(range);

  // One colour per website, in both the daily chart and the share ring.
  const sites = useMemo(() => (data?.byWebsite || []).map((w) => ({ key: w.code, label: w.name || w.code, color: WEBSITE_COLORS[w.code] || '#64748b', value: Number(w.total) })), [data]);
  const daily = useMemo(() => {
    const map = new Map();
    for (const r of data?.byDay || []) {
      const bucket = String(r.day).slice(0, 10);
      if (!map.has(bucket)) map.set(bucket, { bucket, total: 0 });
      const d = map.get(bucket);
      d[r.code] = Number(r.total); d.total += Number(r.total);
    }
    return [...map.values()];
  }, [data]);

  return (
    <>
      <PageHeader title={title} description="Lead volume, conversion and attribution across websites." />
      <div className="space-y-4">
        <div className="panel flex flex-wrap items-center gap-2 p-3">
          <DateRangeFilter value={range} onChange={setRange} />
          <select className={selectCls} value={websiteId} onChange={(e) => setWebsiteId(e.target.value)} aria-label="Website">
            <option value="">All websites</option>{websites?.map((w) => <option key={w.id} value={w.id}>{w.name || w.code}</option>)}
          </select>
        </div>
        {isLoading ? (
          <div className="grid gap-4 lg:grid-cols-3" aria-busy="true" aria-label="Loading charts"><Skeleton className="h-[88px] lg:col-span-3" /><Skeleton className="h-[340px] lg:col-span-2" /><Skeleton className="h-[340px]" /></div>
        ) : isError ? <div className="panel"><ErrorState error={error} onRetry={refetch} /></div> : (
          <>
            <div className={cn('grid grid-cols-1 gap-4 rounded-xl sm:grid-cols-2 xl:grid-cols-4', busy)}>
              <Stat label={`Leads · ${label}`} icon={Users} tone="bg-blue-50 text-blue-600" value={data.totals.total} />
              <Stat label="Converted" icon={TrendingUp} tone="bg-emerald-50 text-emerald-600" value={data.totals.converted} />
              <Stat label="Conversion rate" icon={Percent} tone="bg-violet-50 text-violet-600" value={data.totals.conversionRate} format={() => `${data.totals.conversionRate}%`} />
              <Stat label="Unassigned" icon={UserX} tone="bg-amber-50 text-amber-600" value={data.totals.unassigned} />
            </div>
            <div className="grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
              <ChartCard className="lg:col-span-2" title="Leads per day by website" note={label} icon={BarChart3} busy={busy}
                action={<button type="button" onClick={() => setTable((v) => !v)} aria-pressed={table} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[12px] font-medium text-slate-600">{table ? <BarChart3 className="h-3.5 w-3.5" /> : <Table2 className="h-3.5 w-3.5" />}{table ? 'Chart' : 'Table'}</button>}>
                {daily.length ? <Trend data={daily} channels={sites} table={table} converted={false} /> : <EmptyState title="No leads in this period" description="Try a wider date range." />}
              </ChartCard>
              <ChartCard title="Share by website" icon={PieIcon} busy={busy}>{data.totals.total ? <SourceDonut total={data.totals.total} parts={sites} /> : <EmptyState title="No leads in this period" />}</ChartCard>
            </div>
            <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
              <ChartCard title="Leads by status" icon={Workflow} busy={busy}><RankBars rows={data.byStatus.map((s) => ({ id: s.code, name: s.name, total: Number(s.total) }))} empty={{ title: 'No leads in this period' }} /></ChartCard>
              <ChartCard title="User performance" icon={UsersRound} busy={busy}><TeamTable rows={data.byUser.map((u) => ({ ...u, assigned: u.total }))} /></ChartCard>
              <ChartCard title="Source performance" icon={Globe2} busy={busy}><RankTable label="Source / medium" rows={data.bySource.map((s) => ({ ...s, name: s.medium && s.medium !== 'none' ? `${s.source} / ${s.medium}` : s.source }))} empty="No sources" /></ChartCard>
              <ChartCard title="Campaign performance" icon={Megaphone} busy={busy}><RankTable label="Campaign" rows={data.byCampaign.map((c) => ({ ...c, name: c.campaign }))} empty="No campaign-tagged leads" /></ChartCard>
              <ChartCard className="lg:col-span-2" title="Website performance" icon={Globe2} busy={busy}><RankTable label="Website" rows={data.byWebsite.map((w) => ({ ...w, name: `${w.code} · ${w.name}` }))} empty="No leads" /></ChartCard>
            </div>
          </>
        )}
      </div>
    </>
  );
}
