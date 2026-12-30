import { ChevronDown, Filter } from 'lucide-react';
import { ChartCard } from '@/components/dashboard/Analytics';
import { EmptyState } from '@/components/ui/feedback';
import { fmtNum } from './MetaOverview';

/** Meta Leads -> Contacted -> Qualified -> Site visit -> Negotiation -> Converted, with step and overall %. */
export function ConversionFunnel({ funnel }) {
  const top = funnel?.[0]?.count || 0;
  return (
    <ChartCard title="Lead funnel" icon={Filter}>
      <div>
        {!top ? <EmptyState title="No Meta leads in this period" /> : (
          <ol className="space-y-1" aria-label="Lead funnel">
            {funnel.map((s, i) => (
              <li key={s.key}>
                {i > 0 && (
                  <p className="flex items-center gap-1 py-0.5 pl-1 text-[11px] text-slate-500"><ChevronDown className="h-3 w-3" />{s.pctOfPrevious}% of {funnel[i - 1].label.toLowerCase()}</p>
                )}
                <div className="flex items-center gap-2 sm:gap-3">
                  <span className="w-20 shrink-0 text-[12px] text-slate-600 sm:w-24 sm:text-[13px]">{s.label}</span>
                  <div className="flex h-7 flex-1 items-center overflow-hidden rounded-md bg-slate-100">
                    <div className="flex h-full shrink-0 items-center rounded-md bg-[hsl(var(--primary))] px-2 text-[12px] font-semibold text-white transition-all" style={{ width: `${Math.max(s.pctOfTotal, s.count ? 6 : 0)}%`, opacity: 1 - i * 0.1 }}>
                      {s.count && s.pctOfTotal >= 15 ? fmtNum(s.count) : ''}
                    </div>
                    {s.count > 0 && s.pctOfTotal < 15 && <span className="pl-2 text-[12px] font-semibold text-slate-700">{fmtNum(s.count)}</span>}
                  </div>
                  <span className="w-10 shrink-0 text-right sm:w-12 text-[12px] tabular-nums text-slate-500">{s.pctOfTotal}%</span>
                </div>
              </li>
            ))}
          </ol>
        )}
        <p className="mt-3 text-[11px] text-slate-400">A lead counts at every stage it has reached, even if it later moved to Lost.</p>
      </div>
    </ChartCard>
  );
}
