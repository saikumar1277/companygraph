"use client";

import { COMPANY_STATUSES, type CompanyStatus } from "@/types/company";
import { STATUS_META } from "@/lib/constants";
import { cn } from "@/lib/utils";

interface StatusPickerProps {
  value: CompanyStatus;
  onChange: (status: CompanyStatus) => void;
}

/** One-click status selection as a compact grid of colored pills. */
export function StatusPicker({ value, onChange }: StatusPickerProps) {
  return (
    <div role="radiogroup" aria-label="Status" className="grid grid-cols-4 gap-1">
      {COMPANY_STATUSES.map((status) => {
        const meta = STATUS_META[status];
        const active = status === value;
        return (
          <button
            key={status}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(status)}
            className={cn(
              "flex items-center justify-center gap-1.5 truncate rounded-md border px-1.5 py-1 text-[11px] transition-colors",
              active ? "border-transparent text-zinc-950" : "border-white/6 text-zinc-400 hover:border-white/12 hover:text-zinc-200",
            )}
            style={active ? { background: meta.color, boxShadow: `0 0 14px -2px ${meta.color}` } : undefined}
          >
            {!active && <span className="size-1.5 shrink-0 rounded-full" style={{ background: meta.color }} />}
            <span className="truncate">{status === "offer" ? "Offer" : meta.label}</span>
          </button>
        );
      })}
    </div>
  );
}
