'use client';
import { Logo } from '@/components/ui/logo';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, Eye, EyeOff, WifiOff, Check, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';

/* The four group businesses whose leads live in this CRM. */
const BRANDS = [
  { mark: '/mpf-mark.png', name: 'My Property Fact', note: 'Real estate enquiries' },
  { mark: '/rmw-mark.png', name: 'Ritz Media World', note: 'Media & advertising' },
  { mark: '/ct-mark.png', name: 'Contenaissance', note: 'Content services' },
  { mark: '/ctmpl-mark.png', name: 'Creative Thinks Media', note: 'Creative & digital' },
];

/** Current date and time in IST, updated every 30s. Rendered client-side only to avoid hydration mismatches. */
function IstClock() {
  const [now, setNow] = useState(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  if (!now) return <span className="invisible">—</span>;
  const fmt = (o) => now.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', ...o });
  return <span>{fmt({ weekday: 'long', day: 'numeric', month: 'long' })} · {fmt({ hour: 'numeric', minute: '2-digit' })} IST</span>;
}

/** Shows a banner while the browser is offline, so a failed sign-in isn't blamed on the password. */
function OfflineNotice() {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => { window.removeEventListener('online', sync); window.removeEventListener('offline', sync); };
  }, []);
  if (!offline) return null;
  return <Notice tone="warning" icon={WifiOff} className="mb-4">You&apos;re offline. Check your internet connection and try again.</Notice>;
}

/* ── Right-hand panel: three short tips with small line drawings ── */
const art = { fill: 'none', stroke: '#2464d4', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' };
const Blob = () => <path d="M120 12c48-4 88 26 90 72 2 40-22 50-28 78-6 26-48 32-82 24-40-8-76-26-80-70C16 66 66 16 120 12Z" fill="var(--art-blob)" />;
const Spark = ({ x, y }) => <path d={`M${x} ${y - 5}v10M${x - 5} ${y}h10`} stroke="#e5a53c" strokeWidth="1.8" strokeLinecap="round" />;

const SLIDES = [
  { key: 'live', title: 'Leads arrive live', text: 'Meta, website and client enquiries land in one place, the moment they come in.',
    svg: <><Blob /><g {...art}><rect x="52" y="52" width="136" height="92" rx="8" fill="var(--surface)" /><path d="M52 72h136M62 62h.01M70 62h.01M78 62h.01" /><path d="M66 128V108M86 128V96M106 128v-26M126 128V88" strokeWidth="9" stroke="#2464d4" strokeLinecap="butt" /><path d="M146 88h30M146 100h22M146 112h28" stroke="#a9c4f0" /></g><g className="auth-float"><rect x="136" y="122" width="78" height="34" rx="8" fill="#1b2547" /><circle cx="152" cy="139" r="7" fill="#e5a53c" /><path d="M166 135h36M166 144h24" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" /></g><Spark x={40} y={48} /><Spark x={204} y={60} /></> },
  { key: 'safe', title: 'Every new device is checked', text: 'Signing in somewhere new always needs a code sent to your registered mobile.',
    svg: <><Blob /><g {...art}><rect x="84" y="34" width="72" height="134" rx="12" fill="var(--surface)" /><path d="M112 44h16" /></g><g className="auth-float"><path d="M120 70l26 9v19c0 17-11 27-26 33-15-6-26-16-26-33V79l26-9Z" fill="#2464d4" /><path d="m109 100 8 8 15-16" fill="none" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" /></g><g fill="var(--surface)" stroke="#e5a53c" strokeWidth="1.8"><rect x="94" y="142" width="11" height="14" rx="3" /><rect x="108" y="142" width="11" height="14" rx="3" /><rect x="122" y="142" width="11" height="14" rx="3" /><rect x="136" y="142" width="11" height="14" rx="3" /></g><Spark x={58} y={70} /><Spark x={186} y={118} /></> },
  { key: 'team', title: 'One workspace, four businesses', text: 'My Property Fact, Ritz Media World, Contenaissance and Creative Thinks Media.', brands: true,
    svg: <><Blob /><g stroke="#a9c4f0" strokeWidth="1.6"><path d="M120 100 72 62M120 100l50-36M120 100l-46 42M120 100l48 42" /></g><circle cx="120" cy="100" r="25" fill="#1b2547" /><path d="M110 107c0-6 4-9 10-9s10 3 10 9M120 94a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z" fill="none" stroke="#e5a53c" strokeWidth="2.4" strokeLinecap="round" />{[[68, 58], [174, 60], [70, 146], [172, 146]].map(([x, y]) => <g key={x + y} className="auth-float"><circle cx={x} cy={y} r="18" fill="var(--surface)" stroke="#2464d4" strokeWidth="1.6" /></g>)}</> },
];

function Tips() {
  const [i, setI] = useState(0);
  const [hold, setHold] = useState(false);
  useEffect(() => {
    if (hold || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const t = setTimeout(() => setI((v) => (v + 1) % SLIDES.length), 5500);
    return () => clearTimeout(t);
  }, [i, hold]);
  const s = SLIDES[i];
  return (
    <div className="flex w-full flex-col items-center text-center" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
      <div key={s.key} className="auth-slide flex flex-col items-center">
        <div className="relative w-[240px]">
          <svg viewBox="0 0 240 200" className="w-full overflow-visible" aria-hidden>{s.svg}</svg>
          {s.brands && BRANDS.map((b, n) => <img key={b.name} src={b.mark} alt="" className="auth-float absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 object-contain" style={{ left: `${[28.3, 72.5, 29.2, 71.7][n]}%`, top: `${[29, 30, 73, 73][n]}%`, animation: 'none' }} />)}
        </div>
        <h2 className="mt-5 text-[16.5px] font-semibold">{s.title}</h2>
        <p className="mt-2 min-h-[44px] max-w-[290px] text-[13.5px] leading-relaxed text-slate-500">{s.text}</p>
      </div>
      <div className="mt-6 flex gap-1.5">
        {SLIDES.map((x, n) => <button key={x.key} type="button" onClick={() => setI(n)} aria-label={`Show tip ${n + 1}: ${x.title}`} aria-current={n === i} className="flex h-6 items-center px-0.5"><span className={cn('block h-1.5 rounded-full transition-[width,background-color] duration-300', n === i ? 'w-6 bg-[#2464d4]' : 'w-1.5 bg-slate-300')} /></button>)}
      </div>
    </div>
  );
}

/** Page background: large pale facets, echoing the shutter blades in the RMW logo. */
export const Facets = () => (
  <svg className="auth-facets" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden>
    <path d="M0 0h560L250 360 0 180Z" fill="#e9edf5" /><path d="M560 0h470L620 420 250 360Z" fill="#f6f8fb" /><path d="M1030 0h410v300L980 520 620 420Z" fill="#eaeef6" />
    <path d="M0 180l250 180-60 330L0 900Z" fill="#f7f9fc" /><path d="M250 360l370 60-90 480H0l190-210Z" fill="#edf1f7" /><path d="M620 420l360 100 90 380H530Z" fill="#f8fafc" /><path d="M980 520l460-220v600h-370Z" fill="#e6ebf4" />
    <path d="M1440 640v260h-210Z" fill="#e5a53c" opacity=".16" /><path d="M0 0h150L0 110Z" fill="#1b2547" opacity=".07" />
  </svg>
);

/**
 * Sign-in layout: one centred card, form on the left and a side panel on the right (tips by default, `aside` to replace it).
 * `badge` sits beside the logo. `solo` (phone approval) shows the form only.
 * `rail` (register) switches to a landscape card: logo, title and the rail's content on the left, the form on the right.
 */
export function AuthCard({ title, description, children, footer, solo = false, badge, aside, rail }) {
  return (
    <div className="auth-v3 relative flex min-h-[calc(100dvh/var(--zoom,1))] flex-col overflow-x-clip">
      <Facets />
      <main className="relative flex flex-1 items-center justify-center px-4 pb-6 pt-[calc(env(safe-area-inset-top)+24px)] sm:px-6">
        <div className={cn('auth-card grid w-full overflow-hidden rounded-xl', rail ? 'max-w-[640px] lg:max-w-[1240px] lg:grid-cols-[288px_minmax(0,1fr)]' : solo ? 'max-w-[440px]' : 'max-w-[460px] lg:max-w-[1000px] lg:grid-cols-[1.12fr_1fr]')}>
          {rail && (
            <div className="auth-rail flex min-w-0 flex-col px-6 pt-8 sm:px-10 lg:px-8 lg:py-9">
              <Link href="/" className="inline-block w-fit" title="About RMW CRM"><Logo /></Link>
              <h1 className="mt-6 text-[24px] font-semibold leading-tight tracking-[-0.02em]">{title}</h1>
              {description && <p className="mt-2 text-[14px] leading-relaxed text-slate-500">{description}</p>}
              <div className="mt-7 hidden flex-1 flex-col lg:flex">{rail}</div>
              {footer && <div className="mt-7 hidden text-[13.5px] text-slate-500 lg:block">{footer}</div>}
            </div>
          )}
          <div className={cn('min-w-0 px-6', rail ? 'pb-8 sm:px-10 lg:px-9 lg:py-8' : 'py-8 sm:px-11 sm:py-10')}>
            {!rail && <>
              <header className="flex min-h-[44px] items-center justify-between gap-3">
                <Link href="/" className="inline-block w-fit" title="About RMW CRM"><Logo /></Link>
                {badge}
              </header>
              <h1 className="mt-7 text-[24px] font-semibold tracking-[-0.02em]">{title}</h1>
              {description && <p className="mt-1 text-[14.5px] leading-relaxed text-slate-500">{description}</p>}
            </>}
            <div className={cn('auth-form [&_button[type=submit]]:h-12 [&_button[type=submit]]:w-full [&_button[type=submit]]:text-[15px] [&_button[type=submit]]:font-semibold [&_input:not([type=checkbox]):not([type=radio])]:h-12 [&_input]:text-[16px] [&_select]:h-12 [&_button[role=combobox]]:h-12 [&_button[role=combobox]]:rounded-md [&_button[role=combobox]]:px-3 [&_button[role=combobox]]:text-[14px] sm:[&_input]:text-[14.5px]', rail ? 'mt-7 lg:mt-0' : 'mt-6')}>
              <OfflineNotice />
              {children}
            </div>
            {footer && <div className={cn('mt-7 text-[13.5px] text-slate-500', rail && 'lg:hidden')}>{footer}</div>}
          </div>
          {!solo && !rail && <aside className="hidden min-w-0 items-center border-l border-slate-200/80 px-10 py-10 lg:flex">{aside || <Tips />}</aside>}
        </div>
      </main>
      <footer className="relative flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-6 pb-[calc(env(safe-area-inset-bottom)+20px)] text-[12.5px] text-slate-500">
        <span>© {new Date().getFullYear()} Ritz Media World · Authorised staff only</span>
        <span className="tabular-nums"><IstClock /></span>
      </footer>
    </div>
  );
}

const TONES = {
  error: { cls: 'border-red-200 bg-red-50 text-red-800', icon: AlertCircle },
  warning: { cls: 'border-amber-200 bg-amber-50 text-amber-900', icon: AlertCircle },
  info: { cls: 'border-sky-200 bg-sky-50 text-sky-900', icon: Info },
  success: { cls: 'border-emerald-200 bg-emerald-50 text-emerald-900', icon: CheckCircle2 },
};

export function Notice({ tone = 'info', icon, children, className }) {
  const t = TONES[tone];
  const Icon = icon || t.icon;
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cn('flex items-start gap-2 rounded-lg border px-3 py-2.5 text-[13px] leading-snug', t.cls, className)}>
      <Icon className="mt-px h-4 w-4 shrink-0" aria-hidden /><div className="min-w-0">{children}</div>
    </div>
  );
}

export function FormError({ message }) {
  if (!message) return null;
  return <Notice tone="error">{message}</Notice>;
}

/** Password input with show/hide and a Caps Lock warning. */
export function PasswordInput({ id, value, onChange, autoComplete = 'current-password', className, withIcon = false, ...rest }) {
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const checkCaps = (e) => setCaps(Boolean(e.getModifierState?.('CapsLock')));
  return (
    <div>
      <div className="relative">
        {withIcon && <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />}
        <input
          id={id} type={show ? 'text' : 'password'} value={value} onChange={onChange} autoComplete={autoComplete}
          onKeyDown={checkCaps} onKeyUp={checkCaps} onBlur={() => setCaps(false)}
          className={cn('flex h-10 w-full rounded-lg border border-slate-200 bg-white/80 px-3 pr-11 text-sm transition-colors hover:border-slate-400 placeholder:text-slate-400 focus-visible:outline-none', withIcon && 'pl-10', className)}
          {...rest}
        />
        <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-500 hover:text-slate-800">
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {caps && <p className="mt-1.5 text-[12px] font-medium text-amber-700">Caps Lock is on.</p>}
    </div>
  );
}

/** Same rules as the API (validatePasswordStrength). */
export const PASSWORD_RULES = [
  ['At least 10 characters', (p) => p.length >= 10],
  ['An upper-case letter', (p) => /[A-Z]/.test(p)],
  ['A lower-case letter', (p) => /[a-z]/.test(p)],
  ['A number', (p) => /\d/.test(p)],
];
export const passwordOk = (p) => p.length <= 128 && PASSWORD_RULES.every(([, test]) => test(p));

export function PasswordChecklist({ password }) {
  return (
    <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[12px]" aria-label="Password requirements">
      {PASSWORD_RULES.map(([label, test]) => {
        const met = test(password);
        return (
          <li key={label} className={cn('flex items-center gap-1.5', met ? 'text-emerald-700' : 'text-slate-500')}>
            {met ? <Check className="h-3.5 w-3.5" aria-hidden /> : <span className="mx-[3px] h-2 w-2 rounded-full border border-slate-400" aria-hidden />}
            {label}<span className="sr-only">{met ? ' (done)' : ' (missing)'}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Indian mobile input with a fixed +91 prefix; keeps digits only. */
export function MobileInput({ id, value, onChange, ...rest }) {
  return (
    <div className="flex">
      <span className="inline-flex items-center rounded-l-lg border border-r-0 border-slate-300 bg-slate-50 px-3 text-[14px] font-medium text-slate-600">+91</span>
      <input
        id={id} type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} placeholder="10-digit number"
        value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 10))}
        className="flex h-10 w-full min-w-0 rounded-r-lg border border-slate-200 bg-white/80 px-3 text-sm tabular-nums tracking-wide transition-colors placeholder:tracking-normal placeholder:text-slate-400 hover:border-slate-400 focus-visible:outline-none"
        {...rest}
      />
    </div>
  );
}
/** Text/email input with a leading icon, styled to match PasswordInput. */
export function IconInput({ icon: Icon, className, ...rest }) {
  return (
    <div className="relative">
      <Icon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
      <input
        className={cn('flex h-10 w-full rounded-lg border border-slate-200 bg-white/80 pl-10 pr-3 text-sm transition-colors placeholder:text-slate-400 hover:border-slate-400 focus-visible:outline-none', className)}
        {...rest}
      />
    </div>
  );
}

export const mobileOk = (m) => /^[6-9]\d{9}$/.test(m);
export const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());
