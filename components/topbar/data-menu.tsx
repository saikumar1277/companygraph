"use client";

import { memo, useRef } from "react";
import { Database, Download, FileJson, FileSpreadsheet, FlaskConical, Sparkles, Trash2, Upload } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface DataMenuProps {
  hasData: boolean;
  sampleCount: number;
  onImportFile: (file: File) => void;
  onExport: (format: "csv" | "json") => void;
  onLoadSample: () => void;
  onLoadStress: () => void;
  onRemoveSample: () => void;
  onClearAll: () => void;
  /** Companies (excluding sample data) with blank fields a lookup could fill. */
  fillableCount: number;
  fillRunning: boolean;
  onFillMissing: () => void;
}

const triggerClass =
  "flex h-8 items-center gap-1.5 rounded-md border border-white/6 px-2.5 text-[12.5px] text-zinc-400 transition-colors hover:border-white/10 hover:text-zinc-200 aria-expanded:bg-white/5 disabled:opacity-40";

function DataMenuImpl(props: DataMenuProps) {
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <div className="flex items-center gap-1">
      <input
        ref={fileRef}
        type="file"
        accept=".csv,.json,text/csv,application/json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) props.onImportFile(file);
          e.target.value = "";
        }}
      />
      <button type="button" className={triggerClass} onClick={() => fileRef.current?.click()} title="Import CSV or JSON">
        <Upload className="size-3.5" />
        <span className="hidden md:inline">Import</span>
      </button>

      <DropdownMenu>
        <DropdownMenuTrigger className={triggerClass} disabled={!props.hasData} title="Export database">
          <Download className="size-3.5" />
          <span className="hidden md:inline">Export</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem className="text-[13px]" onClick={() => props.onExport("csv")}>
            <FileSpreadsheet /> Export as CSV
          </DropdownMenuItem>
          <DropdownMenuItem className="text-[13px]" onClick={() => props.onExport("json")}>
            <FileJson /> Export as JSON
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger className={triggerClass} aria-label="Data options" title="Sample data & database">
          <Database className="size-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Company details</DropdownMenuLabel>
            <DropdownMenuItem
              className="text-[13px]"
              disabled={props.fillRunning || props.fillableCount === 0}
              onClick={props.onFillMissing}
            >
              <Sparkles /> {props.fillRunning ? "Filling details…" : "Auto-fill missing details"}
              {props.fillableCount > 0 && !props.fillRunning && (
                <span className="ml-auto text-[11px] tabular-nums text-muted-foreground">{props.fillableCount}</span>
              )}
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>Sample data</DropdownMenuLabel>
            <DropdownMenuItem className="text-[13px]" onClick={props.onLoadSample}>
              <Database /> Load sample companies
            </DropdownMenuItem>
            <DropdownMenuItem className="text-[13px]" onClick={props.onLoadStress}>
              <FlaskConical /> Load 2,000 for stress test
            </DropdownMenuItem>
            <DropdownMenuItem
              className="text-[13px]"
              disabled={props.sampleCount === 0}
              onClick={props.onRemoveSample}
            >
              <Trash2 /> Remove sample data
              {props.sampleCount > 0 && (
                <span className="ml-auto text-[11px] tabular-nums text-muted-foreground">{props.sampleCount}</span>
              )}
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            className="text-[13px]"
            disabled={!props.hasData}
            onClick={props.onClearAll}
          >
            <Trash2 /> Delete all companies…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export const DataMenu = memo(DataMenuImpl);
