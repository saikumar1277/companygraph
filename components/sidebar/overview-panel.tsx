"use client";

import { memo, useMemo } from "react";
import { CalendarClock, Clock, Plus } from "lucide-react";
import type { Company } from "@/types/company";
import { STATUS_META } from "@/lib/constants";
import { formatDate, isDueToday, isOverdue } from "@/lib/dates";
import { QUICK_FILTER_PREDICATES } from "@/lib/company";
import { cn } from "@/lib/utils";

interface OverviewPanelProps {
  companies: Company[];
  onSelect: (id: string) => void;
  onAdd: () => void;
}

const SHORTCUTS: Array<[string, string]> = [
  ["/", "Search"],
  ["N", "New company"],
  ["]", "Toggle sidebar"],
  ["Esc", "Close / clear"],
  ["⌘V", "Paste a link to add"],
];

function OverviewPanelImpl({ companies, onSelect, onAdd }: OverviewPanelProps) {
  const followUps = useMemo(
    () =>
      companies
        .filter(QUICK_FILTER_PREDICATES.followups)
        .sort((a, b) => a.followUpDate.localeCompare(b.followUpDate))
        .slice(0, 8),
    [companies],
  );
  const recent = useMemo(
    () => [...companies].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8),
    [companies],
  );

  return (
    <div className="flex h-full flex-col overflow-y-auto px-4 py-4">
      <button
        type="button"
        onClick={onAdd}
        className="flex h-9 w-full items-center gap-2 rounded-md border border-dashed border-white/10 px-3 text-[12.5px] text-zinc-400 transition-colors hover:border-white/20 hover:bg-white/3 hover:text-zinc-200"
      >
        <Plus className="size-3.5" /> Add a company
        <kbd className="ml-auto rounded border border-white/8 px-1.5 text-[10px] text-zinc-500">N</kbd>
      </button>

      <Section title="Follow-ups" icon={<CalendarClock className="size-3.5" />}>
        {followUps.length === 0 ? (
          <Empty>No pending follow-ups.</Empty>
        ) : (
          followUps.map((c) => (
            <Row key={c.id} company={c} onSelect={onSelect}>
              <span
                className={cn(
                  "text-[11px] tabular-nums",
                  isOverdue(c.followUpDate) ? "text-red-400" : isDueToday(c.followUpDate) ? "text-amber-300" : "text-zinc-500",
                )}
              >
                {isDueToday(c.followUpDate) ? "Today" : formatDate(c.followUpDate)}
              </span>
            </Row>
          ))
        )}
      </Section>

      <Section title="Recently updated" icon={<Clock className="size-3.5" />}>
        {recent.length === 0 ? (
          <Empty>Nothing yet.</Empty>
        ) : (
          recent.map((c) => (
            <Row key={c.id} company={c} onSelect={onSelect}>
              <span className="truncate text-[11px] text-zinc-600">{c.industry}</span>
            </Row>
          ))
        )}
      </Section>

      <div className="mt-auto pt-6">
        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] text-zinc-600">
          {SHORTCUTS.map(([key, label]) => (
            <div key={key} className="flex items-center gap-2">
              <kbd className="min-w-6 rounded border border-white/8 px-1 text-center text-[10px] text-zinc-500">{key}</kbd>
              {label}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="mb-1.5 flex items-center gap-1.5 text-[10.5px] font-medium tracking-wider text-zinc-600 uppercase">
        {icon}
        {title}
      </h3>
      <div className="-mx-2">{children}</div>
    </section>
  );
}

function Row({ company, onSelect, children }: { company: Company; onSelect: (id: string) => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(company.id)}
      className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-white/4"
    >
      <span className="size-1.5 shrink-0 rounded-full" style={{ background: STATUS_META[company.status].color }} />
      <span className="min-w-0 flex-1 truncate text-[12.5px] text-zinc-300">{company.name}</span>
      {children}
    </button>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-2 py-1 text-[12px] text-zinc-600">{children}</p>;
}

export const OverviewPanel = memo(OverviewPanelImpl);
