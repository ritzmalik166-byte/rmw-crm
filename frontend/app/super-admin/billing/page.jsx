'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CalendarClock, Check, CreditCard, Crown, ShieldCheck, Ticket, Users } from 'lucide-react';
import { api, apiMessage } from '@/lib/api';
import { formatDate, formatDateTime, cn } from '@/lib/utils';
import { useAuth } from '@/providers/AuthProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PageHeader, Skeleton, StatCard } from '@/components/ui/feedback';

const PRO_FEATURES = [
  'Sign in on up to 4 devices per user',
  'Meta (Facebook + Instagram) Lead Ads sync',
  'Bulk actions, CSV export and duplicate detection',
  'Round-robin auto-assignment with acknowledgement',
  'Analytics, trends and Meta campaign reports',
  'Custom roles, live users and 1-year audit log',
];

const inr = (paise) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const STATUS_VARIANT = { PAID: 'success', CREATED: 'warning', FAILED: 'danger' };

/** Loads Razorpay Checkout once. */
function loadCheckout() {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

export default function BillingPage() {
  const qc = useQueryClient();
  const { can } = useAuth();
  const canPay = can('settings.manage');
  const { data, isLoading } = useQuery({ queryKey: ['billing'], queryFn: () => api('/super-admin/billing') });
  const [cycle, setCycle] = useState('ANNUAL');
  const [seats, setSeats] = useState(0);
  const [paying, setPaying] = useState(false);
  useEffect(() => { if (data && !seats) setSeats(Math.max(data.seats || 0, data.activeUsers || 1)); }, [data, seats]);

  const verify = useMutation({
    mutationFn: (body) => api('/super-admin/billing/verify', { method: 'POST', body }),
    onSuccess: (r) => {
      toast.success('Pro plan activated', { description: `Active until ${formatDateTime(r.proUntil)}.` });
      qc.invalidateQueries({ queryKey: ['billing'] });
      qc.invalidateQueries({ queryKey: ['admin', 'settings'] });
    },
    onError: (e) => toast.error(apiMessage(e), { description: 'If money was deducted, Pro activates automatically from the Razorpay webhook within a few minutes.' }),
    onSettled: () => setPaying(false),
  });

  if (isLoading || !data) return <Skeleton className="h-96" />;

  const perUserMonth = Number(data.prices[cycle]);
  const months = cycle === 'ANNUAL' ? 12 : 1;
  const n = Math.max(1, Number(seats) || 1);
  const subtotal = Math.round(perUserMonth * n * months * 100);
  const tax = Math.round(subtotal * data.gstRate);
  const total = subtotal + tax;
  const saving = cycle === 'ANNUAL' ? Math.round((Number(data.prices.MONTHLY) - perUserMonth) * n * 12) : 0;

  const pay = async () => {
    setPaying(true);
    try {
      if (!(await loadCheckout())) throw new Error('Could not load Razorpay. Check your connection or ad blocker.');
      const order = await api('/super-admin/billing/order', { method: 'POST', body: { cycle, seats: n } });
      const rzp = new window.Razorpay({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amount,
        currency: order.currency,
        name: 'RMW CRM',
        description: `Pro plan, ${n} user${n > 1 ? 's' : ''}, ${cycle === 'ANNUAL' ? '12 months' : '1 month'}`,
        prefill: order.prefill,
        theme: { color: '#0a2540' },
        handler: (resp) => verify.mutate(resp),
        modal: { ondismiss: () => setPaying(false) },
      });
      rzp.on('payment.failed', (r) => { toast.error('Payment failed', { description: r?.error?.description }); setPaying(false); qc.invalidateQueries({ queryKey: ['billing'] }); });
      rzp.open();
    } catch (e) {
      toast.error(apiMessage(e));
      setPaying(false);
    }
  };

  return (
    <>
      <PageHeader title="Plan & billing" description="Upgrade to Pro and pay securely with Razorpay (UPI, cards, net banking, wallets)." />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Current plan" icon={Crown} value={data.proActive ? 'Pro' : 'Free'} tone={data.proActive ? 'success' : undefined} />
        <StatCard label="Pro active until" icon={CalendarClock} value={data.proActive ? (data.proUntil ? formatDate(data.proUntil) : 'No end date') : '–'} />
        <StatCard label="Paid seats" icon={Ticket} value={data.proActive ? data.seats || '–' : '–'} />
        <StatCard label="Active users" icon={Users} value={data.activeUsers} tone={data.proActive && data.seats && data.activeUsers > data.seats ? 'warning' : undefined} hint={data.proActive && data.seats && data.activeUsers > data.seats ? 'More users than paid seats' : undefined} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>{data.proActive ? 'Renew or add time to Pro' : 'Upgrade to Pro'}</CardTitle>
            <CardDescription>{data.proActive ? 'Paying again adds the new period after your current end date.' : 'Everything in Free, plus:'}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ul className="space-y-1.5 text-sm">
              {PRO_FEATURES.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />{f}</li>)}
            </ul>

            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Billing cycle">
              {['MONTHLY', 'ANNUAL'].map((c) => (
                <button key={c} type="button" role="radio" aria-checked={cycle === c} onClick={() => setCycle(c)}
                  className={cn('rounded-xl border px-3 py-2.5 text-left transition', cycle === c ? 'border-primary bg-primary/5 ring-2 ring-primary/30' : 'hover:bg-muted')}>
                  <div className="text-sm font-semibold">{c === 'ANNUAL' ? 'Yearly' : 'Monthly'}</div>
                  <div className="text-sm text-muted-foreground">₹{Number(data.prices[c]).toLocaleString('en-IN')} / user / month</div>
                </button>
              ))}
            </div>

            <Field label="Number of users (seats)">
              <Input id="billing-seats" type="number" inputMode="numeric" min={1} max={1000} value={seats} onChange={(e) => setSeats(e.target.value)} className="max-w-[160px]" />
            </Field>

            <div className="rounded-xl border bg-muted/40 p-3 text-sm">
              <div className="flex justify-between"><span>₹{perUserMonth.toLocaleString('en-IN')} × {n} user{n > 1 ? 's' : ''} × {months} month{months > 1 ? 's' : ''}</span><span className="tabular-nums">{inr(subtotal)}</span></div>
              <div className="flex justify-between text-muted-foreground"><span>GST 18%</span><span className="tabular-nums">{inr(tax)}</span></div>
              <div className="mt-2 flex justify-between border-t pt-2 text-base font-semibold"><span>Total</span><span className="tabular-nums">{inr(total)}</span></div>
              {saving > 0 && <div className="mt-1 text-emerald-700">You save ₹{saving.toLocaleString('en-IN')} a year compared with monthly.</div>}
            </div>

            {!data.configured && <p className="text-sm text-amber-700">Razorpay keys are not set on the server yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to the backend .env.</p>}
            {!canPay && <p className="text-sm text-muted-foreground">Only a Super Admin with settings access can make payments.</p>}
            <Button className="w-full" disabled={!data.configured || !canPay} loading={paying || verify.isPending} onClick={pay}>
              <CreditCard className="mr-2 h-4 w-4" />Pay {inr(total)} with Razorpay
            </Button>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck className="h-3.5 w-3.5" />Card and UPI details go to Razorpay only; the CRM never sees them.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Payment history</CardTitle><CardDescription>Last 50 Razorpay orders.</CardDescription></CardHeader>
          <CardContent>
            {data.payments.length === 0 ? <p className="text-sm text-muted-foreground">No payments yet.</p> : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Plan</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {data.payments.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="whitespace-nowrap">{formatDateTime(p.paid_at || p.created_at)}</TableCell>
                        <TableCell>{p.cycle === 'ANNUAL' ? 'Yearly' : 'Monthly'} · {p.seats} seats{p.razorpay_payment_id && <div className="text-xs text-muted-foreground">{p.razorpay_payment_id}</div>}</TableCell>
                        <TableCell className="text-right tabular-nums">{inr(p.amount_paise)}</TableCell>
                        <TableCell><Badge variant={STATUS_VARIANT[p.status]}>{p.status === 'CREATED' ? 'Not completed' : p.status === 'PAID' ? 'Paid' : 'Failed'}</Badge></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
