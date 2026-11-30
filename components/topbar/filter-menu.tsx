"use client";

import { memo } from "react";
import { ListFilter } from "lucide-react";
import { COMPANY_STATUSES, type CompanyStatus, type Filters } from "@/types/company";
import { QUICK_FILTER_LABELS, STATUS_META } from "@/lib/constants";
import { activeFilterCount } from "@/lib/company";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

interface FilterMenuProps {
  filters: Filters;
  statusCounts: Record<CompanyStatus, number>;
  industries: Array<[string, number]>;
  tags: Array<[string, number]>;
  onChange: (filters: Filters) => void;
}

const MAX_OPTIONS = 14;

function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

function FilterMenuImpl({ filters, statusCounts, industries, tags, onChange }: FilterMenuProps) {
  const count = activeFilterCount(filters);

  return (
    <div className="flex items-center gap-1">
      {/* Inline status toggles (compact colored dots) */}
      <div className="hidden items-center gap-0.5 rounded-md border border-white/6 bg-white/2 px-1 py-1 lg:flex" role="group" aria-label="Status filters">
        {COMPANY_STATUSES.map((status) => {
          const meta = STATUS_META[status];
          const active = filters.statuses.includes(status);
          const faded = filters.statuses.length > 0 && !active;
          return (
            <button
              key={status}
              type="button"
              aria-pressed={active}
              title={`${meta.label} (${statusCounts[status]})`}
              onClick={() => onChange({ ...filters, statuses: toggle(filters.statuses, status) })}
              className={cn(
                "flex size-5 items-center justify-center rounded transition-colors hover:bg-white/8",
                active && "bg-white/10",
              )}
            >
              <span
                className="size-2 rounded-full transition-all"
                style={{
                  background: meta.color,
                  opacity: faded ? 0.25 : 1,
                  boxShadow: active ? `0 0 8px ${meta.color}` : "none",
                }}
              />
            </button>
          );
        })}
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger
          className={cn(
            "flex h-8 items-center gap-1.5 rounded-md border border-white/6 px-2.5 text-[12.5px] text-zinc-400 transition-colors hover:border-white/10 hover:text-zinc-200 aria-expanded:bg-white/5",
            count > 0 && "border-white/12 text-zinc-200",
          )}
        >
          <ListFilter className="size-3.5" />
          <span className="hidden sm:inline">Filters</span>
          {count > 0 && (
            <span className="rounded bg-white/10 px-1 text-[10.5px] tabular-nums text-zinc-200">{count}</span>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-[70vh] w-60">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Status</DropdownMenuLabel>
            {COMPANY_STATUSES.map((status) => (
              <DropdownMenuCheckboxItem
                key={status}
                checked={filters.statuses.includes(status)}
                closeOnClick={false}
                onCheckedChange={() => onChange({ ...filters, statuses: toggle(filters.statuses, status) })}
                className="text-[13px]"
              >
                <span className="size-2 rounded-full" style={{ background: STATUS_META[status].color }} />
                <span className="flex-1">{STATUS_META[status].label}</span>
                <span className="text-[11px] tabular-nums text-muted-foreground">{statusCounts[status]}</span>
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuGroup>

          {industries.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>Industry</DropdownMenuLabel>
                {industries.slice(0, MAX_OPTIONS).map(([industry, n]) => (
                  <DropdownMenuCheckboxItem
                    key={industry}
                    checked={filters.industries.includes(industry)}
                    closeOnClick={false}
                    onCheckedChange={() => onChange({ ...filters, industries: toggle(filters.industries, industry) })}
                    className="text-[13px]"
                  >
                    <span className="flex-1 truncate">{industry}</span>
                    <span className="text-[11px] tabular-nums text-muted-foreground">{n}</span>
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuGroup>
            </>
          )}

          {tags.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>Tags</DropdownMenuLabel>
                {tags.slice(0, MAX_OPTIONS).map(([tag, n]) => (
                  <DropdownMenuCheckboxItem
                    key={tag}
                    checked={filters.tags.includes(tag)}
                    closeOnClick={false}
                    onCheckedChange={() => onChange({ ...filters, tags: toggle(filters.tags, tag) })}
                    className="text-[13px]"
                  >
                    <span className="flex-1 truncate">#{tag}</span>
                    <span className="text-[11px] tabular-nums text-muted-foreground">{n}</span>
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuGroup>
            </>
          )}

          {count > 0 && (
            <>
              <DropdownMenuSeparator />
              {filters.quick && (
                <div className="px-1.5 py-1 text-[11.5px] text-muted-foreground">
                  Quick filter: {QUICK_FILTER_LABELS[filters.quick]}
                </div>
              )}
              <DropdownMenuItem
                className="text-[13px]"
                onClick={() => onChange({ statuses: [], industries: [], tags: [], quick: null })}
              >
                Clear all filters
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export const FilterMenu = memo(FilterMenuImpl);
