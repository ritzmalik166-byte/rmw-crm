'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Check, CheckCircle2, Lock, Mail, User } from 'lucide-react';
import { api, apiMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { AuthCard, FormError, IconInput, MobileInput, mobileOk } from '@/components/auth/AuthCard';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/feedback';
import { AvatarUploader } from '@/components/ui/avatar';

const STEPS = ['Your details', 'Profile picture'];

function Steps({ step }) {
  return (
    <ol className="mb-6 flex items-center gap-3" aria-label="Progress">
      {STEPS.map((label, i) => (
        <li key={label} aria-current={i === step ? 'step' : undefined} className={cn('flex items-center gap-2 text-[13px]', i === 0 && 'flex-1 after:h-px after:flex-1 after:bg-slate-200')}>
          <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold', i < step ? 'bg-emerald-500 text-white' : i === step ? 'bg-[#2464d4] text-white' : 'bg-slate-100 text-slate-500')}>{i < step ? <Check className="h-3.5 w-3.5" aria-label="Done" /> : i + 1}</span>
          <span className={i === step ? 'font-semibold text-slate-900' : 'text-slate-500'}>{label}</span>
        </li>
      ))}
    </ol>
  );
}

/** First sign-in with Google (or another provider) when no CRM account uses that email: details, photo, then approval. */
export default function CompleteProfilePage() {
  const router = useRouter();
  const { data: who, isLoading, isError } = useQuery({ queryKey: ['social-signup'], queryFn: () => api('/auth/social-signup'), retry: false, staleTime: Infinity, gcTime: 0 });
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [avatar, setAvatar] = useState(null);
  const [agree, setAgree] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  useEffect(() => { if (who?.name) setName((n) => n || who.name); }, [who]);

  const nameError = name.trim().length < 2 && 'Enter your full name';
  const mobileError = !mobileOk(mobile) && 'Enter a valid 10-digit Indian mobile number';

  const next = (e) => {
    e.preventDefault();
    setTried(true); setError('');
    if (!nameError && !mobileError) { setTried(false); setStep(1); }
  };
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!avatar) { setError('Add a profile picture to continue.'); return; }
    if (!agree) { setError('Please confirm the data-use statement before sending.'); return; }
    setBusy(true);
    try {
      await api('/auth/social-signup', { method: 'POST', body: { fullName: name.trim(), mobile, avatar } });
      setSent(true);
    } catch (err) {
      setError(apiMessage(err));
      if (err.details?.some?.((d) => d.field !== 'avatar') || err.errorCode === 'ACCOUNT_EXISTS') setStep(0);
    } finally { setBusy(false); }
  };

  if (sent) {
    return (
      <AuthCard title="Request sent" description={`Thanks, ${name.trim().split(/\s+/)[0]}. Your details are with a Super Admin.`}>
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
          <ol className="list-decimal space-y-1.5 pl-5 text-[14px] text-slate-600">
            <li>A Super Admin reviews your request and sets your access.</li>
            <li>You get an email at <span className="font-medium text-slate-900 [overflow-wrap:anywhere]">{who?.email}</span> once it&apos;s approved.</li>
            <li>Then sign in with {who?.provider} again and enter the code sent to your phone.</li>
            <li>After that, you can turn on Face ID or fingerprint for faster sign-in.</li>
          </ol>
        </div>
        <Button asChild variant="outline" className="mt-6 w-full"><Link href="/login">Back to sign in</Link></Button>
      </AuthCard>
    );
  }

  if (isLoading) return <AuthCard title="Set up your account"><div className="space-y-5"><Skeleton className="h-6" /><Skeleton className="h-12" /><Skeleton className="h-12" /><Skeleton className="h-12" /></div></AuthCard>;

  if (isError || !who) {
    return (
      <AuthCard title="Start again" description="This sign-up has expired. Go back and choose your sign-in option once more.">
        <Button className="h-12 w-full" onClick={() => router.replace('/login')}>Back to sign in</Button>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={step === 0 ? 'Set up your account' : 'Add your profile picture'}
      description={step === 0 ? `You're new here. Tell us who you are to request access.` : 'So your team can recognise you.'}
      footer={<>Already have an account? <Link href="/login" className="font-semibold text-primary hover:underline">Sign in</Link></>}
    >
      <Steps step={step} />
      <FormError message={error} />
      {step === 0 ? (
        <form onSubmit={next} className={cn('space-y-5', error && 'mt-5')} noValidate>
          <Field label="Full name" htmlFor="name" error={(tried && nameError) || undefined}>
            <IconInput icon={User} id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="As on your company ID" maxLength={150} required />
          </Field>
          <Field label="Email" htmlFor="email" hint={`Verified by ${who.provider}.`}>
            <div className="relative">
              <IconInput icon={Mail} id="email" type="email" value={who.email} readOnly className="pr-10 text-slate-500" />
              <Lock className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            </div>
          </Field>
          <Field label="Phone number" htmlFor="mobile" error={(tried && mobileError) || undefined} hint="Sign-in codes are sent to this number.">
            <MobileInput id="mobile" value={mobile} onChange={setMobile} required />
          </Field>
          <Button type="submit" className="w-full">Continue</Button>
        </form>
      ) : (
        <form onSubmit={submit} className={cn('space-y-5', error && 'mt-5')} noValidate>
          <div className="rounded-lg border border-slate-200 bg-[#f7f9fc] p-5">
            <AvatarUploader src={avatar} name={name} onChange={(v) => { setAvatar(v); setError(''); }} />
          </div>
          <label className="flex items-start gap-2.5 text-[13.5px] leading-snug text-slate-700">
            <Checkbox className="mt-0.5" checked={agree} onCheckedChange={(v) => { setAgree(!!v); setError(''); }} />
            <span>I&apos;ll use customer contact details in this CRM only for company work and won&apos;t copy or share them outside it.</span>
          </label>
          <Button type="submit" className="w-full" loading={busy}>{busy ? 'Sending request…' : 'Send request'}</Button>
          <button type="button" disabled={busy} onClick={() => { setError(''); setStep(0); }} className="inline-flex items-center gap-1.5 text-[13.5px] text-slate-600 hover:text-slate-900"><ArrowLeft className="h-4 w-4" />Back to your details</button>
        </form>
      )}
    </AuthCard>
  );
}
