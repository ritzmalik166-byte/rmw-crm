'use client';
import { useState } from 'react';
import { Bot, CalendarClock, Check, Pause, Play, UserRound } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTicker } from '@/components/site/useTicker';
import { InstagramLogo } from '@/components/integrations/BrandLogos';

const STEPS = [
  ['10:02 am', 'Kavita fills in a form on Instagram', 'The lead is in the CRM moments later, with the ad and form it came from.'],
  ['10:02 am', 'Riya becomes the owner', 'Leads can be shared out in turn or assigned by a manager. Riya gets an alert straight away.'],
  ['10:07 am', 'The AI agent makes the first call', 'If you switch it on, it asks your questions and saves the answers on the lead.'],
  ['11:30 am', 'Riya sets a site visit', 'The CRM reminds Riya before it is due. If it is missed, it turns red until someone acts on it.'],
  ['Saturday', 'Kavita books the flat', 'The lead is marked Converted, and the dashboard credits the Instagram ad that started it.'],
];
const STATUS = [['New', '#2464d4'], ['New', '#2464d4'], ['Interested', '#7c3aed'], ['Site visit', '#c2780c'], ['Converted', '#15803d']];

const Row = ({ on, old, icon, children }) => (
  <div className={cn('story-row', on && 'is-on', old && 'is-old')} aria-hidden={!on}><div className="min-h-0 overflow-hidden"><div className="flex items-start gap-3 border-t border-line py-3 text-[14px] leading-snug"><span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center text-mid">{icon}</span><div className="min-w-0 flex-1">{children}</div></div></div></div>
);

/** One lead's record fills in step by step. It plays by itself; choosing a step stops it there. */
export function LeadStory() {
  const [at, setAt] = useState(0);
  const { ref, paused, toggle, pause } = useTicker(() => setAt((i) => (i + 1) % STEPS.length), 3400);
  const [status, color] = STATUS[at];
  return (
    <div ref={ref} className="grid gap-6 lg:grid-cols-2 lg:items-stretch lg:gap-12">
      <ol className="order-2 lg:order-1">
        {STEPS.map(([time, title, text], i) => (
          <li key={title}>
            <button type="button" aria-current={at === i ? 'step' : undefined} onClick={() => { setAt(i); pause(); }} className={cn('grid w-full grid-cols-[76px_1fr] gap-x-3 rounded-lg px-3 py-3.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#2464d4] sm:grid-cols-[92px_1fr] sm:px-4', at === i ? 'bg-tint-blue' : 'hover:bg-tint-soft')}>
              <span className={cn('pt-0.5 text-[14px] font-semibold tabular-nums', at === i ? 'text-brand-deep' : 'text-faint')}>{time}</span>
              <span><span className="block text-[17px] font-semibold leading-snug">{title}</span><span className="mt-1 block text-[14.5px] leading-relaxed text-soft">{text}</span></span>
            </button>
          </li>
        ))}
      </ol>
      <div className="order-1 flex flex-col rounded-xl border border-line-2 bg-white p-4 shadow-[0_24px_50px_-34px_rgb(27_37_71/0.5)] sm:p-6 lg:order-2" role="group" aria-label="Sample lead record">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#fbe3b4] text-[#18213d] text-[15px] font-semibold">KR</span>
          <div className="min-w-0"><p className="text-[17px] font-semibold">Kavita Rao</p><p className="truncate text-[13.5px] text-soft">3 BHK, Noida</p></div>
          <span key={status} className="site-bump ml-auto shrink-0 rounded-full px-3 py-1 text-[13px] font-semibold text-white" style={{ background: color }}>{status}</span>
        </div>
        <div aria-hidden className="mt-4 h-1.5 overflow-hidden rounded-full bg-track"><div className="h-full origin-left rounded-full transition-[transform,background-color] duration-700" style={{ background: color, transform: `scaleX(${(at + 1) / 5})` }} /></div>
        <div className="mt-4 max-lg:h-[150px] max-lg:overflow-hidden">
          <div className="flex flex-col-reverse lg:min-h-[332px] lg:justify-end">
            <Row on old={at >= 2} icon={<InstagramLogo className="h-5 w-5" />}><b className="font-semibold">Instagram form</b><br /><span className="text-soft">Weekend open house, 3 BHK launch</span></Row>
            <Row on={at >= 1} old={at >= 3} icon={<UserRound className="h-5 w-5" />}><b className="font-semibold">Assigned to Riya Kapoor</b><br /><span className="text-soft">Alert sent</span></Row>
            <Row on={at >= 2} old={at >= 4} icon={<Bot className="h-5 w-5" />}>
              <b className="font-semibold">AI call, 1 min 24 s</b>
              <span aria-hidden className={cn('my-1.5 flex h-5 items-center gap-[3px]', at === 2 && 'story-wave')}>{Array.from({ length: 34 }, (_, i) => <i key={i} className="w-[3px] rounded-full bg-[#2464d4]" style={{ height: `${28 + ((i * 37) % 68)}%`, animationDelay: `${(i % 9) * -0.13}s` }} />)}</span>
              <span className="text-soft">Budget ₹1.2 crore, wants to visit this week</span>
            </Row>
            <Row on={at >= 3} icon={<CalendarClock className="h-5 w-5" />}><b className="font-semibold">Site visit, Saturday 11:00 am</b><br /><span className="text-soft">Reminder at 10:30 am</span></Row>
            <Row on={at >= 4} icon={<Check className="h-5 w-5 text-emerald-700" strokeWidth={3} />}><b className="font-semibold text-emerald-700">Converted</b><br /><span className="text-soft">Credited to the Instagram ad</span></Row>
          </div>
        </div>
        <button type="button" onClick={toggle} className="-mb-2 mt-auto inline-flex h-10 items-center gap-2 self-end rounded-lg px-3 text-[13px] font-medium text-mid hover:bg-tint">{paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}{paused ? 'Play' : 'Pause'}</button>
      </div>
    </div>
  );
}
