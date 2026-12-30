'use client';
import { useState } from 'react';
import { cn } from '@/lib/utils';

const SCREENS = [
  ['dash', 'Dashboard', 'Overdue follow-ups, unassigned leads and where enquiries come from, as soon as you sign in.'],
  ['leads', 'All leads', 'Every business in one list. Filter by status, owner or date, and see which leads may be duplicates.'],
  ['meta', 'Meta leads', 'Facebook and Instagram leads by Page, form, campaign and ad, with a count beside each form.'],
  ['follow', 'Follow-ups', 'Calls and visits due today. Late ones turn red, and a reminder comes 30 minutes before.'],
];

/** Real CRM screens, filled with sample leads. */
export function ScreenTour() {
  const [on, setOn] = useState('dash');
  return (
    <div className="grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-10">
      <div className="flex gap-2 max-lg:-mx-5 max-lg:overflow-x-auto max-lg:px-5 max-lg:pb-1 lg:flex-col">
        {SCREENS.map(([key, name, text]) => (
          <button key={key} type="button" aria-pressed={on === key} onClick={() => setOn(key)} className={cn('shrink-0 rounded-lg px-4 py-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#2464d4] lg:py-4', on === key ? 'bg-tint-blue' : 'hover:bg-tint-soft')}>
            <span className={cn('block whitespace-nowrap text-[15px] font-semibold lg:text-[17px]', on === key && 'text-brand-deep')}>{name}</span>
            <span className="mt-1 hidden text-[14px] leading-relaxed text-soft lg:block">{text}</span>
          </button>
        ))}
      </div>
      <p className="text-[15px] leading-relaxed text-soft lg:hidden">{SCREENS.find(([k]) => k === on)[2]}</p>
      <div className="relative aspect-[16/10] overflow-hidden rounded-xl border border-line-2 bg-tint shadow-[0_24px_50px_-34px_rgb(27_37_71/0.5)]">
        {/* Both themes load up front, so switching never shows an empty frame. */}
        {['', '-dark'].map((theme) => (
          <div key={theme} className={theme ? 'hidden dark:block' : 'dark:hidden'}>
            {SCREENS.map(([key, name]) => <img key={key} src={`/site/${key}${theme}.webp`} fetchPriority="low" alt={on === key ? `${name} screen in RMW CRM with sample leads` : ''} aria-hidden={on !== key} className={cn('absolute inset-0 h-full w-full object-cover object-left-top transition-opacity duration-300', on === key ? 'opacity-100' : 'opacity-0')} />)}
          </div>
        ))}
      </div>
    </div>
  );
}
