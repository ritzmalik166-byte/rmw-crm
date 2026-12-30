'use client';
import Link from 'next/link';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { Activity, AlarmClock, ArrowRight, CalendarClock, Megaphone, Percent, PieChart as PieIcon, Plug, Sparkles, TrendingUp, UserPlus, UserX, Users, UsersRound, Workflow } from 'lucide-react';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/utils';
import { useAreaBusy } from '@/lib/useAreaBusy';
import { Badge, WebsiteLogo, WEBSITE_LOGOS } from '@/components/ui/badge';
import { DateRangeFilter, rangeLabel, useLeadsRange } from '@/components/ui/date-range';
import { ErrorState, PageHeader, Skeleton } from '@/components/ui/feedback';
import { ChartCard, RankBars, Stat } from '@/components/dashboard/Analytics';
import { ActivityFeed, PanelLink, TeamTable } from './panels';

const DashSkeleton = () => (
  <div className="grid gap-4 lg:grid-cols-2" aria-busy="true" aria-label="Loading dashboard">
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[84px] rounded-xl" />)}</div>
    <Skeleton className="h-80 rounded-xl" /><Skeleton className="h-80 rounded-xl" />
  </div>
);

export function AdminDashboard() {
  const { data, isLoading, isError, error, refetch } = useQuery({ queryKey: ['dashboard', 'crm'], queryFn: () => api('/crm/dashboard'), refetchInterval: 60_000 });
  if (isLoading) return <DashSkeleton />;
  if (isError) return <div className="panel"><ErrorState error={error} onRetry={refetch} /></div>;
  const l = data.team?.leads || {};
  const f = data.team?.followups || {};
  const waiting = Number(l.unassigned) || 0;
  return (
    <>
      <PageHeader title="Admin dashboard" description="Team leads, assignment backlog and follow-up health." />
      <div className="space-y-4">
        {waiting > 0 && (
          <Link href="/crm/leads?assignedUserId=unassigned" className="gloss gloss-hover flex items-center gap-3.5 rounded-xl p-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-600"><UserX className="h-5 w-5" strokeWidth={1.9} /></span>
            <span className="min-w-0 flex-1"><span className="block font-semibold text-slate-900">{waiting.toLocaleString('en-IN')} {waiting === 1 ? 'lead is' : 'leads are'} waiting for an owner</span><span className="block text-[12.5px] text-slate-500">Assign them so someone follows up.</span></span>
            <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-primary">Assign<ArrowRight className="h-4 w-4" /></span>
          </Link>
        )}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Stat label="Team leads" icon={Users} tone="bg-blue-50 text-blue-600" value={l.total} />
          <Stat label="Still new" icon={Sparkles} tone="bg-violet-50 text-violet-600" value={l.new_leads} />
          <Stat label="Unassigned" icon={UserX} tone="bg-amber-50 text-amber-600" value={l.unassigned} />
          <Stat label="Follow-ups today" icon={CalendarClock} tone="bg-indigo-50 text-indigo-600" value={f.due_today} />
          <Stat label="Overdue follow-ups" icon={AlarmClock} tone="bg-red-50 text-red-600" value={f.overdue} />
          <Stat label="Converted (30 days)" icon={TrendingUp} tone="bg-emerald-50 text-emerald-600" value={l.converted_30d} />
        </div>
        <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
          <ChartCard title="Team performance" icon={UsersRound}><TeamTable rows={data.team?.teamPerformance} /></ChartCard>
          <ChartCard title="Recent activity" icon={Activity}><ActivityFeed rows={data.activity} /></ChartCard>
        </div>
      </div>
    </>
  );
}

function IntegrationHealth({ rows }) {
  if (!rows) return <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>;
  return (
    <ul className="divide-y divide-slate-100">
      {rows.map((i) => {
        const bad = Number(i.failed_events) > 0 || (i.last_failure_at && (!i.last_success_at || new Date(i.last_failure_at) > new Date(i.last_success_at)));
        return (
          <li key={i.website_id} className="flex items-center gap-3 py-2.5">
            <WebsiteLogo code={i.code} className="h-7 w-7" />
            <div className="min-w-0 flex-1 leading-snug"><p className="truncate font-medium text-slate-800">{i.name || i.code}</p><p className="text-[12px] text-slate-500">{i.last_received_at ? `Last lead ${timeAgo(i.last_received_at)}` : 'No leads received yet'}</p></div>
            <Badge variant={!i.api_key_prefix ? 'warning' : bad ? 'danger' : 'success'}>{!i.api_key_prefix ? 'No key' : bad ? 'Errors' : 'Healthy'}</Badge>
          </li>
        );
      })}
    </ul>
  );
}

export function SuperAdminDashboard() {
  const [range, setRange] = useLeadsRange();
  const analytics = useQuery({ queryKey: ['admin', 'analytics', 'sa-dash', range.preset, range.from, range.to], queryFn: () => api(`/admin/analytics?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`), refetchInterval: 120_000, placeholderData: keepPreviousData });
  const integrations = useQuery({ queryKey: ['admin', 'integrations'], queryFn: () => api('/admin/integrations'), refetchInterval: 60_000 });
  const pending = useQuery({ queryKey: ['admin', 'requests', 'pending-count'], queryFn: () => api('/admin/user-requests?status=PENDING_APPROVAL&limit=1') });
  const dash = useQuery({ queryKey: ['dashboard', 'crm'], queryFn: () => api('/crm/dashboard') });
  const busy = useAreaBusy(analytics.isPlaceholderData);

  if (analytics.isLoading) return <DashSkeleton />;
  if (analytics.isError) return <div className="panel"><ErrorState error={analytics.error} onRetry={analytics.refetch} /></div>;
  const a = analytics.data;
  const label = rangeLabel(range);
  const site = (code) => Number(a.byWebsite.find((w) => w.code === code)?.total || 0);
  const rows = (list, name) => list.map((r, i) => ({ id: r.code || `${i}-${name(r)}`, name: name(r), total: Number(r.total), ...(r.converted === undefined ? {} : { converted: Number(r.converted || 0) }) }));

  return (
    <>
      <PageHeader title="Super Admin dashboard" description={`${label} · leads across every website.`} />
      <div className="space-y-4">
        <div className="panel flex flex-wrap items-center gap-2 p-3"><DateRangeFilter value={range} onChange={setRange} /></div>
        <div className={`grid grid-cols-1 gap-4 rounded-xl sm:grid-cols-2 xl:grid-cols-4 ${busy}`}>
          <Stat label={`Leads · ${label}`} icon={Users} tone="bg-blue-50 text-blue-600" value={a.totals.total} />
          <Stat label="Conversion rate" icon={Percent} tone="bg-emerald-50 text-emerald-600" value={a.totals.conversionRate} format={() => `${a.totals.conversionRate}%`} hint={`${Number(a.totals.converted).toLocaleString('en-IN')} converted`} />
          <Stat label="Unassigned" icon={UserX} tone="bg-amber-50 text-amber-600" value={a.totals.unassigned} href="/crm/leads?view=unassigned" />
          <Stat label="Account requests waiting" icon={UserPlus} tone="bg-violet-50 text-violet-600" value={pending.data?.meta?.total ?? 0} href="/super-admin/user-requests" />
          {['MPF', 'RMW', 'CT', 'CTMPL'].map((c) => <Stat key={c} label={`${c} leads`} logo={WEBSITE_LOGOS[c]} value={site(c)} href={`/crm/pipeline/${c.toLowerCase()}`} />)}
        </div>
        <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
          <ChartCard title="Leads by status" note={label} icon={Workflow} busy={busy}><RankBars rows={rows(a.byStatus, (s) => s.name)} empty={{ title: 'No leads in this period' }} /></ChartCard>
          <ChartCard title="Leads by source" note="Top 8" icon={PieIcon} busy={busy}><RankBars rows={rows(a.bySource.slice(0, 8), (s) => (s.medium && s.medium !== 'none' ? `${s.source} / ${s.medium}` : s.source))} empty={{ title: 'No leads in this period' }} /></ChartCard>
          <ChartCard title="Top campaigns" note={label} icon={Megaphone} busy={busy} action={<PanelLink href="/super-admin/analytics">Analytics</PanelLink>}><RankBars rows={rows(a.byCampaign.slice(0, 8), (c) => c.campaign)} empty={{ title: 'No campaign-tagged leads', text: 'Leads with a UTM campaign appear here.' }} /></ChartCard>
          <ChartCard title="Integration health" icon={Plug} action={<PanelLink href="/super-admin/integrations">Manage</PanelLink>}><IntegrationHealth rows={integrations.data} /></ChartCard>
          <ChartCard title="User performance" note={label} icon={UsersRound} busy={busy}><TeamTable rows={a.byUser.map((u) => ({ ...u, assigned: u.total }))} /></ChartCard>
          <ChartCard title="Recent activity" icon={Activity}><ActivityFeed rows={dash.data?.activity} /></ChartCard>
        </div>
      </div>
    </>
  );
}
