'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Power, Send, CheckCircle2, XCircle, Clock, Plus, Trash2, AlertTriangle, FlaskConical, Zap } from 'lucide-react';
import { api, apiMessage } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { formatDateTime, titleCase, cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { confirmAction } from '@/components/ui/confirm';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/controls';
import { ErrorState, PageHeader, Skeleton, StatCard, EmptyState } from '@/components/ui/feedback';
import { WA_STATUS } from '@/components/leads/WhatsAppMessages';
import { withRecommended } from './recommended';

const newKey = () => `t_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const toForm = (cfg) => ({
  ...cfg,
  campaigns: cfg.campaigns.map((c) => ({ ...c, paramsText: c.params.join('\n') })),
  rules: cfg.rules.map((r) => ({ ...r })),
});

export default function WhatsAppSettingsPage() {
  const { can } = useAuth();
  const canEdit = can('whatsapp.manage');
  const qc = useQueryClient();
  const { data, isLoading, isError, error, refetch } = useQuery({ queryKey: ['super-admin', 'whatsapp'], queryFn: () => api('/super-admin/whatsapp'), refetchInterval: 30_000 });
  const [f, setF] = useState(null);
  useEffect(() => { if (data && !f) setF(toForm(data.config)); }, [data, f]);
  const reload = () => { setF(null); qc.invalidateQueries({ queryKey: ['super-admin', 'whatsapp'] }); };

  const save = useMutation({
    mutationFn: () => api('/super-admin/whatsapp', {
      method: 'PUT',
      body: {
        windowStart: f.windowStart, windowEnd: f.windowEnd, repeatHours: Number(f.repeatHours),
        campaigns: f.campaigns.map(({ paramsText, ...c }) => ({
          key: c.key, label: c.label.trim(), campaignName: c.campaignName.trim(),
          params: paramsText.split('\n').map((p) => p.trim()).filter(Boolean),
          mediaUrl: (c.mediaUrl || '').trim(), mediaFilename: (c.mediaFilename || '').trim(), mediaFallbackUrl: (c.mediaFallbackUrl || '').trim(),
        })),
        rules: f.rules.map((r) => ({ ...r, delayMinutes: Number(r.delayMinutes) || 0 })),
      },
    }),
    onSuccess: () => { toast.success('WhatsApp settings saved'); reload(); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  const power = useMutation({
    mutationFn: (systemOn) => api('/super-admin/whatsapp', { method: 'PUT', body: { systemOn } }),
    onSuccess: (cfg) => { toast.success(cfg?.systemOn ? 'WhatsApp is ON' : 'WhatsApp is OFF. Nothing will be sent.'); reload(); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  const scope = useMutation({
    mutationFn: (includeMetaClient) => api('/super-admin/whatsapp', { method: 'PUT', body: { includeMetaClient } }),
    onSuccess: (cfg) => { toast.success(cfg?.includeMetaClient ? 'Meta and client leads will also get WhatsApp' : 'WhatsApp is now for website and app leads only'); reload(); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  const toggleScope = (on) => {
    if (on) {
      confirmAction({
        title: 'Send WhatsApp to Meta and client leads too?',
        description: 'Leads from Meta Lead Ads, client landing pages and client Meta forms will also get the automatic messages, and can be messaged from the lead page. Make sure those forms ask for WhatsApp consent.',
        confirmText: 'Turn ON',
      }, () => scope.mutate(true));
    } else {
      scope.mutate(false);
    }
  };
  const togglePower = () => {
    if (data.config.systemOn) {
      confirmAction({ title: 'Switch OFF WhatsApp?', description: 'No messages are sent (automatic or manual) until you switch it back on. Scheduled messages are skipped.', confirmText: 'Turn OFF', tone: 'danger' }, () => power.mutate(false));
    } else {
      confirmAction({
        title: 'Turn ON WhatsApp?',
        description: `${data.provider.dryRun ? 'Test mode is on: messages are recorded but not delivered. ' : 'Real WhatsApp messages will be sent through AiSensy, and AiSensy charges per message. '}Only message leads who agreed to be contacted on WhatsApp (the consent line on your forms). Save your templates and rules first.`,
        confirmText: 'Turn ON',
      }, () => power.mutate(true));
    }
  };

  if (isLoading || (data && !f)) return <div className="space-y-4"><Skeleton className="h-16" /><Skeleton className="h-64" /></div>;
  if (isError) return <Card><ErrorState error={error} onRetry={refetch} /></Card>;

  const sum = (pred) => data.stats.filter(pred).reduce((n, s) => n + s.count, 0);
  const setTop = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const setCampaign = (i, k) => (v) => setF((x) => ({ ...x, campaigns: x.campaigns.map((c, j) => (j === i ? { ...c, [k]: v } : c)) }));
  const setRule = (i, k) => (v) => setF((x) => ({ ...x, rules: x.rules.map((r, j) => (j === i ? { ...r, [k]: v } : r)) }));
  const addCampaign = () => setF((x) => ({ ...x, campaigns: [...x.campaigns, { key: newKey(), label: '', campaignName: '', paramsText: '{first_name}', mediaUrl: '', mediaFilename: '', mediaFallbackUrl: '' }] }));
  const removeCampaign = (i) => setF((x) => {
    const key = x.campaigns[i].key;
    return { ...x, campaigns: x.campaigns.filter((_, j) => j !== i), rules: x.rules.filter((r) => r.campaignKey !== key) };
  });
  const addRule = () => setF((x) => ({ ...x, rules: [...x.rules, { trigger: 'NEW_LEAD', website: '*', campaignKey: x.campaigns[0]?.key || '', delayMinutes: 0 }] }));
  const removeRule = (i) => setF((x) => ({ ...x, rules: x.rules.filter((_, j) => j !== i) }));
  const addRecommended = () => {
    const r = withRecommended(f, { statusCodes: data.statuses.map((s) => s.code), aiCallCodes: (data.aiCallTriggers || []).map((t) => t.code), websiteCodes: data.websites.map((w) => w.code) });
    setF(r.form);
    if (!r.addedTemplates && !r.addedRules) toast.info('The recommended templates and rules are already here.');
    else toast.success(`Added ${r.addedTemplates} template${r.addedTemplates === 1 ? '' : 's'} and ${r.addedRules} rule${r.addedRules === 1 ? '' : 's'} . Review them, then Save settings.`);
  };
  const savedKeys = new Set(data.config.campaigns.map((c) => c.key));

  return (
    <>
      <PageHeader
        title="WhatsApp (AiSensy)"
        description="Sends approved WhatsApp templates to leads through your AiSensy account: a welcome message when a lead arrives, a message when a lead moves to a stage, and one-off sends from the lead page."
        actions={canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button variant={data.config.systemOn ? 'destructive' : 'default'} loading={power.isPending} onClick={togglePower} aria-pressed={data.config.systemOn}>
              <Power className="mr-1.5 h-4 w-4" />{data.config.systemOn ? 'Turn WhatsApp OFF' : 'Turn WhatsApp ON'}
            </Button>
            <Button variant="outline" loading={save.isPending} onClick={() => save.mutate()}>Save settings</Button>
          </div>
        )}
      />

      <div role="status" className={cn('mb-4 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-[13px] font-medium',
        data.config.systemOn ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800')}>
        <span className={cn('h-2.5 w-2.5 rounded-full', data.config.systemOn ? 'bg-emerald-500' : 'bg-red-500')} aria-hidden />
        {data.config.systemOn ? 'WhatsApp is ON. Messages are sent according to the settings below.' : 'WhatsApp is OFF. No messages are sent.'}
        {data.provider.dryRun && <Badge variant="outline" className="ml-auto"><FlaskConical className="mr-1 h-3 w-3" />Test mode</Badge>}
      </div>

      <label className="mb-4 flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-3.5">
        <span>
          <span className="block text-[14px] font-semibold text-slate-800">Also send to Meta and client leads</span>
          <span className="block text-[12.5px] text-slate-500">
            {data.config.includeMetaClient
              ? 'ON: website, app, Meta Lead Ads, client landing page and client Meta form leads all get WhatsApp.'
              : 'OFF: only website and app leads get WhatsApp. Meta Lead Ads, client landing page and client Meta form leads are skipped.'}
          </span>
        </span>
        <Switch disabled={!canEdit || scope.isPending} checked={data.config.includeMetaClient} onCheckedChange={toggleScope} aria-label="Also send WhatsApp to Meta and client leads" />
      </label>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Sent (30 days)" value={sum((s) => s.status === 'SENT')} icon={CheckCircle2} tone="success" />
        <StatCard label="Automatic" value={sum((s) => s.status === 'SENT' && s.trigger !== 'MANUAL')} hint="Welcome and stage messages" icon={Zap} />
        <StatCard label="Failed" value={sum((s) => s.status === 'FAILED')} icon={XCircle} />
        <StatCard label="Scheduled" value={sum((s) => s.status === 'QUEUED')} hint="Waiting for sending hours" icon={Clock} />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-5">
          <Card>
            <CardHeader><CardTitle>1. Templates</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="text-[12.5px] text-slate-500">
                For each approved template, create an <b>API campaign</b> in AiSensy, set it <b>Live</b>, and copy its name here.
                Template values go in order: line 1 fills {'{{1}}'}, line 2 fills {'{{2}}'}, and so on.
              </p>
              {f.campaigns.length === 0 && <EmptyState icon={Send} title="No templates yet" description="Add the AiSensy campaigns the CRM may send." />}
              {f.campaigns.map((c, i) => (
                <div key={c.key} className="space-y-3 rounded-xl border border-slate-200 p-3.5">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Name in the CRM"><Input disabled={!canEdit} value={c.label} onChange={(e) => setCampaign(i, 'label')(e.target.value)} placeholder="e.g. Welcome message" maxLength={100} /></Field>
                    <Field label="AiSensy campaign name" hint="Exactly as in AiSensy → Campaigns"><Input disabled={!canEdit} value={c.campaignName} onChange={(e) => setCampaign(i, 'campaignName')(e.target.value)} placeholder="e.g. welcome_lead" className="font-mono" maxLength={190} /></Field>
                  </div>
                  <Field label="Template values" hint="One per line. Use the fields on the right, e.g. {first_name} or {project} in {city}. Leave empty if the template has no blanks.">
                    <Textarea disabled={!canEdit} rows={3} value={c.paramsText} onChange={(e) => setCampaign(i, 'paramsText')(e.target.value)} className="font-mono text-[12.5px]" />
                  </Field>
                  <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px]">
                    <Field label="Media URL (optional)" hint="Only for templates with an image, video or PDF header. Use {project_image} to send the image of the project the lead asked about (read from its page).">
                      <Input disabled={!canEdit} value={c.mediaUrl} onChange={(e) => setCampaign(i, 'mediaUrl')(e.target.value)} placeholder="https://… or {project_image}" />
                    </Field>
                    <Field label="Media file name"><Input disabled={!canEdit || !c.mediaUrl} value={c.mediaFilename} onChange={(e) => setCampaign(i, 'mediaFilename')(e.target.value)} placeholder="brochure.pdf" /></Field>
                  </div>
                  {c.mediaUrl === '{project_image}' && (
                    <Field label="Fallback image URL" hint="Sent when a lead's page has no project image (e.g. a general enquiry). Without it, such leads don't get this template.">
                      <Input disabled={!canEdit} value={c.mediaFallbackUrl || ''} onChange={(e) => setCampaign(i, 'mediaFallbackUrl')(e.target.value)} placeholder="https://… (e.g. your logo or a banner)" />
                    </Field>
                  )}
                  {canEdit && (
                    <div className="flex justify-end">
                      <Button size="sm" variant="ghost" className="text-red-600 hover:text-red-700" onClick={() => removeCampaign(i)}><Trash2 />Remove template</Button>
                    </div>
                  )}
                </div>
              ))}
              {canEdit && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={addCampaign}><Plus />Add template</Button>
                  <Button variant="outline" size="sm" onClick={addRecommended} title="Templates and rules for every website: MPF welcome with the project image, page links for the others. The AiSensy templates must be approved with the same names (see docs/whatsapp.md).">
                    <Zap />Add recommended set (all websites)
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>2. Automatic messages</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <p className="text-[12.5px] text-slate-500">Choose which template goes out when a lead arrives or moves to a stage. Status changes made in bulk send one message per lead.</p>
              {f.rules.length === 0 && <p className="text-[13px] text-slate-500">No automatic messages. Templates can still be sent by hand from the lead page.</p>}
              {f.rules.map((r, i) => (
                <div key={i} className="grid items-end gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-[1.3fr_1fr_1.3fr_90px_auto]">
                  <Field label="When">
                    <Select disabled={!canEdit} value={r.trigger} onChange={(e) => setRule(i, 'trigger')(e.target.value)}>
                      <option value="NEW_LEAD">A new lead arrives</option>
                      {data.statuses.map((s) => <option key={s.code} value={s.code}>Lead moves to {s.name}</option>)}
                      {(data.aiCallTriggers || []).map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}
                    </Select>
                  </Field>
                  <Field label="Website">
                    <Select disabled={!canEdit} value={r.website} onChange={(e) => setRule(i, 'website')(e.target.value)}>
                      <option value="*">All websites</option>
                      {data.websites.map((w) => <option key={w.code} value={w.code}>{w.name}</option>)}
                    </Select>
                  </Field>
                  <Field label="Send template">
                    <Select disabled={!canEdit} value={r.campaignKey} onChange={(e) => setRule(i, 'campaignKey')(e.target.value)}>
                      {!f.campaigns.length && <option value="">Add a template first</option>}
                      {f.campaigns.map((c) => <option key={c.key} value={c.key}>{c.label || c.campaignName || 'Untitled template'}</option>)}
                    </Select>
                  </Field>
                  <Field label="After (min)"><Input disabled={!canEdit} type="number" min={0} max={1440} value={r.delayMinutes} onChange={(e) => setRule(i, 'delayMinutes')(e.target.value)} /></Field>
                  {canEdit && <Button size="icon" variant="ghost" aria-label="Remove rule" className="text-red-600" onClick={() => removeRule(i)}><Trash2 /></Button>}
                </div>
              ))}
              {canEdit && <Button variant="outline" size="sm" disabled={!f.campaigns.length} onClick={addRule}><Plus />Add automatic message</Button>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>3. Sending rules</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-3">
              <Field label="Send from (IST)"><Input disabled={!canEdit} type="time" value={f.windowStart} onChange={(e) => setTop('windowStart')(e.target.value)} /></Field>
              <Field label="Send until (IST)" hint="Later automatic messages wait for the morning"><Input disabled={!canEdit} type="time" value={f.windowEnd} onChange={(e) => setTop('windowEnd')(e.target.value)} /></Field>
              <Field label="Don't repeat within (hours)" hint="Same template, same number (e.g. duplicate leads)"><Input disabled={!canEdit} type="number" min={0} max={720} value={f.repeatHours} onChange={(e) => setTop('repeatHours')(e.target.value)} /></Field>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader><CardTitle>Setup status</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-[13px]">
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium text-slate-800">AiSensy API key</span>
                {data.provider.configured ? <Badge variant="success">{data.provider.dryRun ? 'Test mode' : 'Ready'}</Badge> : <Badge variant="warning">Missing</Badge>}
              </div>
              {!data.provider.configured && (
                <p className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>Add <b>AISENSY_API_KEY</b> to the backend <code>.env</code> and restart it before switching WhatsApp on.</span></p>
              )}
              {f.campaigns.some((c) => !savedKeys.has(c.key)) && <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-600">You have unsaved templates. Click <b>Save settings</b>.</p>}
              <div className="border-t border-slate-100 pt-3">
                <p className="font-medium text-slate-800">Fields for template values</p>
                <dl className="mt-2 space-y-1.5">
                  {Object.entries(data.fields).map(([k, label]) => (
                    <div key={k} className="flex flex-wrap gap-x-2"><dt><code className="rounded bg-slate-100 px-1.5 py-0.5 text-[12px]">{`{${k}}`}</code></dt><dd className="text-slate-500">{label}</dd></div>
                  ))}
                </dl>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Recent messages</CardTitle></CardHeader>
            <CardContent className="p-0">
              {!data.recent.length ? <EmptyState icon={Send} title="No messages yet" /> : (
                <ul className="divide-y divide-slate-100">
                  {data.recent.slice(0, 15).map((m) => (
                    <li key={m.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px] sm:px-5">
                      <span className="min-w-0">
                        <Link href={`/crm/leads/${m.lead_id}`} className="block truncate font-medium text-slate-800 hover:underline">{m.lead_name || 'Unnamed'}</Link>
                        <span className="text-[11.5px] text-slate-500">{m.website_code} · {m.campaign_name} · {formatDateTime(m.sent_at || m.scheduled_at)}</span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <Badge variant={WA_STATUS[m.status]?.variant || 'secondary'}>{WA_STATUS[m.status]?.label || titleCase(m.status)}</Badge>
                        {m.trigger_type !== 'MANUAL' && <span className="text-[11.5px] text-slate-500">Automatic</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
