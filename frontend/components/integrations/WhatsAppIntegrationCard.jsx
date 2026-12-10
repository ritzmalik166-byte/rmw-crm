'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Settings2, FlaskConical } from 'lucide-react';
import { api, apiMessage } from '@/lib/api';
import { formatDateTime, timeAgo } from '@/lib/utils';
import { useAuth } from '@/providers/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/feedback';
import { WhatsAppIcon } from '@/components/leads/LeadsWorkspace';
import { IntegrationStatus } from './IntegrationStatus';

function Row({ label, children }) {
  return <div className="flex justify-between gap-3 text-[13px]"><span className="text-slate-500">{label}</span><span className="min-w-0 truncate text-right text-slate-800">{children}</span></div>;
}

/** WhatsApp (AiSensy) card on the Integrations page: status summary and a link to Super Admin → WhatsApp. */
export function WhatsAppIntegrationCard() {
  const { me, can } = useAuth();
  const status = useQuery({ queryKey: ['whatsapp', 'status'], queryFn: () => api('/manage/integrations/whatsapp/status'), refetchInterval: 60_000 });
  if (status.isLoading) return <Card className="p-4"><Skeleton className="h-40" /></Card>;
  if (status.isError) return <Card className="p-4 text-sm text-red-700">Could not load WhatsApp status: {apiMessage(status.error)}</Card>;

  const s = status.data;
  const canOpen = me?.areas?.superAdmin && (can('whatsapp.manage') || can('settings.view'));
  return (
    <Card className="flex flex-col self-start p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#25D366] text-white"><WhatsAppIcon className="h-5 w-5" /></span>
          <div className="min-w-0">
            <p className="text-[14px] font-semibold text-slate-900">WhatsApp</p>
            <p className="truncate text-[12px] text-slate-500">Template messages through AiSensy</p>
          </div>
        </div>
        <IntegrationStatus state={s.state} />
      </div>

      <div className="mt-2.5 space-y-1">
        {s.state === 'NOT_CONFIGURED' && (
          <p className="rounded-md bg-slate-50 p-2.5 text-xs text-slate-600 [overflow-wrap:anywhere]">Server setup needed: set {s.missingConfig.join(', ')} in the API environment, then restart the API and the worker.</p>
        )}
        {s.state === 'SETUP_REQUIRED' && (
          <p className="text-[13px] text-slate-600">
            {s.templates ? 'AiSensy is linked, but WhatsApp is switched OFF. Nothing is sent until it is turned on.' : 'AiSensy is linked. Add your AiSensy campaigns as templates, then turn WhatsApp on.'}
          </p>
        )}
        {s.configured && (
          <>
            <Row label="Templates">{s.templates}{s.automations ? ` · ${s.automations} automatic` : ''}</Row>
            <Row label="Sent (30 days)">{s.sent30d}{s.lastSentAt ? <span title={formatDateTime(s.lastSentAt)}> · last {timeAgo(s.lastSentAt)}</span> : ''}</Row>
            {s.dryRun && <div className="pt-1"><Badge variant="outline"><FlaskConical className="mr-1 h-3 w-3" />Test mode: nothing is delivered</Badge></div>}
          </>
        )}
      </div>

      <div className="mt-3 border-t pt-2.5">
        {canOpen
          ? <Button asChild variant={s.state === 'CONNECTED' ? 'outline' : 'default'} size="sm"><Link href="/super-admin/whatsapp"><Settings2 />{s.state === 'CONNECTED' ? 'Manage' : 'Set up WhatsApp'}</Link></Button>
          : <p className="text-[12px] text-slate-500">Set up in Super Admin → WhatsApp (needs the “Configure WhatsApp” permission).</p>}
      </div>
    </Card>
  );
}
