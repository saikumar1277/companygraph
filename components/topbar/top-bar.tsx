"use client";

import { memo, type ReactNode } from "react";
import { PanelRight, Plus } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface TopBarProps {
  search: ReactNode;
  filters: ReactNode;
  data: ReactNode;
  account: ReactNode;
  visibleCount: number;
  totalCount: number;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onAdd: () => void;
}

function TopBarImpl({ search, filters, data, account, visibleCount, totalCount, sidebarOpen, onToggleSidebar, onAdd }: TopBarProps) {
  return (
    <header className="relative z-30 flex h-12 shrink-0 items-center gap-2 border-b border-white/6 bg-[#131417] px-3">
      <div className="flex shrink-0 items-center gap-2 pr-1">
        <Logo />
        <span className="hidden text-[13.5px] font-semibold tracking-tight text-zinc-100 sm:inline">CompanyGraph</span>
      </div>

      <div className="flex min-w-0 flex-1 justify-center">{search}</div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {filters}
        <span className="hidden px-1 text-[12px] tabular-nums text-zinc-500 lg:inline" aria-live="polite">
          {visibleCount === totalCount ? (
            <>
              <span className="text-zinc-300">{totalCount}</span> {totalCount === 1 ? "company" : "companies"}
            </>
          ) : (
            <>
              <span className="text-zinc-300">{visibleCount}</span> of {totalCount}
            </>
          )}
        </span>
        <span className="hidden h-5 w-px bg-white/8 xl:block" />
        {data}
        <button
          type="button"
          onClick={onAdd}
          className="flex h-8 items-center gap-1.5 rounded-md bg-zinc-100 px-2.5 text-[12.5px] font-medium text-zinc-900 transition-colors hover:bg-white"
        >
          <Plus className="size-3.5" />
          <span className="hidden sm:inline">Add</span>
        </button>
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={onToggleSidebar}
                aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
                aria-pressed={sidebarOpen}
                className={cn(
                  "flex size-8 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-white/6 hover:text-zinc-200",
                  sidebarOpen && "text-zinc-300",
                )}
              />
            }
          >
            <PanelRight className="size-4" />
          </TooltipTrigger>
          <TooltipContent>{sidebarOpen ? "Collapse sidebar" : "Expand sidebar"} (])</TooltipContent>
        </Tooltip>
        {account}
      </div>
    </header>
  );
}

export function Logo({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <g stroke="rgba(200,210,230,0.35)" strokeWidth="1">
        <line x1="6" y1="7" x2="17" y2="5" />
        <line x1="6" y1="7" x2="9" y2="18" />
        <line x1="17" y1="5" x2="9" y2="18" />
        <line x1="17" y1="5" x2="19" y2="15" />
        <line x1="9" y1="18" x2="19" y2="15" />
      </g>
      <circle cx="6" cy="7" r="2.2" fill="#4f8cff" />
      <circle cx="17" cy="5" r="2.2" fill="#a37bff" />
      <circle cx="9" cy="18" r="2.2" fill="#3fd68f" />
      <circle cx="19" cy="15" r="1.8" fill="#ff9a4d" />
    </svg>
  );
}

export const TopBar = memo(TopBarImpl);
