"use client";

import { memo, useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import type { Company } from "@/types/company";
import { STATUS_META } from "@/lib/constants";
import { cn } from "@/lib/utils";

interface SearchBoxProps {
  query: string;
  onQueryChange: (q: string) => void;
  results: Company[];
  matchCount: number;
  onPick: (company: Company) => void;
}

function SearchBoxImpl({ query, onQueryChange, results, matchCount, onPick }: SearchBoxProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  // "/" or ⌘K focuses search from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if ((e.key === "/" && !typing) || (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => setActiveIndex(0), [query]);

  const showDropdown = open && query.trim().length > 0;

  const pick = (company: Company) => {
    onPick(company);
    setOpen(false);
    inputRef.current?.blur();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActiveIndex((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      const company = results[activeIndex];
      if (company) pick(company);
    } else if (e.key === "Escape") {
      if (query) onQueryChange("");
      else inputRef.current?.blur();
      setOpen(false);
    }
  };

  return (
    <div className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-zinc-500" />
      <input
        ref={inputRef}
        type="text"
        value={query}
        role="combobox"
        aria-expanded={showDropdown}
        aria-controls="search-results"
        aria-label="Search companies"
        placeholder="Search companies, notes, tags, people…"
        spellCheck={false}
        onChange={(e) => {
          onQueryChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKeyDown}
        className="h-8 w-full rounded-md border border-white/6 bg-white/3 pr-16 pl-8 text-[13px] text-zinc-200 outline-none transition-colors placeholder:text-zinc-600 hover:border-white/10 focus:border-white/15 focus:bg-white/5"
      />
      <div className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1.5">
        {query ? (
          <>
            <span className="text-[11px] tabular-nums text-zinc-500">{matchCount}</span>
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                onQueryChange("");
                inputRef.current?.focus();
              }}
              className="rounded p-0.5 text-zinc-500 hover:bg-white/8 hover:text-zinc-200"
            >
              <X className="size-3.5" />
            </button>
          </>
        ) : (
          <kbd className="rounded border border-white/8 px-1.5 text-[10px] text-zinc-500">/</kbd>
        )}
      </div>

      {showDropdown && (
        <div
          id="search-results"
          role="listbox"
          className="absolute top-full right-0 left-0 z-50 mt-1.5 overflow-hidden rounded-lg border border-white/8 bg-[#1c1d21] py-1 shadow-2xl shadow-black/50"
        >
          {results.length === 0 ? (
            <div className="px-3 py-2.5 text-[12.5px] text-zinc-500">No matching companies</div>
          ) : (
            results.map((c, i) => (
              <button
                key={c.id}
                type="button"
                role="option"
                aria-selected={i === activeIndex}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActiveIndex(i)}
                onClick={() => pick(c)}
                className={cn(
                  "flex w-full items-center gap-2.5 px-3 py-1.5 text-left",
                  i === activeIndex ? "bg-white/6" : "hover:bg-white/4",
                )}
              >
                <span className="size-2 shrink-0 rounded-full" style={{ background: STATUS_META[c.status].color }} />
                <span className="min-w-0 flex-1 truncate text-[13px] text-zinc-200">{c.name}</span>
                <span className="truncate text-[11.5px] text-zinc-500">{c.industry || c.domain}</span>
              </button>
            ))
          )}
          {matchCount > results.length && (
            <div className="border-t border-white/6 px-3 pt-1.5 pb-1 text-[11px] text-zinc-600">
              {matchCount - results.length} more highlighted in the graph
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export const SearchBox = memo(SearchBoxImpl);
