'use client';
import { setPasskeyHint } from '@/lib/passkey';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Fingerprint, Plus, Trash2, Monitor, MonitorSmartphone, Smartphone, LogOut, ShieldCheck } from 'lucide-react';
import { api, apiMessage } from '@/lib/api';
import { formatDateTime, timeAgo } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ErrorState, PageHeader, Skeleton } from '@/components/ui/feedback';
import { IconTile } from '@/components/admin/panels';
import { confirmAction } from '@/components/ui/confirm';
const METHOD = { PASSWORD: 'Password (trusted device)', PASSWORD_OTP: 'Password + OTP', OTP: 'Mobile OTP', GOOGLE: 'Google', MICROSOFT: 'Microsoft', LINKEDIN: 'LinkedIn', APPLE: 'Apple', GITHUB: 'GitHub', FACEBOOK: 'Facebook', YAHOO: 'Yahoo', TWITTER: 'X', PASSKEY: 'Face ID / fingerprint', QR: 'Smart sign-in (phone)' };

/** Devices that can sign in with Face ID, fingerprint, Touch ID or Windows Hello. */
function Passkeys() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['passkeys'], queryFn: () => api('/auth/passkeys') });
  const remove = useMutation({
    mutationFn: (id) => api(`/auth/passkeys/${id}`, { method: 'DELETE' }),
    onSuccess: (_, id) => { if (data?.keys.find((k) => k.id === id)?.thisDevice) setPasskeyHint('no'); toast.success('Removed'); qc.invalidateQueries({ queryKey: ['passkeys'] }); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  if (!data?.available) return null;
  return (
    <Card className="mb-4">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div><CardTitle><Fingerprint className="h-4 w-4" />Face ID and fingerprint</CardTitle><CardDescription className="mt-1">Sign in without a password or mobile code. Your face and fingerprint never leave your device.</CardDescription></div>
        {!data.keys.some((k) => k.thisDevice) && <Button size="sm" variant="outline" asChild><Link href="/setup-passkey?next=/crm/settings/security"><Plus />Set up this device</Link></Button>}
      </CardHeader>
      <CardContent>
        {!data.keys.length ? <p className="text-sm text-muted-foreground">No device is set up yet.</p> : (
          <ul className="grid gap-3 xl:grid-cols-2">
            {data.keys.map((k) => (
              <li key={k.id} className="flex items-center gap-3 rounded-lg border p-4">
                <IconTile icon={Fingerprint} tone={k.thisDevice ? 'green' : 'blue'} className="h-11 w-11 rounded-xl" />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium">{k.label}{k.thisDevice && <Badge variant="success">This device</Badge>}</p>
                  <p className="text-xs text-muted-foreground">Added {formatDateTime(k.createdAt)} · {k.lastUsedAt ? `Last used ${timeAgo(k.lastUsedAt)}` : 'Not used yet'}</p>
                </div>
                <Button variant="outline" size="sm" className="shrink-0" loading={remove.isPending && remove.variables === k.id}
                  onClick={() => confirmAction({ title: 'Remove this device?', description: `${k.label} will no longer be able to sign in with face or fingerprint.`, confirmText: 'Remove', tone: 'danger' }, () => remove.mutate(k.id))}><Trash2 />Remove</Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export default function SecurityPage() {
  const qc = useQueryClient();
  const { data, isLoading, isError, error, refetch } = useQuery({ queryKey: ['sessions'], queryFn: () => api('/auth/sessions') });
  const revoke = useMutation({
    mutationFn: (id) => api(`/auth/sessions/${id}`, { method: 'DELETE' }),
    onSuccess: () => { toast.success('Device signed out'); qc.invalidateQueries({ queryKey: ['sessions'] }); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  const logoutAll = useMutation({
    mutationFn: () => api('/auth/sessions/logout-all', { method: 'POST' }),
    onSuccess: (r) => { toast.success(`Signed out of ${r.revoked} other device(s)`); qc.invalidateQueries({ queryKey: ['sessions'] }); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  const others = data?.filter((s) => !s.current) || [];

  return (
    <>
      <PageHeader title="Security & devices" description="Devices signed in to your account. Signing in from a new device always requires an OTP sent to your mobile." />
      <Passkeys />
      <Card>
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div><CardTitle><MonitorSmartphone className="h-4 w-4" />Active sessions{data ? ` (${data.length})` : ''}</CardTitle><CardDescription className="mt-1">Signing out a device also removes its trusted status.</CardDescription></div>
          {others.length > 0 && <Button variant="outline" size="sm" onClick={() => confirmAction({ title: 'Log out all other devices?', description: 'Every other browser and phone signed in to your account will be signed out. This device stays signed in.', confirmText: 'Log out others', tone: 'warning', icon: 'logout' }, () => logoutAll.mutate())} loading={logoutAll.isPending}><LogOut />Log out all other devices</Button>}
        </CardHeader>
        <CardContent>
          {isLoading ? <div className="grid gap-3 xl:grid-cols-2"><Skeleton className="h-28" /><Skeleton className="h-28" /></div> : isError ? <ErrorState error={error} onRetry={refetch} /> : (
            <ul className="grid gap-3 xl:grid-cols-2">
              {data.map((s) => {
                const Icon = /mobile|tablet|android|iphone|ipad/i.test(`${s.device_name} ${s.operating_system}`) ? Smartphone : Monitor;
                const trusted = s.is_trusted && s.trusted_until && new Date(s.trusted_until) > new Date();
                return (
                  <li key={s.id} className={`flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between ${s.current ? 'border-emerald-200 bg-emerald-50/40' : ''}`}>
                    <div className="flex min-w-0 gap-3">
                      <IconTile icon={Icon} tone={s.current ? 'green' : 'blue'} className="h-11 w-11 rounded-xl" />
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium">{s.device_name || 'Unknown device'}</p>
                          {s.current && <Badge variant="success">This device</Badge>}
                          {trusted && <Badge variant="info"><ShieldCheck className="mr-1 h-3 w-3" />Trusted until {formatDateTime(s.trusted_until).split(',')[0]}</Badge>}
                        </div>
                        <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{s.browser} · {s.operating_system} · IP {s.ip_address || '—'}</p>
                        <p className="text-xs text-muted-foreground">Last active {s.current ? 'now' : timeAgo(s.last_activity_at)} · Signed in {formatDateTime(s.created_at)} via {METHOD[s.auth_method] || s.auth_method}</p>
                      </div>
                    </div>
                    {!s.current && <Button variant="outline" size="sm" className="shrink-0" onClick={() => revoke.mutate(s.id)} loading={revoke.isPending && revoke.variables === s.id}>Log out device</Button>}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
