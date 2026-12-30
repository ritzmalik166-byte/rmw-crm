'use client';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, Search, LogOut, Database, Server, MessageSquare, Mail, BellRing, ShieldCheck, KeyRound, CreditCard, Workflow, Users, UserPlus, MonitorSmartphone, AlertTriangle, Save, Megaphone, Eye } from 'lucide-react';
import { api, apiMessage } from '@/lib/api';
import { useAreaBusy } from '@/lib/useAreaBusy';
import { useDebounced } from '@/lib/hooks';
import { formatDateTime, timeAgo, toQuery, cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/controls';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState, ErrorState, PageHeader, Pagination, TableSkeleton, Skeleton, StatCard } from '@/components/ui/feedback';

import { confirmAction } from '@/components/ui/confirm';
import { ChartCard } from '@/components/dashboard/Analytics';
import { IconTile, PersonCell } from './panels';
const parsePerms = (p) => (typeof p === 'string' ? JSON.parse(p || '[]') : p || []);

/* ---------------- Roles ---------------- */
export function RolesManager() {
  const qc = useQueryClient();
  const { data: roles, isLoading } = useQuery({ queryKey: ['admin', 'roles'], queryFn: () => api('/admin/roles') });
  const { data: perms } = useQuery({ queryKey: ['sa', 'permissions'], queryFn: () => api('/super-admin/permissions') });
  const [create, setCreate] = useState(null);
  const m = useMutation({
    mutationFn: (r) => api('/super-admin/roles', { method: 'POST', body: { ...r, level: Number(r.level) } }),
    onSuccess: () => { toast.success('Role created'); qc.invalidateQueries({ queryKey: ['admin', 'roles'] }); setCreate(null); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  return (
    <>
      <PageHeader title="Roles" description="Users can only grant roles below their own level. Edit what each role can do on the Permissions page." actions={<Button onClick={() => setCreate({ code: '', name: '', description: '', level: 20, permissionCodes: ['area.crm', 'lead.view'] })}><Plus />New role</Button>} />
      <Card className="overflow-hidden">
        {isLoading ? <TableSkeleton cols={5} /> : (
          <>
          <ul className="divide-y md:hidden">
            {roles?.map((r) => (
              <li key={r.id} className="space-y-1 p-3">
                <div className="flex flex-wrap items-center gap-1.5"><span className="font-medium">{r.name}</span><span className="font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]">{r.code}</span>{!!r.is_system && <Badge variant="outline">system</Badge>}</div>
                {r.description && <div className="text-xs text-muted-foreground">{r.description}</div>}
                <div className="text-xs text-muted-foreground">Level {r.level} · {r.user_count} users · {parsePerms(r.permissions).length} permissions</div>
              </li>
            ))}
          </ul>
          <div className="hidden md:block">
          <Table>
            <TableHeader><TableRow><TableHead>Role</TableHead><TableHead>Code</TableHead><TableHead>Level</TableHead><TableHead>Users</TableHead><TableHead>Permissions</TableHead></TableRow></TableHeader>
            <TableBody>
              {roles?.map((r) => (
                <TableRow key={r.id}>
                  <TableCell><div className="flex items-center gap-3"><IconTile icon={ShieldCheck} tone={r.is_system ? 'blue' : 'violet'} /><div className="min-w-0"><div className="font-medium text-slate-900">{r.name}</div><div className="text-xs text-muted-foreground">{r.description}</div></div></div></TableCell>
                  <TableCell className="font-mono text-xs">{r.code}{!!r.is_system && <Badge variant="outline" className="ml-2">system</Badge>}</TableCell>
                  <TableCell>{r.level}</TableCell>
                  <TableCell>{r.user_count}</TableCell>
                  <TableCell className="min-w-[150px]"><span className="text-sm tabular-nums"><span className="font-semibold text-slate-900">{parsePerms(r.permissions).length}</span>{perms?.length ? <span className="text-slate-500"> of {perms.length}</span> : null}</span>{perms?.length ? <span className="mt-1 block h-1.5 max-w-[160px] rounded-full bg-[#edf1f7]"><span className="block h-full rounded-full bg-[#257de0]" style={{ width: `${Math.min(100, (parsePerms(r.permissions).length / perms.length) * 100)}%` }} /></span> : null}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </div>
          </>
        )}
      </Card>
      {create && (
        <Dialog open onOpenChange={(o) => !o && setCreate(null)}>
          <DialogContent className="max-w-xl">
            <DialogHeader><DialogTitle>New role</DialogTitle></DialogHeader>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Code" hint="e.g. TEAM_LEAD"><Input value={create.code} onChange={(e) => setCreate({ ...create, code: e.target.value.toUpperCase() })} /></Field>
              <Field label="Name"><Input value={create.name} onChange={(e) => setCreate({ ...create, name: e.target.value })} /></Field>
              <Field label="Level" hint="1–99. Admin is 50, Normal User is 10."><Input type="number" inputMode="numeric" min={1} max={99} value={create.level} onChange={(e) => setCreate({ ...create, level: e.target.value })} /></Field>
              <Field label="Description"><Input value={create.description} onChange={(e) => setCreate({ ...create, description: e.target.value })} /></Field>
            </div>
            <Field label="Permissions">
              <div className="grid max-h-64 gap-1.5 overflow-y-auto rounded-md border p-3 sm:grid-cols-2">
                {perms?.filter((p) => p.code !== 'area.super_admin').map((p) => (
                  <label key={p.code} className="flex min-h-9 items-center gap-2 text-xs [overflow-wrap:anywhere]">
                    <Checkbox checked={create.permissionCodes.includes(p.code)} onCheckedChange={(v) => setCreate({ ...create, permissionCodes: v ? [...create.permissionCodes, p.code] : create.permissionCodes.filter((c) => c !== p.code) })} />
                    <span className="font-mono">{p.code}</span>
                  </label>
                ))}
              </div>
            </Field>
            <DialogFooter><Button variant="outline" onClick={() => setCreate(null)}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate(create)}>Create role</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

/* ---------------- Permissions matrix ---------------- */
export function PermissionsMatrix() {
  const qc = useQueryClient();
  const { data: roles, isLoading } = useQuery({ queryKey: ['admin', 'roles'], queryFn: () => api('/admin/roles') });
  const { data: perms } = useQuery({ queryKey: ['sa', 'permissions'], queryFn: () => api('/super-admin/permissions') });
  const [draft, setDraft] = useState({});
  useEffect(() => { if (roles) setDraft(Object.fromEntries(roles.map((r) => [r.id, new Set(parsePerms(r.permissions))]))); }, [roles]);
  const groups = useMemo(() => {
    const g = {};
    (perms || []).forEach((p) => { (g[p.group_name] ||= []).push(p); });
    return Object.entries(g);
  }, [perms]);
  const FIXED_ROLES = ['OWNER', 'SUPER_ADMIN'];
  const editable = (roles || []).filter((r) => !FIXED_ROLES.includes(r.code));
  const dirty = editable.filter((r) => {
    const a = [...(draft[r.id] || [])].sort().join(); const b = parsePerms(r.permissions).sort().join();
    return a !== b;
  });
  const save = useMutation({
    mutationFn: async () => { for (const r of dirty) await api(`/super-admin/roles/${r.id}/permissions`, { method: 'PUT', body: { permissionCodes: [...draft[r.id]] } }); },
    onSuccess: () => { toast.success('Permissions saved. Changes apply on the next request.'); qc.invalidateQueries({ queryKey: ['admin', 'roles'] }); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  const [mRoleId, setMRoleId] = useState('');
  const mRole = (roles || []).find((r) => String(r.id) === String(mRoleId)) || editable[0] || roles?.[0];
  const toggle = (roleId, code) => setDraft((d) => {
    const s = new Set(d[roleId]);
    s.has(code) ? s.delete(code) : s.add(code);
    return { ...d, [roleId]: s };
  });

  return (
    <>
      <PageHeader title="Permissions" description="What each role can do. Owner and Super Admin always have every permission; blocking accounts is reserved for the Owner. Every change is audit-logged." actions={<Button disabled={!dirty.length} loading={save.isPending} onClick={() => save.mutate()}>Save {dirty.length ? `(${dirty.length} role${dirty.length > 1 ? 's' : ''})` : ''}</Button>} />
      <Card className="overflow-hidden">
        {isLoading ? <TableSkeleton cols={4} /> : (
          <>
          <div className="md:hidden">
            <div className="border-b p-3">
              <Field label="Role">
                <Select value={mRole ? String(mRole.id) : ''} onChange={(e) => setMRoleId(e.target.value)}>
                  {roles?.map((r) => <option key={r.id} value={r.id}>{r.name}{dirty.some((d) => d.id === r.id) ? ' (unsaved)' : ''}</option>)}
                </Select>
              </Field>
              {mRole && FIXED_ROLES.includes(mRole.code) && <p className="mt-2 text-xs text-muted-foreground">{mRole.name} always has every permission and cannot be edited.</p>}
            </div>
            {mRole && groups.map(([group, items]) => (
              <section key={group}>
                <h3 className="bg-muted/30 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group}</h3>
                <ul className="divide-y">
                  {items.map((p) => {
                    const fixed = FIXED_ROLES.includes(mRole.code);
                    return (
                      <li key={p.code}>
                        <label className="flex min-h-11 cursor-pointer items-start gap-3 px-3 py-2.5">
                          <Checkbox
                            className="mt-0.5"
                            checked={fixed ? (mRole.code === 'OWNER' || p.code !== 'user.block') : draft[mRole.id]?.has(p.code) || false}
                            disabled={fixed || p.code === 'area.super_admin' || p.code === 'user.block'}
                            onCheckedChange={() => toggle(mRole.id, p.code)}
                            aria-label={`${p.code} for ${mRole.name}`}
                          />
                          <span className="min-w-0"><span className="block font-mono text-xs [overflow-wrap:anywhere]">{p.code}</span><span className="block text-xs text-muted-foreground">{p.description}</span></span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
          <div className="hidden overflow-x-auto md:block">
          <Table>
            <TableHeader><TableRow><TableHead>Permission</TableHead>{roles?.map((r) => <TableHead key={r.id} className="text-center">{r.name}</TableHead>)}</TableRow></TableHeader>
            <TableBody>
              {groups.map(([group, items]) => [
                <TableRow key={group} className="bg-muted/30 hover:bg-muted/30"><TableCell colSpan={(roles?.length || 0) + 1} className="py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group}</TableCell></TableRow>,
                ...items.map((p) => (
                  <TableRow key={p.code}>
                    <TableCell><div className="font-mono text-xs">{p.code}</div><div className="text-xs text-muted-foreground">{p.description}</div></TableCell>
                    {roles?.map((r) => (
                      <TableCell key={r.id} className="text-center">
                        <Checkbox
                          checked={FIXED_ROLES.includes(r.code) ? (r.code === 'OWNER' || p.code !== 'user.block') : draft[r.id]?.has(p.code) || false}
                          disabled={FIXED_ROLES.includes(r.code) || p.code === 'area.super_admin' || p.code === 'user.block'}
                          onCheckedChange={() => toggle(r.id, p.code)}
                          aria-label={`${p.code} for ${r.name}`}
                        />
                      </TableCell>
                    ))}
                  </TableRow>
                )),
              ])}
            </TableBody>
          </Table>
          </div>
          </>
        )}
      </Card>
    </>
  );
}

/* ---------------- Sessions ---------------- */
export function SessionsTable() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search);
  const [page, setPage] = useState(1);
  const q = { search: debounced, page, limit: 25 };
  const { data, isLoading, isError, error, refetch, isPlaceholderData } = useQuery({ queryKey: ['sa', 'sessions', q], queryFn: () => api(`/super-admin/sessions${toQuery(q)}`), placeholderData: keepPreviousData, refetchInterval: 60_000 });
  const busy = useAreaBusy(isPlaceholderData);
  const kill = useMutation({
    mutationFn: (id) => api(`/super-admin/sessions/${id}`, { method: 'DELETE' }),
    onSuccess: () => { toast.success('Session terminated'); qc.invalidateQueries({ queryKey: ['sa', 'sessions'] }); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  const killAll = useMutation({
    mutationFn: (userId) => api(`/super-admin/users/${userId}/terminate-sessions`, { method: 'POST' }),
    onSuccess: (r) => { toast.success(`${r.revoked} session(s) terminated`); qc.invalidateQueries({ queryKey: ['sa', 'sessions'] }); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  return (
    <>
      <PageHeader title="Sessions & security" description="Active sessions across all users. Terminating a session signs that device out immediately and is audit-logged." />
      <Card className="mb-4 p-3"><div className="relative w-full sm:max-w-sm"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input type="search" className="pl-8 lg:pl-8" placeholder="Search user, email or IP" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></div></Card>
      <Card className={`overflow-hidden ${busy}`}>
        {isLoading ? <TableSkeleton cols={6} /> : isError ? <ErrorState error={error} onRetry={refetch} /> : !data.rows.length ? <EmptyState title="No active sessions" /> : (
          <>
          <ul className="divide-y md:hidden">
            {data.rows.map((s) => (
              <li key={s.id} className="space-y-2 p-3">
                <PersonCell name={s.full_name} sub={s.email} src={s.avatar} />
                <div className="text-sm">{s.device_name || '—'} <span className="text-xs text-muted-foreground">{s.browser} · {s.operating_system}</span></div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="font-mono [overflow-wrap:anywhere]">{s.ip_address || '—'}</span>
                  <span>Active {timeAgo(s.last_activity_at)}</span>
                  <Badge variant="outline">{s.auth_method.replace('_', ' + ').toLowerCase()}</Badge>
                </div>
                <div className="text-xs text-muted-foreground">Signed in {formatDateTime(s.created_at)}</div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" className="flex-1" onClick={() => confirmAction({ title: `Terminate this session for ${s.full_name}?`, description: 'That device is signed out immediately.', confirmText: 'Terminate session', tone: 'danger', icon: 'logout' }, () => kill.mutate(s.id))}><LogOut />Terminate</Button>
                  <Button size="sm" variant="outline" className="flex-1" onClick={() => confirmAction({ title: `Terminate all sessions for ${s.full_name}?`, description: 'They will be signed out on every device immediately.', confirmText: 'Terminate all', tone: 'danger', icon: 'logout' }, () => killAll.mutate(s.user_id))}>All sessions</Button>
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden md:block">
          <Table>
            <TableHeader><TableRow><TableHead>User</TableHead><TableHead>Device</TableHead><TableHead>IP</TableHead><TableHead>Signed in</TableHead><TableHead>Last activity</TableHead><TableHead>Method</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {data.rows.map((s) => (
                <TableRow key={s.id}>
                  <TableCell><PersonCell name={s.full_name} sub={s.email} src={s.avatar} /></TableCell>
                  <TableCell className="text-sm"><div>{s.device_name || '—'}</div><div className="text-xs text-muted-foreground">{s.browser} · {s.operating_system}</div></TableCell>
                  <TableCell className="font-mono text-xs">{s.ip_address || '—'}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{formatDateTime(s.created_at)}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{timeAgo(s.last_activity_at)}</TableCell>
                  <TableCell><Badge variant="outline">{s.auth_method.replace('_', ' + ').toLowerCase()}</Badge></TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    <Button size="sm" variant="outline" onClick={() => confirmAction({ title: `Terminate this session for ${s.full_name}?`, description: 'That device is signed out immediately.', confirmText: 'Terminate session', tone: 'danger', icon: 'logout' }, () => kill.mutate(s.id))}><LogOut />Terminate</Button>
                    <Button size="sm" variant="ghost" className="ml-1" onClick={() => confirmAction({ title: `Terminate all sessions for ${s.full_name}?`, description: 'They will be signed out on every device immediately.', confirmText: 'Terminate all', tone: 'danger', icon: 'logout' }, () => killAll.mutate(s.user_id))}>All</Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </div>
          </>
        )}
        <Pagination meta={data?.meta} onPage={setPage} />
      </Card>
    </>
  );
}

/* ---------------- System health ---------------- */
/** One service. `optional` services show amber, not red, while they are simply not set up. */
function ServiceTile({ icon, label, ok, optional, detail, note }) {
  const tone = ok ? 'green' : optional ? 'amber' : 'red';
  return (
    <div className="flex items-start gap-3 rounded-xl border border-slate-200/80 p-3.5">
      <IconTile icon={icon} tone={tone} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1"><p className="font-medium text-slate-900">{label}</p><Badge variant={ok ? 'success' : optional ? 'warning' : 'danger'}>{detail}</Badge></div>
        <p className="mt-0.5 text-[12.5px] leading-snug text-slate-500">{note}</p>
      </div>
    </div>
  );
}

export function SystemHealth() {
  const { data, isLoading, isError, error, refetch } = useQuery({ queryKey: ['sa', 'health'], queryFn: () => api('/super-admin/system-health'), refetchInterval: 30_000 });
  if (isLoading) return <Skeleton className="h-64" />;
  if (isError) return <Card><ErrorState error={error} onRetry={refetch} /></Card>;
  const { counts } = data;
  const setUp = (v) => (v ? 'Configured' : 'Not configured');
  return (
    <>
      <PageHeader title="System health" description={`Uptime ${Math.round(data.uptimeSeconds / 3600)}h · Node ${data.node}`} />
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-5">
          <StatCard label="Users" icon={Users} value={counts.users} /><StatCard label="Leads" icon={Workflow} value={Number(counts.leads).toLocaleString('en-IN')} />
          <StatCard label="Active sessions" icon={MonitorSmartphone} value={counts.active_sessions} /><StatCard label="Pending requests" icon={UserPlus} value={counts.pending_requests} tone={counts.pending_requests ? 'warning' : undefined} />
          <StatCard label="Failed integration events" icon={AlertTriangle} value={counts.failed_events} tone={counts.failed_events ? 'danger' : undefined} />
        </div>
        <ChartCard title="Services" note="Checked every 30 seconds" icon={Server}>
          <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            <ServiceTile icon={Database} label="MySQL (Aiven)" ok={data.db.ok} detail={data.db.ok ? `${data.db.latencyMs} ms` : 'Unreachable'} note="Main database. All leads and users are stored here." />
            <ServiceTile icon={Server} label="Redis / BullMQ" ok={data.redis.ok} optional={!data.redis.configured} detail={data.redis.configured ? (data.redis.ok ? 'Connected' : 'Disconnected') : 'Not configured'} note={data.redis.configured ? 'Runs background jobs.' : 'Jobs run in-process.'} />
            <ServiceTile icon={MessageSquare} label="SMS OTP provider" ok={data.otpProvider} optional detail={setUp(data.otpProvider)} note="Sends sign-in codes by SMS." />
            <ServiceTile icon={Mail} label="SMTP email" ok={data.smtp} optional detail={setUp(data.smtp)} note="Sends password resets and notification emails." />
            <ServiceTile icon={BellRing} label="Web push (VAPID)" ok={data.webPush} optional detail={setUp(data.webPush)} note="Sends browser notifications." />
          </div>
        </ChartCard>
      </div>
    </>
  );
}

/* ---------------- Settings ---------------- */
const SETTING_META = {
  'auth.session_idle_minutes': { label: 'Session idle timeout (minutes)', type: 'number' },
  'auth.session_absolute_days': { label: 'Session length (days, renewed while active)', type: 'number' },
  'billing.plan': { label: 'Plan (set automatically by Razorpay payments; change by hand only for offline payments)', type: 'select', options: [['FREE', 'Free: 1 device per user'], ['PRO', 'Pro: multi-device login']] },
  'auth.max_sessions_free': { label: 'Devices per user on Free', type: 'number' },
  'auth.max_sessions_pro': { label: 'Devices per user on Pro', type: 'number' },
  'billing.pro_price_monthly': { label: 'Pro price, monthly billing (INR per user per month, excl. GST)', type: 'number' },
  'billing.pro_price_annual': { label: 'Pro price, annual billing (INR per user per month, excl. GST)', type: 'number' },
  'auth.trusted_device_default_days': { label: 'Default trusted-device period (days)', type: 'number' },
  'auth.trusted_device_days_options': { label: 'Trusted-device options (days, comma separated)', type: 'list' },
  'auth.password_reset_ttl_minutes': { label: 'Password reset link lifetime (minutes)', type: 'number' },
  'followups.reminder_minutes_before': { label: 'Follow-up reminder (minutes before due)', type: 'number' },
  'leads.auto_assign': { label: 'Automatic lead assignment', type: 'select', options: [['NONE', 'Off: leads arrive unassigned'], ['ROUND_ROBIN_TEAM', 'Round robin within the website team']] },
};

const SETTING_GROUPS = [
  { title: 'Sign-in and sessions', icon: KeyRound, keys: ['auth.session_idle_minutes', 'auth.session_absolute_days', 'auth.trusted_device_default_days', 'auth.trusted_device_days_options', 'auth.password_reset_ttl_minutes'] },
  { title: 'Plan and pricing', icon: CreditCard, keys: ['billing.plan', 'auth.max_sessions_free', 'auth.max_sessions_pro', 'billing.pro_price_monthly', 'billing.pro_price_annual'] },
  { title: 'Lead handling', icon: Workflow, wide: true, keys: ['leads.auto_assign', 'followups.reminder_minutes_before'] },
];

export function SettingsForm({ canEdit }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['admin', 'settings'], queryFn: () => api('/admin/settings') });
  const [draft, setDraft] = useState(null);
  useEffect(() => { if (data) setDraft(data); }, [data]);
  const m = useMutation({
    mutationFn: () => api('/super-admin/settings', { method: 'PUT', body: { settings: Object.fromEntries(Object.keys(SETTING_META).map((k) => [k, draft[k]])) } }),
    onSuccess: () => { toast.success('Settings saved'); qc.invalidateQueries({ queryKey: ['admin', 'settings'] }); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  if (isLoading || !draft) return <Skeleton className="h-64" />;
  return (
    <>
      <PageHeader title="System settings" description={canEdit ? 'Security and lead-handling defaults. Changes are audit-logged.' : 'Only a Super Admin can change these settings.'} />
      <div className="grid items-start gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        {SETTING_GROUPS.map((group) => (
          <ChartCard key={group.title} title={group.title} icon={group.icon} className={group.wide ? 'lg:col-span-2' : undefined}>
            <div className={group.wide ? 'grid gap-4 lg:grid-cols-2' : 'space-y-4'}>
              {group.keys.map((key) => {
                const meta = SETTING_META[key];
                return (
                  <Field key={key} label={meta.label}>
                    {meta.type === 'select' ? (
                      <Select disabled={!canEdit} value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}>{meta.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
                    ) : meta.type === 'list' ? (
                      <Input disabled={!canEdit} inputMode="numeric" value={(draft[key] || []).join(', ')} onChange={(e) => setDraft({ ...draft, [key]: e.target.value.split(',').map((x) => Number(x.trim())).filter(Boolean) })} />
                    ) : (
                      <Input disabled={!canEdit} type="number" inputMode="numeric" min={1} value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: Number(e.target.value) })} />
                    )}
                  </Field>
                );
              })}
            </div>
          </ChartCard>
        ))}
      </div>
      {canEdit && <div className="panel mt-4 flex flex-wrap items-center justify-between gap-3 p-3 pl-4"><p className="text-[13px] text-slate-500">Changes apply to everyone as soon as you save.</p><Button loading={m.isPending} onClick={() => m.mutate()}><Save />Save settings</Button></div>}
    </>
  );
}

/* ---------------- Broadcast ---------------- */
export function BroadcastForm() {
  const { data: roles } = useQuery({ queryKey: ['admin', 'roles'], queryFn: () => api('/admin/roles') });
  const [f, setF] = useState({ title: '', body: '', roleCode: '' });
  const m = useMutation({
    mutationFn: () => api('/super-admin/notifications/broadcast', { method: 'POST', body: { title: f.title, body: f.body || null, roleCode: f.roleCode || null } }),
    onSuccess: (r) => { toast.success(`Sent to ${r.recipients} user(s)`); setF({ title: '', body: '', roleCode: '' }); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  return (
    <>
      <PageHeader title="Notifications" description="Send a system notification. It arrives in-app, and by push or email per each user's preferences." />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <ChartCard title="System notification" note="For maintenance windows, policy changes and similar announcements." icon={Megaphone}>
          <div className="space-y-4">
            <Field label="Audience"><Select value={f.roleCode} onChange={(e) => setF({ ...f, roleCode: e.target.value })}><option value="">All active users</option>{roles?.map((r) => <option key={r.id} value={r.code}>{r.name}s only</option>)}</Select></Field>
            <Field label="Title"><Input value={f.title} maxLength={200} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
            <Field label="Message"><Textarea rows={5} value={f.body} maxLength={1000} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
            <Button disabled={!f.title.trim()} loading={m.isPending} onClick={() => confirmAction({ title: 'Send this notification now?', description: 'It is delivered immediately to every selected recipient.', confirmText: 'Send now', icon: 'send' }, () => m.mutate())}>Send notification</Button>
          </div>
        </ChartCard>
        <ChartCard title="Preview" note={`Goes to ${f.roleCode ? `${roles?.find((r) => r.code === f.roleCode)?.name || f.roleCode}s only` : 'all active users'}`} icon={Eye}>
          <div className="flex items-start gap-3 rounded-xl border border-slate-200/80 p-3.5">
            <IconTile icon={BellRing} />
            <div className="min-w-0 flex-1">
              <p className={cn('font-medium [overflow-wrap:anywhere]', f.title ? 'text-slate-900' : 'text-slate-400')}>{f.title || 'Title appears here'}</p>
              <p className={cn('mt-0.5 whitespace-pre-wrap text-[13px] [overflow-wrap:anywhere]', f.body ? 'text-slate-600' : 'text-slate-400')}>{f.body || 'Message appears here'}</p>
            </div>
          </div>
        </ChartCard>
      </div>
    </>
  );
}
