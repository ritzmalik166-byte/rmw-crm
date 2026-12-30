'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Laptop, MapPin, ShieldX } from 'lucide-react';
import { api, apiMessage } from '@/lib/api';
import { passkeyApproval, passkeyMessage } from '@/lib/passkey';
import { useAuth } from '@/providers/AuthProvider';
import { AuthCard, FormError, Notice } from '@/components/auth/AuthCard';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/feedback';

const KEY = 'crm:approveToken';

/** Phone side of smart sign-in, opened by scanning the QR code. The token is in the #fragment, so it never reaches server logs. */
export default function ApproveLoginPage() {
  const router = useRouter();
  const { me, loading } = useAuth();
  const [token, setToken] = useState(undefined);
  const [info, setInfo] = useState(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState('');

  useEffect(() => {
    const hash = window.location.hash.slice(1);
    try {
      // Kept for this tab only, in case the phone has to sign in first.
      if (hash) { sessionStorage.setItem(KEY, hash); window.history.replaceState(null, '', window.location.pathname); }
      setToken(hash || sessionStorage.getItem(KEY) || '');
    } catch { setToken(hash); }
  }, []);
  useEffect(() => { if (!loading && !me && token !== undefined) router.replace('/login?next=/approve-login'); }, [loading, me, token, router]);
  useEffect(() => {
    if (!me || token === undefined) return;
    if (!token) { setError('Scan the code on your computer to start.'); return; }
    api('/auth/qr/info', { method: 'POST', body: { token } }).then(setInfo).catch((e) => setError(apiMessage(e)));
  }, [me, token]);

  const decide = async (approve) => {
    setBusy(approve ? 'yes' : 'no'); setError('');
    let passkey;
    if (approve && info.passkeyRequired) {
      // Cancelling the face / fingerprint prompt keeps the request open, so it can be tried again.
      try { passkey = await passkeyApproval(); } catch (e) { setError(passkeyMessage(e)); setBusy(''); return; }
    }
    try {
      await api('/auth/qr/decide', { method: 'POST', body: { token, approve, ...(approve ? { code, passkey } : {}) } });
      setResult(approve ? 'approved' : 'denied');
    } catch (e) { setError(apiMessage(e)); setInfo(null); } finally {
      setBusy('');
      try { sessionStorage.removeItem(KEY); } catch { /* storage blocked */ }
    }
  };

  if (result) {
    const good = result === 'approved';
    return (
      <AuthCard solo title={good ? 'Computer signed in' : 'Request declined'} description={good ? 'You can go back to your computer now.' : 'That computer was not signed in. If you did not start this, change your password.'}>
        {good ? <CheckCircle2 className="crm-pop h-14 w-14 text-emerald-500" /> : <ShieldX className="h-14 w-14 text-red-500" />}
        <Link href={good ? '/crm/dashboard' : '/crm/settings'} className="mt-6 inline-block text-[14px] font-semibold text-primary hover:underline">{good ? 'Open the CRM here' : 'Open account settings'}</Link>
      </AuthCard>
    );
  }
  return (
    <AuthCard solo title="Sign in on a computer?" description={me ? `It will be signed in as ${me.user.full_name}.` : 'Checking your account…'}>
      <FormError message={error} />
      {!info && !error && <Skeleton className="h-32" />}
      {info && (
        <form onSubmit={(e) => { e.preventDefault(); decide(true); }} className="space-y-5">
          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-[13.5px]">
            <p className="flex items-center gap-2.5 font-semibold"><Laptop className="h-5 w-5 text-slate-500" />{info.browser} on {info.os}</p>
            <p className="flex items-center gap-2.5 text-slate-600"><MapPin className="h-5 w-5 text-slate-500" />IP {info.ip || 'unknown'}{info.sameNetwork ? ' · same network as this phone' : ''}</p>
          </div>
          {!info.sameNetwork && <Notice tone="warning">This computer is on a different network from your phone. Approve only if it is in front of you.</Notice>}
          {info.signsOutThisDevice && <Notice>Your plan allows one device at a time, so this phone will be signed out.</Notice>}
          <label className="block text-[13.5px] font-semibold" htmlFor="match">Number shown on the computer
            <input id="match" inputMode="numeric" autoComplete="off" maxLength={2} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="00" className="mt-2 block w-full rounded-lg border px-3 text-center text-[24px] font-semibold tracking-[0.3em]" />
          </label>
          <Button type="submit" className="w-full" loading={busy === 'yes'} disabled={code.length < 2 || Boolean(busy)}>{info.passkeyRequired ? 'Confirm and sign in' : 'Yes, sign in'}</Button>
          <Button type="button" variant="outline" className="w-full" loading={busy === 'no'} disabled={Boolean(busy)} onClick={() => decide(false)}>No, this is not me</Button>
        </form>
      )}
    </AuthCard>
  );
}
