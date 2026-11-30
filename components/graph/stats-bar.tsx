"use client";

import { memo } from "react";
import type { QuickFilter } from "@/types/company";
import { QUICK_FILTER_LABELS } from "@/lib/constants";
import { cn } from "@/lib/utils";

export interface Stats {
  total: number;
  researched: number;
  applied: number;
  contacted: number;
  interviewing: number;
  followups: number;
  overdue: number;
}

interface StatsBarProps {
  stats: Stats;
  active: QuickFilter | null;
  onSelect: (filter: QuickFilter | null) => void;
}

const ITEMS: QuickFilter[] = ["researched", "applied", "contacted", "interviewing", "followups"];

function StatsBarImpl({ stats, active, onSelect }: StatsBarProps) {
  return (
    <div className="pointer-events-auto flex flex-wrap items-center gap-0.5 rounded-lg border border-white/6 bg-[#1a1b1f]/80 p-1 text-[11.5px] backdrop-blur-md">
      <StatButton label="Total" value={stats.total} active={active === null} onClick={() => onSelect(null)} />
      <span className="mx-0.5 h-4 w-px bg-white/8" />
      {ITEMS.map((key) => (
        <StatButton
          key={key}
          label={QUICK_FILTER_LABELS[key]}
          value={stats[key]}
          active={active === key}
          alert={key === "followups" && stats.overdue > 0 ? `${stats.overdue} overdue` : undefined}
          onClick={() => onSelect(active === key ? null : key)}
        />
      ))}
    </div>
  );
}

function StatButton({
  label,
  value,
  active,
  alert,
  onClick,
}: {
  label: string;
  value: number;
  active: boolean;
  alert?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={alert ? `${label} · ${alert}` : `Filter: ${label}`}
      className={cn(
        "flex items-center gap-1.5 rounded-md px-2 py-1 transition-colors",
        active ? "bg-white/8 text-zinc-100" : "text-zinc-500 hover:bg-white/4 hover:text-zinc-300",
      )}
    >
      <span className={cn("tabular-nums font-medium", active ? "text-zinc-100" : "text-zinc-300")}>{value}</span>
      <span>{label}</span>
      {alert && <span className="size-1.5 rounded-full bg-red-400 shadow-[0_0_6px] shadow-red-400" />}
    </button>
  );
}

export const StatsBar = memo(StatsBarImpl);
