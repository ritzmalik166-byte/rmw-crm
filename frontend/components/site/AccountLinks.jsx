'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

const BASE = 'inline-flex items-center justify-center whitespace-nowrap rounded-lg font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#2464d4] focus-visible:ring-offset-2';
const LOOK = {
  header: { size: 'h-10 px-3.5 text-[14px] sm:px-4', signIn: 'text-ink hover:bg-tint', create: 'bg-[#2464d4] text-white hover:bg-[#1c54b8]' },
  page: { size: 'h-12 px-6 text-[15.5px]', signIn: 'bg-[#2464d4] text-white hover:bg-[#1c54b8]', create: 'border border-line-3 bg-white text-ink hover:border-[#2464d4] hover:text-brand-deep' },
};

/** Sign in / Create account. Someone already signed in gets one button to the CRM instead. */
export function AccountLinks({ look = 'page', className }) {
  const { data: me } = useQuery({ queryKey: ['site-me'], queryFn: () => api('/auth/me').catch(() => null), staleTime: 60_000, retry: false });
  const s = LOOK[look];
  return (
    <div className={cn('flex items-center', look === 'header' ? 'gap-1.5' : 'flex-wrap gap-3', className)}>
      {me ? <Link href="/crm/dashboard" className={cn(BASE, s.size, look === 'header' ? s.create : s.signIn)}>Open CRM</Link> : (
        <>
          <Link href="/login" className={cn(BASE, s.size, s.signIn)}>Sign in</Link>
          <Link href="/register" className={cn(BASE, s.size, s.create)}>Create account</Link>
        </>
      )}
    </div>
  );
}
