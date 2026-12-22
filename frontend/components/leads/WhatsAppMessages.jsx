'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Send, Clock, CheckCircle2, XCircle, Ban, FlaskConical } from 'lucide-react';
import { api, apiMessage } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { formatDateTime, titleCase, cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/input';
import { Switch } from '@/components/ui/controls';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { confirmAction } from '@/components/ui/confirm';
import { WhatsAppIcon } from '@/components/leads/LeadsWorkspace';

export const WA_STATUS = {
  QUEUED: { label: 'Scheduled', variant: 'info', icon: Clock },
  SENDING: { label: 'Sending…', variant: 'info', icon: Send },
  SENT: { label: 'Sent', variant: 'success', icon: CheckCircle2 },
  FAILED: { label: 'Failed', variant: 'danger', icon: XCircle },
  SKIPPED: { label: 'Not sent', variant: 'secondary', icon: Ban },
  CANCELLED: { label: 'Cancelled', variant: 'secondary', icon: Ban },
};

const AI_CALL_TEXT = {
  AI_CALL_NOT_REACHED: 'not reached', AI_CALL_INTERESTED: 'interested', AI_CALL_CALLBACK: 'call back', AI_CALL_NOT_INTERESTED: 'not interested',
};

function triggerText(m) {
  if (m.trigger_type === 'MANUAL') return `Sent by ${m.created_by_name || 'a user'}`;
  if (m.trigger_type === 'STATUS') return `Automatic · moved to ${titleCase(m.trigger_status)}`;
  if (m.trigger_type === 'AI_CALL') return `Automatic · after AI call (${AI_CALL_TEXT[m.trigger_status] || 'result'})`;
  return 'Automatic · new lead';
}

function MessageItem({ m, onCancel, cancelling }) {
  const st = WA_STATUS[m.status] || WA_STATUS.FAILED;
  const Icon = st.icon;
  const when = m.status === 'QUEUED' ? m.scheduled_at : m.sent_at || m.created_at;
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
            st.variant === 'success' ? 'bg-emerald-50 text-emerald-600' : st.variant === 'danger' ? 'bg-red-50 text-red-600' : st.variant === 'info' ? 'bg-sky-50 text-sky-600' : 'bg-slate-100 text-slate-600')}>
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[13.5px] font-semibold text-slate-800">{m.template_label}</span>
              <Badge variant={st.variant}>{st.label}</Badge>
              {m.provider === 'dry_run' && <Badge variant="outline"><FlaskConical className="mr-1 h-3 w-3" />Test mode</Badge>}
            </div>
            <p className="mt-1 text-[12px] text-slate-500">
              {m.status === 'QUEUED' ? 'Sends ' : ''}{formatDateTime(when)} · {triggerText(m)}
              {m.attempts > 1 && ` · attempt ${m.attempts}`}
            </p>
          </div>
        </div>
        {m.status === 'QUEUED' && onCancel && (
          <Button size="sm" variant="outline" loading={cancelling} onClick={() => onCancel(m.id)}>Cancel</Button>
        )}
      </div>
      {(m.skip_label || m.error) && <p className={cn('mt-2 text-[12.5px]', m.status === 'FAILED' ? 'text-red-700' : 'text-slate-600')}>{m.skip_label || m.error}</p>}
      {m.params?.length > 0 && m.status !== 'QUEUED' && (
        <p className="mt-2 text-[12px] text-slate-500">Values sent: {m.params.join(' · ')}</p>
      )}
    </li>
  );
}

/** WhatsApp tab on the lead page: messages sent through AiSensy, "Send WhatsApp", and the opt-out switch. */
export function WhatsAppPanel({ leadId }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [template, setTemplate] = useState('');
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['lead', leadId, 'whatsapp'],
    queryFn: () => api(`/crm/leads/${leadId}/whatsapp`),
    refetchInterval: (q) => (q.state.data?.messages?.some((m) => ['QUEUED', 'SENDING'].includes(m.status)) ? 15_000 : false),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['lead', leadId] });
  const send = useMutation({
    mutationFn: (campaignKey) => api(`/crm/leads/${leadId}/whatsapp`, { method: 'POST', body: { campaignKey } }),
    onSuccess: () => { toast.success('WhatsApp message sent'); setTemplate(''); refresh(); },
    onError: (e) => { toast.error(apiMessage(e)); refresh(); },
  });
  const optOut = useMutation({
    mutationFn: (v) => api(`/crm/leads/${leadId}/whatsapp/opt-out`, { method: 'PUT', body: { optOut: v } }),
    onSuccess: (r) => { toast.success(r.optOut ? 'WhatsApp turned off for this lead' : 'WhatsApp turned back on for this lead'); refresh(); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  const cancel = useMutation({
    mutationFn: (id) => api(`/crm/whatsapp-messages/${id}/cancel`, { method: 'POST' }),
    onSuccess: () => { toast.success('Message cancelled'); refresh(); },
    onError: (e) => toast.error(apiMessage(e)),
  });

  if (isLoading) return <Card><CardContent className="space-y-3 pt-5"><Skeleton className="h-10" /><Skeleton className="h-24" /></CardContent></Card>;
  if (isError) return <Card><ErrorState error={error} onRetry={refetch} /></Card>;

  const editable = can('lead.edit');
  const why = !data.canSend ? 'WhatsApp is not switched on yet. A Super Admin can set it up in Super Admin → WhatsApp.'
    : data.sourceBlocked ? 'WhatsApp is only for website and app leads. A Super Admin can switch it on for Meta and client leads.'
    : data.optOut ? 'The customer opted out of WhatsApp messages.'
      : !data.hasValidPhone ? 'This lead has no valid Indian mobile number.'
        : !data.templates.length ? 'No templates have been added yet.' : null;
  const chosen = data.templates.find((t) => t.key === template);

  return (
    <Card>
      <CardContent className="space-y-4 pt-5">
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-emerald-600 ring-1 ring-slate-200"><WhatsAppIcon className="h-[18px] w-[18px]" /></span>
            <div className="min-w-0">
              <p className="text-[13.5px] font-semibold text-slate-800">WhatsApp</p>
              <p className="text-[12px] text-slate-500">{why || 'Send an approved template to this customer through AiSensy.'}</p>
            </div>
          </div>
          {editable && !why && (
            <div className="flex flex-wrap items-center gap-2">
              <Select value={template} onChange={(e) => setTemplate(e.target.value)} className="min-w-0 flex-1 sm:max-w-xs" aria-label="WhatsApp template">
                <option value="">Choose a template…</option>
                {data.templates.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
              </Select>
              <Button size="sm" disabled={!template} loading={send.isPending}
                onClick={() => confirmAction({
                  title: `Send “${chosen?.label}” on WhatsApp?`,
                  description: data.dryRun ? 'Test mode is on: the message is recorded but not delivered.' : 'The customer receives this approved template now. AiSensy charges per message.',
                  confirmText: 'Send',
                }, () => send.mutate(template))}>
                <Send />Send WhatsApp
              </Button>
            </div>
          )}
        </div>

        {editable && (
          <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3.5 py-2.5 text-[13px] text-slate-700">
            <span>Customer does not want WhatsApp messages</span>
            <Switch checked={data.optOut} disabled={optOut.isPending} onCheckedChange={(v) => optOut.mutate(v)} aria-label="Customer opted out of WhatsApp" />
          </label>
        )}

        {data.messages.length === 0 ? (
          <EmptyState icon={Send} title="No WhatsApp messages yet" description="Automatic messages (welcome, stage updates) and messages sent from here appear in this list." />
        ) : (
          <ul className="space-y-3">
            {data.messages.map((m) => (
              <MessageItem key={m.id} m={m} cancelling={cancel.isPending && cancel.variables === m.id} onCancel={editable ? (id) => cancel.mutate(id) : null} />
            ))}
          </ul>
        )}
        {data.messages.length > 0 && <p className="text-[11.5px] text-slate-400">&ldquo;Sent&rdquo; means AiSensy accepted the message. Delivery and read status are shown in the AiSensy dashboard.</p>}
      </CardContent>
    </Card>
  );
}
