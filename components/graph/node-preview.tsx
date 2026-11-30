"use client";

import type { Ref } from "react";
import { CalendarClock, MapPin } from "lucide-react";
import type { GraphNode } from "@/lib/graph";
import { STATUS_META } from "@/lib/constants";
import { formatDate, isOverdue } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { CompanyLogo } from "@/components/company-logo";

interface NodePreviewProps {
  node: GraphNode | null;
  ref?: Ref<HTMLDivElement>;
}

export function NodePreview({ node, ref }: NodePreviewProps) {
  const c = node?.company;
  return (
    <div
      ref={ref}
      aria-hidden
      className={cn(
        "pointer-events-none absolute top-0 left-0 z-20 w-64 rounded-lg border border-white/8 bg-[#1c1d21] px-3 py-2.5 shadow-xl shadow-black/50 transition-opacity duration-150",
        c ? "opacity-100" : "opacity-0",
      )}
    >
      {c && (
        <>
          <div className="flex items-center gap-2">
            <CompanyLogo url={c.logoUrl} color={STATUS_META[c.status].color} size={18} />
            <span className="truncate text-[13px] font-medium text-zinc-100">{c.name}</span>
          </div>
          <div className="mt-0.5 truncate pl-[26px] text-[11px] text-zinc-500">{c.domain}</div>
          <div className="mt-2 space-y-1 text-[11.5px] text-zinc-400">
            <div className="flex items-center justify-between gap-2">
              <span style={{ color: STATUS_META[c.status].color }}>{STATUS_META[c.status].label}</span>
              {c.industry && <span className="truncate text-zinc-500">{c.industry}</span>}
            </div>
            {c.location && (
              <div className="flex items-center gap-1.5 text-zinc-500">
                <MapPin className="size-3" />
                <span className="truncate">{c.location}</span>
              </div>
            )}
            {c.followUpDate && (
              <div className={cn("flex items-center gap-1.5", isOverdue(c.followUpDate) ? "text-red-400" : "text-zinc-500")}>
                <CalendarClock className="size-3" />
                Follow up {formatDate(c.followUpDate)}
              </div>
            )}
          </div>
          {c.tags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {c.tags.slice(0, 5).map((t) => (
                <span key={t} className="rounded bg-white/5 px-1.5 py-px text-[10.5px] text-zinc-400">
                  {t}
                </span>
              ))}
            </div>
          )}
          {c.notes && <p className="mt-2 line-clamp-2 text-[11px] leading-snug text-zinc-500">{c.notes}</p>}
        </>
      )}
    </div>
  );
}
