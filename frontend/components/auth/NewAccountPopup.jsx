'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const SECONDS = 4;
const SETUP = '/complete-profile';

/** The macOS activity spinner: twelve spokes fading round in steps. */
export function MacSpinner({ className = 'h-7 w-7' }) {
  return (
    <svg viewBox="0 0 24 24" className={`mac-spin ${className}`} aria-hidden>
      {Array.from({ length: 12 }, (_, i) => <rect key={i} x="11" y="1.5" width="2" height="6" rx="1" fill="currentColor" opacity={0.15 + (i / 11) * 0.85} transform={`rotate(${i * 30} 12 12)`} />)}
    </svg>
  );
}

/** Shown after Google etc. when no CRM account uses that email: says so, counts down, then opens account setup. */
export function NewAccountPopup({ who, onCancel }) {
  const router = useRouter();
  const [left, setLeft] = useState(SECONDS);
  const gone = useRef(false);
  const goRef = useRef(null);
  const go = () => { if (!gone.current) { gone.current = true; router.push(SETUP); } };
  useEffect(() => { router.prefetch(SETUP); }, [router]);
  useEffect(() => {
    if (left <= 0) { go(); return undefined; }
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [left]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Dialog open onOpenChange={(v) => { if (!v && !gone.current) onCancel(); }}>
      <DialogContent className="new-acct max-w-md bg-white" onInteractOutside={(e) => e.preventDefault()} onOpenAutoFocus={(e) => { e.preventDefault(); goRef.current?.focus(); }}>
        <DialogHeader className="pr-8 text-left">
          <DialogTitle className="text-[#18213d]">No account found</DialogTitle>
          <DialogDescription className="text-[14px] leading-relaxed">
            <span className="font-medium text-slate-900 [overflow-wrap:anywhere]">{who.email}</span> doesn&apos;t have a CRM account yet. You can set one up now with this {who.provider} account.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2.5 text-[13.5px] text-slate-600">
          <MacSpinner className="h-5 w-5 shrink-0 text-slate-500" />
          <span aria-hidden>{left > 0 ? <>Opening account setup in <span className="new-acct-num font-semibold tabular-nums text-slate-900">{left}</span></> : 'Opening account setup…'}</span>
          <span className="sr-only" role="status">Opening account setup in {SECONDS} seconds.</span>
        </div>
        <DialogFooter className="mt-1">
          <Button variant="outline" onClick={onCancel}>Use a different account</Button>
          <Button ref={goRef} className="new-acct-go" onClick={go}>Continue now</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
