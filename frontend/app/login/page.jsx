'use client';
import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Fingerprint, Smartphone, Mail, ShieldCheck } from 'lucide-react';
import { api, apiMessage } from '@/lib/api';
import { passkeyHint, passkeyMessage, passkeyName, passkeySignIn, passkeySupported } from '@/lib/passkey';
import { firebaseMessage, firebaseSignIn, loadFirebase } from '@/lib/firebaseLogin';
import { AuthCard, FormError, Notice, PasswordInput, MobileInput, IconInput, mobileOk, emailOk } from '@/components/auth/AuthCard';
import { Button } from '@/components/ui/button';
import { NewAccountPopup } from '@/components/auth/NewAccountPopup';
import { GoogleLogo } from '@/components/integrations/BrandLogos';
import { OtpInput } from '@/components/auth/OtpInput';
import { Input, Select } from '@/components/ui/input';
import { Field, Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/controls';

function safeNext(next) {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/crm/dashboard';
}

function OtpStep({ info, onBack, onDone }) {
  const { data: cfg } = useQuery({ queryKey: ['public-config'], queryFn: () => api('/auth/public-config') });
  const [otp, setOtp] = useState('');
  const [trust, setTrust] = useState(false);
  const [days, setDays] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(false);
  const [shake, setShake] = useState(0);
  const formRef = useRef(null);
  const [cooldown, setCooldown] = useState(info.resendIn || 60);
  const OTP_LEN = info.otpLength || 6;
  // Verify as soon as the last digit is typed or pasted.
  useEffect(() => { if (otp.length === OTP_LEN && !busy && !ok) formRef.current?.requestSubmit(); }, [otp]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const submit = async (e) => {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      const r = await api('/auth/otp/verify', { method: 'POST', body: { otp, trustDevice: trust, trustDays: Number(days || cfg?.trustedDeviceDefault) } });
      setOk(true);
      await onDone(r); // stay busy while redirecting
    } catch (err) {
      setError(apiMessage(err));
      setBusy(false);
      setShake((n) => n + 1);
      setOtp('');
      if (err.errorCode === 'CHALLENGE_EXPIRED') setTimeout(onBack, 1500);
    }
  };

  const resend = async () => {
    setError('');
    try {
      const r = await api('/auth/otp/resend', { method: 'POST' });
      setCooldown(r?.resendIn || 60);
    } catch (err) {
      setError(apiMessage(err));
      if (err.details?.retryAfter) setCooldown(err.details.retryAfter);
    }
  };

  return (
    <form ref={formRef} onSubmit={submit} className="space-y-4">
      {info.reason === 'NEW_DEVICE' && (
        <Notice tone="warning" icon={ShieldCheck}>This device is new to us. For your security, enter the code sent to your registered mobile.</Notice>
      )}
      <p className="text-sm text-muted-foreground">Code sent to <span className="font-medium text-foreground">{info.maskedMobile}</span></p>
      <FormError message={error} />
      <Field label="Verification code" htmlFor="otp">
        <OtpInput id="otp" value={otp} onChange={(v) => { setOtp(v); if (error) setError(''); }} length={OTP_LEN} autoFocus disabled={busy} error={shake > 0 && !otp} errorKey={shake} success={ok} />
      </Field>
      <div className="space-y-2 rounded-md border p-3">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={trust} onCheckedChange={(v) => setTrust(!!v)} />
          Trust this device
        </label>
        {trust && (
          <div className="flex items-center gap-2 pl-6 text-sm text-muted-foreground">
            for
            <Select className="h-8 w-28" value={days || cfg?.trustedDeviceDefault || ''} onChange={(e) => setDays(e.target.value)}>
              {(cfg?.trustedDeviceDays || [7, 30, 90]).map((d) => <option key={d} value={d}>{d} days</option>)}
            </Select>
          </div>
        )}
        <p className="pl-6 text-xs text-muted-foreground">Only on a computer or phone you use personally.</p>
      </div>
      <Button type="submit" className="w-full" loading={busy} disabled={otp.length < OTP_LEN}>{ok ? 'Verified, signing in…' : busy ? 'Verifying…' : 'Verify and sign in'}</Button>
      <div className="flex items-center justify-between text-sm">
        <button type="button" className="text-slate-600 hover:text-slate-900" onClick={onBack}>&larr; Use a different method</button>
        <button type="button" className="font-medium text-primary disabled:text-slate-400" disabled={cooldown > 0} onClick={resend}>
          {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
        </button>
      </div>
    </form>
  );
}

const MicrosoftLogo = () => <svg viewBox="0 0 21 21" className="h-5 w-5" aria-hidden><path fill="#f25022" d="M0 0h10v10H0z" /><path fill="#7fba00" d="M11 0h10v10H11z" /><path fill="#00a4ef" d="M0 11h10v10H0z" /><path fill="#ffb900" d="M11 11h10v10H11z" /></svg>;
const Glyph = ({ d, fill = '#111827' }) => <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden><path fill={fill} d={d} /></svg>;
const SOCIAL = {
  google: { label: 'Google', logo: <GoogleLogo className="h-5 w-5" /> },
  microsoft: { label: 'Microsoft', logo: <MicrosoftLogo /> },
  linkedin: { label: 'LinkedIn', logo: <img src="/brands/linkedin.svg" alt="" className="h-5 w-5 object-contain" /> },
  apple: { label: 'Apple', logo: <Glyph d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" /> },
  github: { label: 'GitHub', logo: <Glyph d="M12 .3a12 12 0 0 0-3.79 23.39c.6.11.82-.26.82-.58v-2.03c-3.34.73-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.09-.74.08-.73.08-.73 1.21.09 1.84 1.24 1.84 1.24 1.07 1.84 2.81 1.31 3.5 1 .11-.78.42-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.13-.3-.54-1.52.11-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6.01 0c2.29-1.55 3.3-1.23 3.3-1.23.65 1.66.24 2.88.12 3.18.77.84 1.23 1.91 1.23 3.22 0 4.61-2.81 5.63-5.48 5.92.43.37.82 1.1.82 2.22v3.29c0 .32.21.7.82.58A12 12 0 0 0 12 .3z" /> },
  facebook: { label: 'Facebook', logo: <Glyph fill="#1877f2" d="M24 12a12 12 0 1 0-13.88 11.85v-8.38H7.08V12h3.04V9.36c0-3.01 1.79-4.67 4.53-4.67 1.31 0 2.69.23 2.69.23v2.95h-1.51c-1.49 0-1.96.93-1.96 1.87V12h3.33l-.53 3.47h-2.8v8.38A12 12 0 0 0 24 12z" /> },
  yahoo: { label: 'Yahoo', logo: <span aria-hidden className="text-[15px] font-extrabold text-[#5f01d1]">Y!</span> },
  twitter: { label: 'X', logo: <Glyph d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.66l-5.21-6.82-5.97 6.82H1.67l7.73-8.84L1.25 2.25h6.83l4.71 6.23zm-1.16 17.52h1.83L7.08 4.13H5.12z" /> },
};
// With Firebase set up, FIREBASE_LOGIN_PROVIDERS (backend/.env) decides the buttons. This list is for the direct keys only.
const OFFERED = ['google'];
// Local development only: an offered provider without keys still shows, greyed out, with a note on what's missing.
const SHOW_UNCONFIGURED = process.env.NODE_ENV === 'development';
const SSO_ERRORS = {
  no_account: 'This CRM account is already linked to a different sign-in account. Use that one, or your password.',
  inactive: 'Your account is not active yet. Contact your Super Admin.',
  email_unverified: 'That account has no verified email, so we could not match it to a CRM user.',
  cancelled: 'Sign-in was cancelled.',
  expired: 'That sign-in took too long. Please try again.',
  unavailable: 'That sign-in option is not available right now.',
  otp_limit: 'Too many codes requested. Wait a little, then try again.',
  otp_failed: 'Your account was recognised, but we could not send the verification code. Try again shortly.',
};

const EMAIL_KEY = 'crm.lastEmail';

function LoginInner() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const [needsKeys, setNeedsKeys] = useState(null);
  const { data: cfg } = useQuery({ queryKey: ['public-config'], queryFn: () => api('/auth/public-config'), staleTime: 300_000 });
  const otpEnabled = cfg?.otpEnabled !== false;
  const [mode, setMode] = useState('password');
  const [email, setEmail] = useState('');
  const [remember, setRemember] = useState(true);
  const [password, setPassword] = useState('');
  const [mobile, setMobile] = useState('');
  const [otpInfo, setOtpInfo] = useState(null);
  const [error, setError] = useState('');
  const [signedOutReason, setSignedOutReason] = useState('');
  const signedOutRef = useRef(false);
  const touched = useRef(false);
  useEffect(() => {
    try { const m = sessionStorage.getItem('crm:signedOutReason'); if (m) { signedOutRef.current = true; setSignedOutReason(m); sessionStorage.removeItem('crm:signedOutReason'); } } catch { /* storage blocked */ }
  }, []);
  const [failures, setFailures] = useState(0);
  const [busy, setBusy] = useState(false);

  // Pre-fill the email used last time on this device.
  useEffect(() => {
    try { const saved = localStorage.getItem(EMAIL_KEY); if (saved) setEmail(saved); else setRemember(false); } catch { /* storage blocked */ }
  }, []);
  useEffect(() => { if (!otpEnabled && mode === 'otp') setMode('password'); }, [otpEnabled, mode]);

  const done = async (r, offerPasskey = false) => {
    try {
      sessionStorage.setItem('crm:justLoggedIn', '1');
      if (r?.displacedSessions?.length) sessionStorage.setItem('crm:displacedSessions', JSON.stringify({ displaced: r.displacedSessions, limit: r.sessionLimit }));
    } catch { /* storage blocked */ }
    await qc.invalidateQueries({ queryKey: ['me'] });
    const next = safeNext(params.get('next'));
    router.replace(offerPasskey && next !== '/approve-login' && !next.startsWith('/setup-passkey') ? `/setup-passkey?next=${encodeURIComponent(next)}` : next);
  };

  // Face ID / fingerprint: offered on the sign-in page, and set up right after a mobile code.
  const [passkey, setPasskey] = useState(null);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  useEffect(() => { passkeySupported().then((ok) => setPasskey(ok ? passkeyName() : null)); }, []);
  const loginPasskey = async () => {
    setError(''); setAutoNote(''); setPasskeyBusy(true);
    try { await done(await passkeySignIn()); } catch (e) { setError(passkeyMessage(e)); setPasskeyBusy(false); }
  };

  /*
   * On opening: go straight in if still signed in. Otherwise, on a device that is set up, ask for the face / fingerprint
   * without waiting for a tap. Not after "Log out", nor when signed out by another device (the two would keep replacing
   * each other). Browsers that insist on a tap (some Safari versions) leave the button ready.
   */
  const opened = useRef(false);
  const [autoNote, setAutoNote] = useState('');
  useEffect(() => {
    if (!cfg || opened.current || params.get('sso') || params.get('ssoError')) return undefined;
    let onFocus;
    const start = async () => {
      opened.current = true;
      let leftOnPurpose = false;
      let replaced = false;
      try {
        leftOnPurpose = sessionStorage.getItem('crm:loggedOut') === '1';
        sessionStorage.removeItem('crm:loggedOut');
      } catch { /* storage blocked */ }
      try {
        await api('/auth/me');
        await qc.invalidateQueries({ queryKey: ['me'] });
        router.replace(safeNext(params.get('next')));
        return;
      } catch (e) {
        if (e.errorCode === 'SESSION_REPLACED') { replaced = true; setSignedOutReason(e.message); }
        else if (e.status !== 401) return;
      }
      const hint = passkeyHint();
      if (leftOnPurpose || replaced || signedOutRef.current || !cfg.passkeys || !hint || hint === 'no' || !(await passkeySupported())) return;
      const ask = async () => {
        if (touched.current) return; // already signing in another way
        setPasskeyBusy(true);
        try { await done(await passkeySignIn({ auto: true })); } catch (e) {
          setPasskeyBusy(false);
          if (e?.name) setAutoNote(e.errorCode ? passkeyMessage(e) : `To use ${passkeyName()}, choose it below. Or sign in another way.`);
        }
      };
      if (document.hasFocus()) ask(); else { onFocus = ask; window.addEventListener('focus', ask, { once: true }); }
    };
    const t = setTimeout(start, 0);
    return () => { clearTimeout(t); if (onFocus) window.removeEventListener('focus', onFocus); };
  }, [cfg]); // eslint-disable-line react-hooks/exhaustive-deps
  const doneAfterOtp = async (r) => {
    const p = passkey && cfg?.passkeys ? await api('/auth/passkeys').catch(() => null) : null;
    await done(r, p?.available && !p.keys.some((k) => k.thisDevice));
  };

  // Back from Google / Microsoft / LinkedIn: signed in, waiting for the OTP, or an error to explain.
  const ssoHandled = useRef(false);
  const [newAccount, setNewAccount] = useState(null);
  const showSignup = async () => { const who = await api('/auth/social-signup'); if (who) setNewAccount(who); else throw new Error(SSO_ERRORS.expired); };
  useEffect(() => {
    const outcome = params.get('sso');
    const failed = params.get('ssoError');
    if (ssoHandled.current || (!outcome && !failed)) return;
    ssoHandled.current = true;
    if (failed) setError(SSO_ERRORS[failed] || 'We could not sign you in with that account. Please try again.');
    else if (outcome === 'signup') showSignup().catch((e) => setError(apiMessage(e)));
    else if (outcome === 'otp') api('/auth/challenge').then((c) => (c ? setOtpInfo(c) : setError(SSO_ERRORS.expired))).catch((e) => setError(apiMessage(e)));
    else done();
    const next = params.get('next');
    window.history.replaceState(null, '', next ? `/login?next=${encodeURIComponent(next)}` : '/login');
  }, [params]); // eslint-disable-line react-hooks/exhaustive-deps

  const loginPassword = async (e) => {
    e.preventDefault();
    if (!emailOk(email)) { setError('Enter a valid email address.'); return; }
    if (!password) { setError('Enter your password.'); return; }
    setError(''); setBusy(true);
    try {
      try { if (remember) localStorage.setItem(EMAIL_KEY, email.trim()); else localStorage.removeItem(EMAIL_KEY); } catch { /* storage blocked */ }
      const r = await api('/auth/login', { method: 'POST', body: { email: email.trim(), password } });
      if (r.requiresOtp) { setOtpInfo(r); setBusy(false); } else await done(r); // stay busy while redirecting
    } catch (err) { setError(apiMessage(err)); setFailures((n) => n + 1); setPassword(''); setBusy(false); }
  };

  const fb = cfg?.firebase;
  const [socialBusy, setSocialBusy] = useState(null);
  useEffect(() => { if (fb) loadFirebase(fb).catch(() => {}); }, [fb]);
  const loginSocial = async (k) => {
    setError(''); setSocialBusy(k);
    try {
      const r = await firebaseSignIn(fb, k, (idToken) => api('/auth/firebase', { method: 'POST', body: { idToken } }));
      if (r.needsSignup) await showSignup(); // no CRM account yet: say so, then ask for their details
      else if (r.requiresOtp) { setOtpInfo(r); setSocialBusy(null); } else await done(r); // stay busy while redirecting
    } catch (err) { setError(firebaseMessage(err)); setSocialBusy(null); }
  };

  const sendOtp = async (e) => {
    e.preventDefault();
    if (!mobileOk(mobile)) { setError('Enter your 10-digit mobile number.'); return; }
    setError(''); setBusy(true);
    try {
      const r = await api('/auth/otp/send', { method: 'POST', body: { mobile } });
      setOtpInfo({ ...r, reason: 'LOGIN_OTP' });
    } catch (err) { setError(apiMessage(err)); } finally { setBusy(false); }
  };

  if (otpInfo) {
    return (
      <AuthCard title="Enter verification code" description="We sent a one-time code by SMS.">
        <OtpStep info={otpInfo} onBack={() => setOtpInfo(null)} onDone={doneAfterOtp} />
      </AuthCard>
    );
  }

  const live = cfg?.socialProviders || [];
  const providers = fb ? fb.providers.filter((k) => SOCIAL[k]) : OFFERED.filter((k) => live.includes(k) || (SHOW_UNCONFIGURED && cfg));
  const usePasskey = Boolean(passkey && cfg?.passkeys);
  const switchMode = (m) => { setMode(m); setError(''); };

  return (
    <AuthCard
      title={mode === 'otp' ? 'Sign in with mobile' : 'Sign in'}
      description={mode === 'otp' ? "We'll text a one-time code to your registered number." : 'to open your RMW CRM workspace'}
      footer={<>New to the team? <Link href="/register" className="font-semibold text-primary hover:underline">Request an account</Link></>}
    >
      {signedOutReason
        ? <Notice tone="warning" className="mb-4">{signedOutReason} Sign in again to use the CRM on this device.</Notice>
        : params.get('next') && <Notice tone="info" className="mb-4">Your session ended. Sign in to continue where you left off.</Notice>}
      {newAccount && <NewAccountPopup who={newAccount} onCancel={() => { setNewAccount(null); setSocialBusy(null); }} />}
      <FormError message={error} />
      {autoNote && !error && <Notice tone="info" className="mb-4">{autoNote}</Notice>}
      {failures >= 2 && mode === 'password' && (
        <Notice tone="warning" className="mt-3">Having trouble? <Link href="/forgot-password" className="font-medium underline">Reset your password</Link>. Repeated failed attempts may lock the account for a while.</Notice>
      )}
      {mode === 'password' ? (
        <form onSubmit={loginPassword} className={error || failures >= 2 ? 'mt-5 space-y-5' : 'space-y-5'} noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="email" className="text-[13px] font-semibold text-slate-700">Work email</Label>
            <IconInput icon={Mail} id="email" type="email" autoComplete="username" placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus={!email} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password" className="text-[13px] font-semibold text-slate-700">Password</Label>
            <PasswordInput withIcon id="password" placeholder="Enter your password" value={password} onChange={(e) => { touched.current = true; setPassword(e.target.value); }} required autoFocus={Boolean(email)} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-[13.5px] text-slate-600">
              <Checkbox checked={remember} onCheckedChange={(v) => setRemember(!!v)} />Remember me
            </label>
            <Link href="/forgot-password" className="text-[13.5px] font-semibold text-primary hover:underline">Forgot password?</Link>
          </div>
          <Button type="submit" className="w-full" loading={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
        </form>
      ) : (
        <form onSubmit={sendOtp} className={error ? 'mt-5 space-y-5' : 'space-y-5'} noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="mobile" className="text-[13px] font-semibold text-slate-700">Registered mobile number</Label>
            <MobileInput id="mobile" value={mobile} onChange={setMobile} required autoFocus />
          </div>
          <Button type="submit" className="w-full" loading={busy}>{busy ? 'Sending code…' : 'Send code'}</Button>
        </form>
      )}

      {(otpEnabled || providers.length > 0 || usePasskey) && (
        <div className="mt-6">
          <p className="mb-2.5 text-[13.5px] font-semibold text-slate-600">Sign in using</p>
          {usePasskey && (
            <button type="button" onClick={loginPasskey} disabled={passkeyBusy} aria-busy={passkeyBusy} className="mb-2.5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-4 text-[13.5px] font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60">
              <Fingerprint className="h-[18px] w-[18px] text-brand" />{passkeyBusy ? 'Waiting for your device…' : passkey}
            </button>
          )}
          <div className={providers.length ? 'grid grid-cols-2 gap-2.5' : 'flex'}>
            {otpEnabled && (
              <button type="button" onClick={() => switchMode(mode === 'otp' ? 'password' : 'otp')} className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-tint px-4 text-[13.5px] font-semibold text-slate-700 hover:bg-tint-blue">
                {mode === 'otp' ? <><Mail className="h-4 w-4" />Email and password</> : <><Smartphone className="h-4 w-4" />Mobile OTP</>}
              </button>
            )}
            {providers.map((k) => {
              const look = 'inline-flex h-11 items-center justify-center gap-2 rounded-md border bg-white px-3.5 text-[13.5px] font-semibold';
              const on = `${look} border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60`;
              if (fb) return <button key={k} type="button" disabled={Boolean(socialBusy)} aria-busy={socialBusy === k} aria-label={`Sign in with ${SOCIAL[k].label}`} onClick={() => loginSocial(k)} className={on}>{SOCIAL[k].logo}{socialBusy === k ? 'Signing in…' : SOCIAL[k].label}</button>;
              if (live.includes(k)) return <a key={k} href={`/api/auth/sso/${k}/start${params.get('next') ? `?next=${encodeURIComponent(params.get('next'))}` : ''}`} aria-label={`Sign in with ${SOCIAL[k].label}`} className={on}>{SOCIAL[k].logo}{SOCIAL[k].label}</a>;
              return <button key={k} type="button" onClick={() => setNeedsKeys(k)} aria-label={`${SOCIAL[k].label} sign-in, not set up yet`} className={`${look} border-dashed border-slate-300 text-slate-500 hover:bg-slate-50`}><span className="opacity-60">{SOCIAL[k].logo}</span>{SOCIAL[k].label}</button>;
            })}
          </div>
          {needsKeys && <Notice tone="info" className="mt-3">{SOCIAL[needsKeys].label} sign-in isn&apos;t set up yet. Add FIREBASE_PROJECT_ID, FIREBASE_WEB_API_KEY and FIREBASE_LOGIN_PROVIDERS to backend/.env, run the database migrations and restart the backend. Only shown on local copies.</Notice>}
        </div>
      )}
    </AuthCard>
  );
}

export default function LoginPage() {
  return <Suspense><LoginInner /></Suspense>;
}
