"use client";

import { memo } from "react";
import { COMPANY_STATUSES, type CompanyStatus } from "@/types/company";
import { STATUS_META } from "@/lib/constants";
import { cn } from "@/lib/utils";

interface GraphLegendProps {
  counts: Record<CompanyStatus, number>;
  active: CompanyStatus[];
  onToggle: (status: CompanyStatus) => void;
}

/** Floating status legend; each entry doubles as a status filter toggle. */
function GraphLegendImpl({ counts, active, onToggle }: GraphLegendProps) {
  return (
    <div className="pointer-events-auto rounded-lg border border-white/6 bg-[#1a1b1f]/80 p-1.5 backdrop-blur-md">
      <ul className="grid grid-cols-2 gap-x-1 gap-y-0.5">
        {COMPANY_STATUSES.map((status) => {
          const meta = STATUS_META[status];
          const isActive = active.includes(status);
          const faded = active.length > 0 && !isActive;
          return (
            <li key={status}>
              <button
                type="button"
                onClick={() => onToggle(status)}
                aria-pressed={isActive}
                title={`Filter by ${meta.label}`}
                className={cn(
                  "flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-[11px] transition-colors hover:bg-white/5",
                  faded ? "text-zinc-600" : "text-zinc-400",
                  isActive && "bg-white/6 text-zinc-200",
                )}
              >
                <span
                  className="size-2 shrink-0 rounded-full transition-opacity"
                  style={{
                    background: meta.color,
                    boxShadow: faded ? "none" : `0 0 6px ${meta.color}`,
                    opacity: faded ? 0.35 : 1,
                  }}
                />
                <span className="flex-1 truncate">{meta.label}</span>
                <span className="tabular-nums text-zinc-600">{counts[status]}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export const GraphLegend = memo(GraphLegendImpl);
