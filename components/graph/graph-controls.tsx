"use client";

import { memo, type ReactNode } from "react";
import { Maximize, Minimize, Minus, Plus, Scan } from "lucide-react";
import type { GroupBy } from "@/types/company";
import { GROUP_BY_LABELS } from "@/lib/constants";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface GraphControlsProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  onToggleFullscreen: () => void;
  isFullscreen: boolean;
  groupBy: GroupBy;
  onGroupByChange: (value: GroupBy) => void;
}

const GROUP_OPTIONS = (Object.keys(GROUP_BY_LABELS) as GroupBy[]).map((value) => ({
  value,
  label: GROUP_BY_LABELS[value],
}));

function ControlButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            onClick={onClick}
            aria-label={label}
            className="flex size-8 items-center justify-center text-zinc-400 transition-colors hover:bg-white/6 hover:text-zinc-100 [&_svg]:size-4"
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="left">{label}</TooltipContent>
    </Tooltip>
  );
}

function GraphControlsImpl({
  onZoomIn,
  onZoomOut,
  onReset,
  onToggleFullscreen,
  isFullscreen,
  groupBy,
  onGroupByChange,
}: GraphControlsProps) {
  return (
    <div className="pointer-events-auto flex flex-col items-end gap-2">
      <Select
        value={groupBy}
        items={GROUP_OPTIONS}
        onValueChange={(v) => v && onGroupByChange(v as GroupBy)}
      >
        <SelectTrigger
          size="sm"
          aria-label="Group nodes by"
          className="border-white/6 bg-[#1a1b1f]/80 text-xs text-zinc-300 backdrop-blur-md dark:bg-[#1a1b1f]/80"
        >
          <span className="text-zinc-500">Group</span>
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end" alignItemWithTrigger={false} className="min-w-40">
          {GROUP_OPTIONS.map((o) => (
            <SelectItem key={o.value} value={o.value} className="text-xs">
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div className="flex flex-col overflow-hidden rounded-lg border border-white/6 bg-[#1a1b1f]/80 backdrop-blur-md">
        <ControlButton label="Zoom in" onClick={onZoomIn}>
          <Plus />
        </ControlButton>
        <ControlButton label="Zoom out" onClick={onZoomOut}>
          <Minus />
        </ControlButton>
        <ControlButton label="Reset view" onClick={onReset}>
          <Scan />
        </ControlButton>
        <ControlButton label={isFullscreen ? "Exit fullscreen" : "Fullscreen"} onClick={onToggleFullscreen}>
          {isFullscreen ? <Minimize /> : <Maximize />}
        </ControlButton>
      </div>
    </div>
  );
}

export const GraphControls = memo(GraphControlsImpl);
