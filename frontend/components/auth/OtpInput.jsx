'use client';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * One-time-code boxes. A single real <input> sits invisibly over the boxes, so typing, backspace, paste and the
 * phone's SMS autofill (autocomplete="one-time-code") all behave natively; the boxes only draw its value.
 * Motion: the active box glows with a blinking caret, each digit pops in, the row shakes on `error`
 * (change `errorKey` to replay it), and turns green while `success` is true.
 */
export function OtpInput({ id, value, onChange, length = 6, autoFocus, disabled, error = false, errorKey, success = false }) {
  const ref = useRef(null);
  const [focused, setFocused] = useState(false);
  const active = Math.min(value.length, length - 1);
  // Back in the field after a failed attempt re-enables it, so the next code can be typed straight away.
  useEffect(() => { if (!disabled && autoFocus) ref.current?.focus(); }, [disabled, autoFocus]);

  return (
    <div key={errorKey} className={cn('otp-row relative', error && 'otp-shake')} onClick={() => ref.current?.focus()}>
      <input
        ref={ref} id={id} value={value} disabled={disabled} autoFocus={autoFocus}
        inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={length} aria-label={`${length}-digit verification code`}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, length))}
        onFocus={(e) => { setFocused(true); const el = e.target; requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length)); }}
        onBlur={() => setFocused(false)}
        className="absolute inset-0 z-10 !h-full !min-h-0 w-full cursor-text opacity-0 [font-size:16px]"
      />
      <div className="flex justify-between gap-2 sm:gap-2.5" aria-hidden>
        {Array.from({ length }, (_, i) => {
          const ch = value[i];
          const isActive = focused && !disabled && i === active;
          return (
            <div key={i}
              className={cn('otp-box relative flex aspect-[5/6] flex-1 items-center justify-center rounded-[10px] border bg-white text-[22px] font-semibold tabular-nums text-zinc-900',
                success ? 'otp-ok border-emerald-400 bg-emerald-50 text-emerald-700'
                  : error ? 'border-red-300 bg-red-50/60'
                  : isActive ? 'otp-active border-blue-500'
                  : ch ? 'border-zinc-300' : 'border-zinc-200',
                disabled && !success && 'opacity-60')}
              style={success ? { transitionDelay: `${i * 45}ms` } : undefined}>
              {ch ? <span key={ch + i} className="otp-digit">{ch}</span> : isActive && value.length < length && <span className="otp-caret" />}
            </div>
          );
        })}
      </div>
    </div>
  );
}
