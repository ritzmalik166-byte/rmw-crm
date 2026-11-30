'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, Crown, ShieldCheck, Sparkles, X } from 'lucide-react';
import { api, apiMessage } from '@/lib/api';
import { openRazorpayCheckout } from '@/lib/razorpay';
import { formatDateTime, cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PageHeader, Skeleton } from '@/components/ui/feedback';

const inr = (rupees) => `₹${Number(rupees).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const FREE_FEATURES = [
  [true, 'Leads, pipeline, notes and follow-ups'],
  [true, 'In-app, browser and mobile notifications'],
  [true, 'OTP login and trusted devices'],
  [false, 'Sign in on more than 1 device'],
  [false, 'Priority support'],
];
const proFeatures = (devices) => [
  `Stay signed in on up to ${devices} devices at once`,
  'Use the CRM on phone and laptop together',
  'Everything in Free',
  'Priority support on email and WhatsApp',
  'Early access to new Pro features',
];

export default function UpgradePage() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['my-billing'], queryFn: () => api('/billing/me') });
  const [busyCycle, setBusyCycle] = useState(null);

  const verify = useMutation({
    mutationFn: (body) => api('/billing/verify', { method: 'POST', body }),
    onSuccess: (r) => {
      toast.success('You are on Pro now', { description: `Active until ${formatDateTime(r.proUntil)}. Sign in on your other devices.` });
      qc.invalidateQueries({ queryKey: ['my-billing'] });
      qc.invalidateQueries({ queryKey: ['me'] });
    },
    onError: (e) => toast.error(apiMessage(e), { description: 'If money was deducted, Pro switches on automatically within a few minutes.' }),
  });

  if (isLoading || !data) return <Skeleton className="h-96" />;

  const buy = async (cycle) => {
    setBusyCycle(cycle);
    try {
      const order = await api('/billing/order', { method: 'POST', body: { cycle } });
      const resp = await openRazorpayCheckout(order, { description: `RMW CRM Pro, ${cycle === 'ANNUAL' ? '12 months' : '1 month'}` });
      await verify.mutateAsync(resp).catch(() => {}); // onError already shows the message
    } catch (e) {
      if (!e.cancelled) toast.error(apiMessage(e));
      qc.invalidateQueries({ queryKey: ['my-billing'] });
    } finally {
      setBusyCycle(null);
    }
  };

  const withGst = (perMonth, months) => perMonth * months * (1 + data.gstRate);
  const monthly = Number(data.prices.MONTHLY);
  const annual = Number(data.prices.ANNUAL);
  const yearlySaving = (monthly - annual) * 12;

  const plans = [
    { key: 'MONTHLY', name: 'Pro Monthly', perMonth: monthly, months: 1, billed: `${inr(withGst(monthly, 1).toFixed(2))} billed monthly incl. GST` },
    { key: 'ANNUAL', name: 'Pro Yearly', perMonth: annual, months: 12, billed: `${inr(withGst(annual, 12).toFixed(2))} billed yearly incl. GST`, best: yearlySaving > 0 ? `Save ${inr(yearlySaving)} a year` : null },
  ];

  return (
    <>
      <PageHeader title="Get Pro" description="Your account is on the Free plan by default. Upgrade to use the CRM on more devices." />

      {data.pro && (
        <div className="mb-4 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
          <Crown className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="text-sm">
            <div className="font-semibold">You are on Pro</div>
            {data.viaCompany ? 'Your company has Pro for all users.' : <>Active until {formatDateTime(data.proUntil)}. Buying again adds time after this date.</>}
          </div>
        </div>
      )}
      {!data.configured && <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Payments are not set up yet. Ask your administrator to add the Razorpay keys.</p>}

      <div className="grid gap-4 md:grid-cols-3">
        <div className="flex flex-col rounded-2xl border bg-card p-5">
          <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">Free</h2>{!data.pro && <Badge variant="secondary">Current plan</Badge>}</div>
          <div className="mt-3 text-3xl font-semibold">₹0</div>
          <div className="text-sm text-muted-foreground">{data.devices.free} device at a time</div>
          <ul className="mt-4 flex-1 space-y-2 text-sm">
            {FREE_FEATURES.map(([yes, f]) => (
              <li key={f} className={cn('flex gap-2', !yes && 'text-muted-foreground')}>
                {yes ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : <X className="mt-0.5 h-4 w-4 shrink-0" />}{f}
              </li>
            ))}
          </ul>
          <Button variant="outline" className="mt-5 w-full" disabled>{data.pro ? 'Included' : 'Your plan'}</Button>
        </div>

        {plans.map((p) => (
          <div key={p.key} className={cn('relative flex flex-col rounded-2xl border bg-card p-5', p.key === 'ANNUAL' && 'border-primary ring-2 ring-primary/25')}>
            {p.best && <span className="absolute -top-3 right-4 rounded-full bg-primary px-3 py-0.5 text-xs font-semibold text-primary-foreground">{p.best}</span>}
            <h2 className="flex items-center gap-2 text-lg font-semibold"><Sparkles className="h-4 w-4 text-amber-500" />{p.name}</h2>
            <div className="mt-3 text-3xl font-semibold">{inr(p.perMonth)}<span className="text-base font-normal text-muted-foreground"> / month</span></div>
            <div className="text-sm text-muted-foreground">{p.billed}</div>
            <ul className="mt-4 flex-1 space-y-2 text-sm">
              {proFeatures(data.devices.pro).map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />{f}</li>)}
            </ul>
            <Button className="mt-5 w-full" disabled={!data.configured || data.viaCompany || Boolean(busyCycle)} loading={busyCycle === p.key} onClick={() => buy(p.key)}>
              {data.pro && !data.viaCompany ? 'Extend this plan' : 'Get the plan'}
            </Button>
          </div>
        ))}
      </div>

      <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck className="h-3.5 w-3.5" />Payments are handled by Razorpay (UPI, cards, net banking, wallets). The CRM never sees your card or UPI details.</p>

      {data.payments.length > 0 && (
        <div className="mt-6 rounded-2xl border bg-card p-5">
          <h2 className="mb-3 font-semibold">Your payments</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-muted-foreground"><th className="py-2 pr-3 font-medium">Date</th><th className="py-2 pr-3 font-medium">Plan</th><th className="py-2 pr-3 text-right font-medium">Amount</th><th className="py-2 font-medium">Status</th></tr></thead>
              <tbody>
                {data.payments.map((p) => (
                  <tr key={p.id} className="border-b last:border-0">
                    <td className="whitespace-nowrap py-2 pr-3">{formatDateTime(p.paid_at || p.created_at)}</td>
                    <td className="py-2 pr-3">{p.cycle === 'ANNUAL' ? 'Pro Yearly' : 'Pro Monthly'}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{inr(p.amount_paise / 100)}</td>
                    <td className="py-2"><Badge variant={p.status === 'PAID' ? 'success' : p.status === 'FAILED' ? 'danger' : 'warning'}>{p.status === 'PAID' ? 'Paid' : p.status === 'FAILED' ? 'Failed' : 'Not completed'}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
