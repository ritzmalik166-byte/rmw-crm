'use client';
import Link from 'next/link';
import { ArrowRight, CalendarPlus, CheckCircle2, MessageSquare, Pencil, PhoneCall, Sparkles, Trophy, UserPlus, Megaphone, ArrowRightLeft, Activity } from 'lucide-react';
import { cn, timeAgo, titleCase } from '@/lib/utils';
import { UserAvatar } from '@/components/ui/avatar';
import { EmptyState } from '@/components/ui/feedback';

/* Building blocks shared by the Admin and Super Admin screens, in the same style as the CRM dashboard. */

const num = (v) => Number(v || 0).toLocaleString('en-IN');

export const PanelLink = ({ href, children }) => (
  <Link href={href} className="inline-flex shrink-0 items-center gap-1 text-[12.5px] font-medium text-primary hover:underline">{children}<ArrowRight className="h-3.5 w-3.5" /></Link>
);

const TILE = {
  blue: 'bg-blue-50 text-blue-600', violet: 'bg-violet-50 text-violet-600', green: 'bg-emerald-50 text-emerald-600',
  amber: 'bg-amber-50 text-amber-600', red: 'bg-red-50 text-red-600', slate: 'bg-slate-100 text-slate-500',
};
/** Tinted square with an icon, used at the start of a row. */
export const IconTile = ({ icon: Icon, tone = 'blue', className }) => (
  <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', TILE[tone], className)}><Icon className="h-[18px] w-[18px]" strokeWidth={1.9} /></span>
);

/** Picture (or initials), name and a second line. */
export function PersonCell({ name, sub, src, children }) {
  return (
    <div className="flex items-center gap-3">
      <UserAvatar src={src} name={name} className="h-9 w-9" />
      <div className="min-w-0"><div className="font-medium text-slate-900 [overflow-wrap:anywhere]">{name}</div>{sub && <div className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{sub}</div>}{children}</div>
    </div>
  );
}

/** Owners with a bar for how many leads each one holds. Rows: { id, full_name, assigned, open_leads, converted }. */
export function TeamTable({ rows }) {
  if (!rows?.length) return <EmptyState title="No assigned leads yet" />;
  const max = Math.max(1, ...rows.map((r) => Number(r.assigned) || 0));
  return (
    <div className="-mx-4 overflow-x-auto sm:-mx-5">
      <table className="w-full text-[13px]">
        <thead><tr><th className="px-4 py-2 text-left">Owner</th><th className="px-3 py-2 text-right">Assigned</th><th className="px-3 py-2 text-right">Open</th><th className="px-3 py-2 text-right">Converted</th><th className="px-4 py-2 text-right">Rate</th></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((u) => {
            const total = Number(u.assigned) || 0;
            return (
              <tr key={u.id}>
                <td className="px-4 py-2">
                  <div className="flex items-center gap-3">
                    <UserAvatar src={u.avatar} name={u.full_name} />
                    <div className="min-w-[110px] flex-1"><p className="font-medium text-slate-800 [overflow-wrap:anywhere]">{u.full_name}</p>
                      <span className="mt-1.5 block h-1.5 max-w-[220px] rounded-full bg-[#edf1f7]"><span className="block h-full rounded-full bg-[#257de0]" style={{ width: `${(total / max) * 100}%` }} /></span></div>
                  </div>
                </td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900">{num(total)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{num(u.open_leads)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-emerald-600">{num(u.converted)}</td>
                <td className="px-4 py-2 text-right tabular-nums text-slate-500">{total ? `${((Number(u.converted || 0) / total) * 100).toFixed(1)}%` : '–'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const EVENT = [
  [/CONVERTED/, Trophy, 'green'], [/META/, Megaphone, 'blue'], [/ASSIGN/, UserPlus, 'violet'], [/STATUS/, ArrowRightLeft, 'amber'], [/FOLLOWUP_COMPLETED/, CheckCircle2, 'green'],
  [/FOLLOWUP/, CalendarPlus, 'violet'], [/NOTE|WHATSAPP/, MessageSquare, 'slate'], [/CALL/, PhoneCall, 'violet'], [/CREATED/, Sparkles, 'blue'], [/UPDATED/, Pencil, 'slate'],
];
const eventOf = (type) => EVENT.find(([re]) => re.test(type)) || [null, Activity, 'slate'];
const eventLabel = (type) => { const t = titleCase(type).replace(/^Followup/, 'Follow-up').replace(/^Ai /, 'AI ').replace(/^Whatsapp/, 'WhatsApp').toLowerCase().replace(/\bai\b/, 'AI').replace(/whatsapp/, 'WhatsApp').replace(/\bmeta\b/, 'Meta'); return t.charAt(0).toUpperCase() + t.slice(1); };

export function ActivityFeed({ rows, className }) {
  if (!rows?.length) return <EmptyState title="No activity yet" />;
  return (
    <ul className={cn('-mx-2', className)}>
      {rows.map((a) => {
        const [, icon, tone] = eventOf(a.type);
        return (
          <li key={a.id} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-slate-50">
            <IconTile icon={icon} tone={tone} className="h-8 w-8 rounded-full" />
            <div className="min-w-0 flex-1 leading-snug">
              <p className="truncate text-[13px] text-slate-600">{eventLabel(a.type)} · <Link className="font-medium text-slate-900 hover:text-primary hover:underline" href={`/crm/leads/${a.lead_id}`}>{a.lead_name || a.external_lead_id || `Lead #${a.lead_id}`}</Link></p>
              <p className="text-[12px] text-slate-500">by {a.actor || 'System'}</p>
            </div>
            <span className="shrink-0 text-[12px] text-slate-500">{timeAgo(a.created_at)}</span>
          </li>
        );
      })}
    </ul>
  );
}
