'use client';
import { useState } from 'react';
import { Check, Globe2, Handshake, Pause, Play } from 'lucide-react';
import { cn } from '@/lib/utils';
import { FacebookLogo, InstagramLogo } from '@/components/integrations/BrandLogos';
import { useTicker } from '@/components/site/useTicker';

const SOURCES = {
  instagram: ['Instagram', <InstagramLogo key="i" className="h-5 w-5" />],
  website: ['Website', <Globe2 key="w" className="h-5 w-5 text-brand" />],
  facebook: ['Facebook', <FacebookLogo key="f" className="h-5 w-5" />],
  client: ['Client page', <Handshake key="c" className="h-5 w-5 text-teal-700" />],
};
const STAGES = [['New', '#2464d4'], ['Contacted', '#0891b2'], ['Site visit', '#c2780c'], ['Converted', '#15803d']];
// Sample people. Each line is what the card says at that stage.
const LEADS = [
  ['Kavita Rao', '3 BHK, Noida', 'instagram', 'RK', 'Sat, 11:00 am'],
  ['Imran Sheikh', 'Villa plots', 'website', 'DP', 'Today, 4:30 pm'],
  ['Neha Bansal', '2 BHK, Greater Noida', 'facebook', 'AM', 'Sun, 10:00 am'],
  ['Rohit Khanna', 'Commercial space', 'client', 'RK', 'Fri, 5:00 pm'],
  ['Sana Qureshi', '4 BHK, Gurugram', 'instagram', 'DP', 'Sat, 2:00 pm'],
  ['Vikram Joshi', 'Studio flat', 'website', 'AM', 'Mon, 12:00 pm'],
  ['Pooja Nair', '3 BHK, Ghaziabad', 'facebook', 'RK', 'Sun, 4:00 pm'],
  ['Aditya Sen', 'Farm house', 'client', 'DP', 'Tue, 11:30 am'],
];
const OWNER = { RK: 'Riya', DP: 'Dev', AM: 'Arjun' };
const START = { next: 8, turn: 0, arrived: 38, won: 5, moved: null, cards: [[0, 3], [1, 2], [2, 2], [3, 1], [4, 1], [5, 0], [6, 0]].map(([id, stage]) => ({ id, stage })) };

/** One move per tick, right to left, so there is always room: convert, visit, contact, then a new arrival. */
function advance(s) {
  const from = [2, 1, 0, null][s.turn];
  const turn = (s.turn + 1) % 4;
  if (from === null) return { ...s, turn, next: s.next + 1, arrived: s.arrived + 1, moved: s.next, cards: [...s.cards.filter((c) => !c.gone), { id: s.next, stage: 0 }] };
  const oldest = s.cards.filter((c) => c.stage === from && !c.gone).sort((a, b) => a.id - b.id)[0];
  if (!oldest) return { ...s, turn };
  let cards = s.cards.filter((c) => !c.gone).map((c) => (c.id === oldest.id ? { ...c, stage: from + 1 } : c));
  const won = cards.filter((c) => c.stage === 3).sort((a, b) => a.id - b.id);
  if (won.length > 2) cards = cards.map((c) => (c.id === won[0].id ? { ...c, gone: true } : c));
  return { ...s, turn, moved: oldest.id, won: s.won + (from === 2 ? 1 : 0), cards };
}

export function PipelineBoard() {
  const [s, setS] = useState(START);
  const { ref, paused, toggle } = useTicker(() => setS(advance), 1500);
  const slot = (c) => s.cards.filter((x) => x.stage === c.stage && !x.gone && x.id > c.id).length; // newest on top
  const moved = s.cards.find((c) => c.id === s.moved);
  const lit = moved?.stage === 0 ? LEADS[moved.id % 8][2] : null;
  return (
    <div ref={ref} className="pipe rounded-xl border border-line-2 bg-white text-left shadow-[0_24px_50px_-34px_rgb(27_37_71/0.5)]" style={{ '--focus': Math.min(moved?.stage ?? 0, 2) }}>
      <div className="flex min-h-[56px] items-center gap-x-6 border-b border-line px-4 text-[13.5px] text-soft sm:px-6">
        <p><b className="text-[17px] font-semibold tabular-nums text-ink">{s.arrived}</b> leads today</p>
        <p><b key={s.won} className="site-bump inline-block text-[17px] font-semibold tabular-nums text-emerald-700">{s.won}</b> converted</p>
        <button type="button" onClick={toggle} className="ml-auto inline-flex h-10 items-center gap-2 rounded-lg px-3 text-[13px] font-medium text-mid hover:bg-tint">
          {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}{paused ? 'Play' : 'Pause'}
        </button>
      </div>
      <div className="flex" role="img" aria-label="Sample leads moving through the stages New, Contacted, Site visit and Converted">
        <div aria-hidden className="hidden w-[150px] shrink-0 flex-col justify-center gap-3 border-r border-line px-4 lg:flex">
          {Object.entries(SOURCES).map(([k, [label, icon]]) => (
            <div key={k} className={cn('relative flex h-10 items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors duration-500', lit === k ? 'bg-tint-blue text-ink' : 'text-soft')}>
              {icon}{label}
              {lit === k && <span key={s.moved} className="site-send absolute -right-1 h-2.5 w-2.5 rounded-full bg-[#2464d4]" />}
            </div>
          ))}
        </div>
        <div aria-hidden className="min-w-0 flex-1 overflow-hidden">
          <div className="pipe-track p-3 sm:p-4">
            <div className="grid grid-cols-4 gap-3">
              {STAGES.map(([name, color], i) => (
                <div key={name} className="h-[240px] rounded-xl bg-tint px-3 pt-3">
                  <p className="flex items-center gap-2 text-[13px] font-semibold"><span className="h-2 w-2 rounded-full" style={{ background: color }} />{name}<span className="ml-auto tabular-nums text-faint">{s.cards.filter((c) => c.stage === i && !c.gone).length}</span></p>
                </div>
              ))}
            </div>
            <div className="absolute inset-x-3 top-[52px] sm:inset-x-4 sm:top-14">
              {s.cards.map((c) => {
                const [name, want, source, owner, visit] = LEADS[c.id % 8];
                const line = [`From ${SOURCES[source][0]}`, `${OWNER[owner]} called`, visit, 'Booked'][c.stage];
                return (
                  <div key={c.id} className={cn('pipe-card', c.id === s.moved && 'is-moving', c.gone && 'is-gone')} style={{ '--col': c.stage, '--row': c.gone ? 2 : slot(c) }}>
                    <div className={cn('pipe-face', c.id >= 7 && c.stage === 0 && 'is-new')}>
                      <p className="flex items-center gap-2 text-[13.5px] font-semibold"><span className="shrink-0 [&_svg]:h-4 [&_svg]:w-4">{SOURCES[source][1]}</span><span className="truncate">{name}</span></p>
                      <p className="mt-0.5 truncate text-[12.5px] text-soft">{want}</p>
                      <p className="mt-2 flex items-center gap-1.5 text-[12px] font-medium" style={{ color: `color-mix(in srgb, ${STAGES[c.stage][1]}, white var(--lift))` }}>
                        {c.stage === 3 && <Check className="h-3.5 w-3.5" strokeWidth={3} />}<span className="truncate">{line}</span>
                        {c.stage > 0 && <span className="ml-auto flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#18213d] text-[9px] font-semibold text-white">{owner}</span>}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
