"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { normalizeTags } from "@/lib/company";

interface TagInputProps {
  id?: string;
  value: string[];
  onChange: (tags: string[]) => void;
  suggestions?: string[];
}

export function TagInput({ id, value, onChange, suggestions = [] }: TagInputProps) {
  const [draft, setDraft] = useState("");

  const commit = (raw: string) => {
    const parts = raw.split(/[,;]/);
    const next = normalizeTags([...value, ...parts]);
    if (next.length !== value.length) onChange(next);
    setDraft("");
  };

  const remove = (tag: string) => onChange(value.filter((t) => t !== tag));

  const lowered = draft.trim().toLowerCase();
  const matches = lowered
    ? suggestions.filter((s) => s.includes(lowered) && !value.includes(s)).slice(0, 5)
    : [];

  return (
    <div className="relative">
      <div className="flex min-h-8 flex-wrap items-center gap-1 rounded-md border border-white/8 bg-white/3 px-1.5 py-1 focus-within:border-white/20">
        {value.map((tag) => (
          <span key={tag} className="flex items-center gap-1 rounded bg-white/7 py-px pr-0.5 pl-1.5 text-[11.5px] text-zinc-300">
            {tag}
            <button
              type="button"
              aria-label={`Remove tag ${tag}`}
              onClick={() => remove(tag)}
              className="rounded p-px text-zinc-500 hover:bg-white/10 hover:text-zinc-200"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          onChange={(e) => {
            const v = e.target.value;
            if (/[,;]$/.test(v)) commit(v);
            else setDraft(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (draft.trim()) commit(draft);
            } else if (e.key === "Backspace" && !draft && value.length) {
              remove(value[value.length - 1]);
            }
          }}
          onBlur={() => draft.trim() && commit(draft)}
          placeholder={value.length ? "" : "Add tags, press Enter"}
          className="min-w-20 flex-1 bg-transparent px-1 text-[13px] text-zinc-200 outline-none placeholder:text-zinc-600"
        />
      </div>
      {matches.length > 0 && (
        <div className="absolute top-full right-0 left-0 z-20 mt-1 rounded-md border border-white/8 bg-[#1c1d21] py-1 shadow-xl">
          {matches.map((s) => (
            <button
              key={s}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => commit(s)}
              className="block w-full px-2.5 py-1 text-left text-[12.5px] text-zinc-300 hover:bg-white/6"
            >
              #{s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
