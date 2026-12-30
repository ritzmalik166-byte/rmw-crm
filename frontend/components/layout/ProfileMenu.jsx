'use client';
import Link from 'next/link';
import { LogOut, Palette, Settings, ShieldCheck, Sparkles } from 'lucide-react';
import { DropdownMenuContent, DropdownMenuItem } from '@/components/ui/controls';
import { UserAvatar } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';

const ROW = 'gap-3 rounded-md px-2.5 py-2.5 text-[13.5px] text-[#2b3553] focus:bg-[#eef2f9] focus:text-[#18213d] lg:px-2.5 lg:py-2 [&>svg]:text-[#66718f]';

/** Profile dropdown for 3.0. The 2.0 one stays in AppShell. */
export function ProfileMenu({ me, role, connected, version, unseenUpdate, navigate, onAppearance, onWhatsNew, onLogout }) {
  return (
    <DropdownMenuContent align="end" sideOffset={8} onCloseAutoFocus={(e) => e.preventDefault()} className="w-[272px] p-0">
      <div className="flex items-center gap-3 px-4 py-3.5">
        <UserAvatar src={me?.user?.avatar} name={me?.user?.full_name} className="h-10 w-10 shrink-0" />
        <div className="min-w-0 flex-1 leading-snug">
          <p className="truncate text-[14px] font-semibold text-[#18213d]">{me?.user?.full_name}</p>
          <p className="truncate text-[12px] text-[#56617d]" title={me?.user?.email}>{me?.user?.email}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-[12px] text-[#56617d]">
            <span className="truncate">{role}</span><span aria-hidden>·</span>
            <span aria-hidden className={cn('h-1.5 w-1.5 shrink-0 rounded-full', connected ? 'bg-emerald-500' : 'bg-amber-500')} />
            <span className="shrink-0">{connected ? 'Online' : 'Reconnecting'}</span>
          </p>
        </div>
      </div>
      <div className="border-t border-[#e3e8f1] p-1.5">
        <DropdownMenuItem asChild className={ROW}><Link href="/crm/settings" onClick={navigate('/crm/settings')}><Settings />Account settings</Link></DropdownMenuItem>
        <DropdownMenuItem asChild className={ROW}><Link href="/crm/settings/security" onClick={navigate('/crm/settings/security')}><ShieldCheck />Security &amp; devices</Link></DropdownMenuItem>
        <DropdownMenuItem onSelect={onAppearance} className={ROW}><Palette />Appearance</DropdownMenuItem>
        <DropdownMenuItem onSelect={onWhatsNew} className={ROW}>
          <Sparkles /><span className="flex-1">What&apos;s new</span>
          {unseenUpdate && <span className="rounded bg-blue-50 px-1.5 text-[11px] font-medium leading-5 text-blue-700">New</span>}
          <span className="text-[12px] text-[#66718f]">{version}</span>
        </DropdownMenuItem>
      </div>
      <div className="border-t border-[#e3e8f1] p-1.5">
        <DropdownMenuItem onSelect={onLogout} className={cn(ROW, 'text-red-600 focus:bg-red-50 focus:text-red-700 [&>svg]:text-red-600')}><LogOut />Log out</DropdownMenuItem>
      </div>
    </DropdownMenuContent>
  );
}
