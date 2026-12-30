'use client';
import { Moon, SunMedium } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useIsDark } from '@/lib/preferences';
import { switchTheme } from '@/lib/themeMotion';

/** Switches between light and dark. "Auto" (match the device) is under Appearance. */
export function ThemeToggle({ className, iconClass = 'h-[20px] w-[20px]' }) {
  const dark = useIsDark();
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  const Icon = dark ? SunMedium : Moon;
  return (
    <button type="button" onClick={(e) => switchTheme(dark ? 'light' : 'dark', e.currentTarget)} aria-label={label} title={label}
      className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-blue-500', className)}>
      <Icon className={iconClass} strokeWidth={1.9} />
    </button>
  );
}
