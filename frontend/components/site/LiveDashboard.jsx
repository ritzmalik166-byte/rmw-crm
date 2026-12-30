'use client';
import { useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTicker } from '@/components/site/useTicker';

const HOURS = ['9', '10', '11', '12', '1', '2', '3', '4', '5', '6'];
const FEED = [['Riya', 'moved Kavita Rao to Site visit'], ['Dev', 'added a note on Imran Sheikh'], ['CRM', 'received a lead from Facebook'], ['Arjun', 'finished a follow-up with Neha Bansal'], ['CRM', 'assigned Sana Qureshi to Dev'], ['Riya', 'converted Rohit Khanna'], ['CRM', 'received a lead from the website']];
const COLORS = { Instagram: '#c13584', Facebook: '#0866ff', Website: '#0f766e', 'Client pages': '#c2780c' };
const START = { n: 0, bars: [9, 14, 21, 17, 12, 19, 24, 16, 11, 6], src: { Instagram: 52, Facebook: 47, Website: 34, 'Client pages': 16 } };
const ORDER = ['Facebook', 'Website', 'Facebook', 'Instagram', 'Facebook', 'Client pages', 'Facebook', 'Website', 'Instagram'];

function step(s) {
  const n = s.n + 1;
  if (n > 60) return START; // stay believable on a page left open
  const hour = [9, 8, 9, 7, 9, 4][n % 6];
  const k = ORDER[n % ORDER.length];
  return { n, bars: s.bars.map((b, i) => (i === hour ? Math.min(28, b + 1) : b)), src: { ...s.src, [k]: s.src[k] + 1 } };
}

/** A small working dashboard on sample data: hours fill up, sources overtake each other, activity rolls in. */
export function LiveDashboard() {
  const [s, setS] = useState(START);
  const { ref, paused, toggle } = useTicker(() => setS(step), 1700);
  const total = Object.values(s.src).reduce((a, b) => a + b, 0);
  const rank = Object.entries(s.src).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const top = Math.max(...Object.values(s.src));
  return (
    <div ref={ref}>
      <div className="grid gap-4 lg:grid-cols-12" role="group" aria-label="Sample dashboard">
        <div className="rounded-xl border border-line-2 bg-white p-5 sm:p-6 lg:col-span-8">
          <div className="flex items-start justify-between gap-4">
            <div><p className="text-[14px] text-soft">Leads today</p><p key={total} className="site-bump mt-1 inline-block text-[44px] font-semibold leading-none tracking-[-0.04em] tabular-nums sm:text-[60px]">{total}</p></div>
            <button type="button" onClick={toggle} className="inline-flex h-10 items-center gap-2 rounded-lg px-3 text-[13px] font-medium text-mid hover:bg-tint">{paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}{paused ? 'Play' : 'Pause'}</button>
          </div>
          <div aria-hidden className="mt-7 flex h-[190px] items-end gap-2 sm:gap-4">
            {s.bars.map((b, i) => <div key={HOURS[i]} className="flex h-full flex-1 flex-col justify-end"><div className={cn('dash-bar rounded-t-md', i === 9 ? 'bg-[#e5a53c]' : 'bg-[#2464d4]')} style={{ height: `${(b / 28) * 100}%`, transitionDelay: s.n ? '0s' : `${i * 40}ms` }} /></div>)}
          </div>
          <div aria-hidden className="mt-2 flex gap-2 border-t border-line-2 pt-2 text-center text-[12px] tabular-nums text-soft sm:gap-4">{HOURS.map((h) => <span key={h} className="flex-1">{h}</span>)}</div>
        </div>
        <div className="rounded-xl border border-line-2 bg-white p-5 sm:p-6 lg:col-span-4">
          <p className="text-[14px] text-soft">Best source</p>
          <div className="relative mt-4 h-[264px]">
            {Object.entries(s.src).map(([k, v]) => (
              <div key={k} className="absolute inset-x-0 transition-transform duration-700" style={{ transform: `translateY(${rank.indexOf(k) * 66}px)` }}>
                <p className="flex justify-between text-[15px] font-semibold">{k}<span className="tabular-nums">{v}</span></p>
                <div className="mt-2 h-3 overflow-hidden rounded-full bg-track"><div className="h-full origin-left rounded-full transition-transform duration-700" style={{ background: COLORS[k], transform: `scaleX(${v / top})` }} /></div>
              </div>
            ))}
          </div>
        </div>
        <div aria-hidden className="relative h-[144px] overflow-hidden rounded-xl border border-line-2 bg-white px-5 sm:h-[72px] sm:px-7 lg:col-span-12">
          <div className="flex h-full flex-col sm:flex-row sm:items-center sm:gap-10">
            {[0, 1, 2].map((i) => { const j = s.n - i + 70; const [who, what] = FEED[j % 7]; return <p key={j} className={cn('flex min-h-[48px] items-center gap-2 text-[14px] sm:min-h-0 sm:min-w-0 sm:flex-1', i === 0 && s.n > 0 && 'site-in')}><span className="truncate"><b className="font-semibold">{who}</b> <span className="text-mid">{what}</span></span></p>; })}
          </div>
        </div>
      </div>
    </div>
  );
}
