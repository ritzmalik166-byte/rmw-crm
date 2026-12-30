'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { encode } from 'uqr';
import { Check, RotateCw, ShieldX } from 'lucide-react';
import { api, apiMessage } from '@/lib/api';
import { FormError } from '@/components/auth/AuthCard';

const POLL_MS = 3000;

function QrCode({ value }) {
  const { size, d } = useMemo(() => {
    const { data, size: n } = encode(value, { ecc: 'M', border: 0 });
    return { size: n, d: data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('') };
  }, [value]);
  return <svg viewBox={`-2 -2 ${size + 4} ${size + 4}`} className="h-full w-full" shapeRendering="crispEdges" role="img" aria-label="Sign-in QR code"><path d={d} fill="#18213d" /></svg>;
}

/** Computer side of smart sign-in: shows the QR code and number, and signs in once the phone approves. */
export function SmartSignIn({ onDone, onBack }) {
  const [req, setReq] = useState(null);
  const [state, setState] = useState('loading'); // loading | waiting | expired | denied | done | error
  const [left, setLeft] = useState(0);
  const [error, setError] = useState('');
  const started = useRef(false);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  const start = useCallback(async () => {
    setState('loading'); setError('');
    try {
      const r = await api('/auth/qr/start', { method: 'POST' });
      setReq({ ...r, endsAt: Date.now() + r.expiresIn * 1000, url: `${window.location.origin}/approve-login#${r.token}` });
      setLeft(r.expiresIn); setState('waiting');
    } catch (e) { setError(apiMessage(e)); setState('error'); }
  }, []);
  useEffect(() => { if (!started.current) { started.current = true; start(); } }, [start]);

  useEffect(() => {
    if (state !== 'waiting') return undefined;
    let stop = false;
    let timer;
    const clock = setInterval(() => {
      const s = Math.max(0, Math.round((req.endsAt - Date.now()) / 1000));
      setLeft(s);
      if (!s) setState((v) => (v === 'waiting' ? 'expired' : v));
    }, 1000);
    const poll = async () => {
      try {
        const r = await api('/auth/qr/poll', { method: 'POST' });
        if (stop && r.status !== 'SIGNED_IN') return;
        if (r.status === 'SIGNED_IN') { setState('done'); doneRef.current(r); return; }
        if (r.status === 'DENIED') { setState('denied'); return; }
        if (r.status === 'EXPIRED') { setState('expired'); return; }
      } catch (e) { if (e.status && e.status !== 429 && e.status < 500) { setError(apiMessage(e)); setState('error'); return; } }
      if (!stop) timer = setTimeout(poll, POLL_MS);
    };
    timer = setTimeout(poll, POLL_MS);
    return () => { stop = true; clearInterval(clock); clearTimeout(timer); };
  }, [state, req]);

  const local = typeof window !== 'undefined' && /^(localhost|127\.)/.test(window.location.hostname);
  const over = state !== 'waiting' && state !== 'loading';
  return (
    <div className="text-center">
      <FormError message={error} />
      <div className="relative mx-auto mt-1 h-[212px] w-[212px] overflow-hidden rounded-2xl border-[3px] border-[#1b2547] bg-white p-1.5">
        {req && <QrCode value={req.url} />}
        {state === 'waiting' && <span aria-hidden className="qr-scan absolute inset-x-3 h-[2px] rounded-full bg-[#e5a53c] shadow-[0_0_10px_2px_rgb(229_165_60/0.5)]" />}
        {state === 'loading' && <span className="absolute inset-0 m-auto h-9 w-9 animate-spin rounded-full border-[3px] border-blue-100 border-t-blue-600" />}
        {over && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-white/95 p-4" role="status">
            {state === 'done' ? <><span className="crm-pop flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500 text-white"><Check className="h-6 w-6" /></span><p className="text-[13.5px] font-semibold">Approved, signing in…</p></> : (
              <>
                {state === 'denied' && <ShieldX className="h-8 w-8 text-red-500" />}
                <p className="text-[13.5px] font-semibold">{state === 'denied' ? 'Request declined' : state === 'expired' ? 'Code expired' : 'Could not load the code'}</p>
                <button type="button" onClick={start} className="inline-flex items-center gap-1.5 rounded-lg bg-[#2464d4] px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-[#1c54b8]"><RotateCw className="h-3.5 w-3.5" />New code</button>
              </>
            )}
          </div>
        )}
      </div>
      {state === 'waiting' && (
        <div className="mt-4">
          <p className="text-[13px] text-slate-500">Type this number on your phone</p>
          <p className="mt-0.5 text-[34px] font-semibold leading-none tracking-[0.12em] tabular-nums">{req.matchCode}</p>
          <p className="mt-2 text-[12px] tabular-nums text-slate-400">Expires in {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</p>
          {local && <p className="mx-auto mt-2 max-w-[300px] text-[12px] text-amber-700">You are on localhost, which a phone cannot open. Test this on the live address.</p>}
        </div>
      )}
      <button type="button" onClick={onBack} className="mt-5 text-[14px] font-semibold text-[#2464d4] hover:underline">Sign in with email or mobile instead</button>
    </div>
  );
}

/** Right-hand panel while the QR code is showing. */
export const SmartSteps = () => (
  <div className="w-full">
    <h2 className="text-[16px] font-semibold">How to sign in with your phone</h2>
    <ol className="mt-5 space-y-4 text-[13.5px] leading-relaxed text-slate-600">
      {['Use a phone where you are already signed in to RMW CRM.', 'Open the camera and scan the code.', 'Check the computer shown, then type the number to approve.'].map((t, i) => (
        <li key={t} className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1b2547] text-[12px] font-semibold text-white">{i + 1}</span>{t}</li>
      ))}
    </ol>
    <p className="mt-6 rounded-lg bg-amber-50 px-3.5 py-3 text-[12.5px] leading-relaxed text-amber-900">Only approve a computer you are using yourself. Never scan a code someone sends you.</p>
  </div>
);
