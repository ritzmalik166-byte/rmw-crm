'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Fingerprint } from 'lucide-react';
import { api, apiMessage } from '@/lib/api';
import { passkeyMessage, passkeyName, passkeySetUp, passkeySupported } from '@/lib/passkey';
import { useAuth } from '@/providers/AuthProvider';
import { AuthCard, FormError, Notice } from '@/components/auth/AuthCard';
import { OtpInput } from '@/components/auth/OtpInput';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/feedback';

const safeNext = (n) => (n && /^\/(?![/\\])/.test(n) ? n : '/crm/dashboard');

/** After the first OTP sign-in (or from Security & devices): turn on Face ID / fingerprint for this device. */
function SetupPasskey() {
  const router = useRouter();
  const qc = useQueryClient();
  const next = safeNext(useSearchParams().get('next'));
  const { me, loading } = useAuth();
  const { data } = useQuery({ queryKey: ['passkeys'], queryFn: () => api('/auth/passkeys'), enabled: Boolean(me) });
  const [supported, setSupported] = useState(null);
  const [name, setName] = useState('Face or fingerprint');
  const [step, setStep] = useState('intro'); // intro | otp | done
  const [sent, setSent] = useState(null);
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setName(passkeyName()); passkeySupported().then(setSupported); }, []);
  useEffect(() => { if (!loading && !me) router.replace(`/login?next=${encodeURIComponent(`/setup-passkey?next=${next}`)}`); }, [loading, me, next, router]);

  const sendCode = async () => { setSent(await api('/auth/otp/send', { method: 'POST', body: { mobile: me.user.mobile } })); setStep('otp'); };
  const turnOn = async () => {
    setError(''); setBusy(true);
    try { await passkeySetUp(); qc.invalidateQueries({ queryKey: ['passkeys'] }); setStep('done'); } catch (e) {
      // Signed in a while ago: ask for a mobile code before adding a new way in.
      if (e.errorCode === 'OTP_REQUIRED') await sendCode().catch((x) => setError(apiMessage(x)));
      else setError(passkeyMessage(e));
    } finally { setBusy(false); }
  };
  const verify = async (e) => {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      await api('/auth/otp/verify', { method: 'POST', body: { otp, trustDevice: false } });
      await qc.invalidateQueries({ queryKey: ['me'] });
      setStep('intro'); setOtp('');
    } catch (err) { setError(apiMessage(err)); setOtp(''); } finally { setBusy(false); }
  };
  const leave = () => router.replace(next);

  if (loading || !me || supported === null || !data) return <AuthCard title="Faster sign-in"><div className="space-y-4"><Skeleton className="h-20" /><Skeleton className="h-12" /></div></AuthCard>;

  if (step === 'done') {
    return (
      <AuthCard title="You're all set" description={`Next time you need to sign in, this device asks for ${name} by itself.`}>
        <p className="flex items-start gap-3 text-[14px] text-slate-600"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />You won&apos;t need a password or a mobile code on this device. You can remove it any time under Security &amp; devices.</p>
        <Button className="mt-6 h-12 w-full text-[15px] font-semibold" onClick={leave}>Continue</Button>
      </AuthCard>
    );
  }

  if (!supported || !data.available) {
    return (
      <AuthCard title="Not available here" description="This device or browser has no face, fingerprint or screen-lock check that the CRM can use.">
        <Notice>Turn on Face ID, fingerprint, Touch ID or Windows Hello in your device settings, then come back to this page.</Notice>
        <Button className="mt-6 h-12 w-full text-[15px] font-semibold" onClick={leave}>Continue</Button>
      </AuthCard>
    );
  }

  if (step === 'otp') {
    return (
      <AuthCard title="Confirm it's you" description={`Enter the code sent to ${sent?.maskedMobile || 'your mobile'}.`}>
        <FormError message={error} />
        <form onSubmit={verify} className={error ? 'mt-5 space-y-5' : 'space-y-5'}>
          <Field label="Verification code" htmlFor="otp"><OtpInput id="otp" value={otp} onChange={setOtp} length={6} autoFocus disabled={busy} /></Field>
          <Button type="submit" className="w-full" loading={busy} disabled={otp.length < 4}>Verify</Button>
        </form>
        <button type="button" className="mt-4 text-[13.5px] text-slate-600 hover:text-slate-900" onClick={leave}>Not now</button>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Sign in faster next time" description={`Use ${name} on this device instead of a password and mobile code.`}>
      <FormError message={error} />
      <div className={error ? 'mt-5' : ''}>
        <div className="flex items-center gap-3.5 rounded-lg border border-slate-200 bg-tint-soft p-4">
          <Fingerprint className="h-7 w-7 shrink-0 text-brand" strokeWidth={1.7} />
          <div className="min-w-0"><p className="text-[14px] font-semibold text-slate-900">{name}</p><p className="text-[13px] text-slate-500">Your device will ask you to confirm once.</p></div>
        </div>
        <p className="mt-4 text-[13px] leading-relaxed text-slate-500">Your face and fingerprint stay on your device. The CRM never receives or stores them.</p>
        <p className="mt-2 text-[13px] leading-relaxed text-slate-500">Only turn this on for a phone or computer you use personally.</p>
        <Button className="mt-6 h-12 w-full text-[15px] font-semibold" loading={busy} onClick={turnOn}>{busy ? 'Waiting for your device…' : 'Turn on'}</Button>
        <button type="button" disabled={busy} className="mt-4 text-[13.5px] text-slate-600 hover:text-slate-900" onClick={leave}>Not now</button>
      </div>
    </AuthCard>
  );
}

export default function SetupPasskeyPage() {
  return <Suspense><SetupPasskey /></Suspense>;
}
