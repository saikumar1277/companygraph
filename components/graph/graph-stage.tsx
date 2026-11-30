"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { Database, Plus } from "lucide-react";
import type { CompanyStatus, GroupBy, QuickFilter } from "@/types/company";
import type { GraphModel } from "@/lib/graph";
import type { GraphController } from "@/components/graph/network-graph";
import { GraphControls } from "@/components/graph/graph-controls";
import { GraphLegend } from "@/components/graph/graph-legend";
import { StatsBar, type Stats } from "@/components/graph/stats-bar";
import { Button } from "@/components/ui/button";

// The force graph touches `window`, so it must only load in the browser.
const NetworkGraph = dynamic(() => import("@/components/graph/network-graph"), {
  ssr: false,
  loading: () => <div className="absolute inset-0 animate-pulse bg-[#151619]" />,
});

interface GraphStageProps {
  model: GraphModel;
  groupBy: GroupBy;
  onGroupByChange: (g: GroupBy) => void;
  matchIds: Set<string> | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  controller: React.RefObject<GraphController | null>;
  stats: Stats;
  statusCounts: Record<CompanyStatus, number>;
  activeStatuses: CompanyStatus[];
  onToggleStatus: (s: CompanyStatus) => void;
  quickFilter: QuickFilter | null;
  onQuickFilter: (q: QuickFilter | null) => void;
  /** Total companies in the DB (vs. visible after filters). */
  totalCount: number;
  onAddCompany: () => void;
  onLoadSample: () => void;
  onClearFilters: () => void;
}

export function GraphStage(props: GraphStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onChange = () => setIsFullscreen(document.fullscreenElement === stageRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stageRef.current?.requestFullscreen();
    } catch {
      // Fullscreen can be denied (iframe, permissions); fail silently.
    }
  }, []);

  const { controller } = props;
  const zoomIn = useCallback(() => controller.current?.zoomIn(), [controller]);
  const zoomOut = useCallback(() => controller.current?.zoomOut(), [controller]);
  const reset = useCallback(() => controller.current?.reset(), [controller]);

  const isEmptyDb = props.totalCount === 0;
  const isEmptyView = !isEmptyDb && props.model.nodes.length === 0;

  return (
    <div ref={stageRef} className="relative h-full w-full overflow-hidden bg-[#151619]">
      <NetworkGraph
        model={props.model}
        groupBy={props.groupBy}
        matchIds={props.matchIds}
        selectedId={props.selectedId}
        onSelect={props.onSelect}
        controller={controller}
      />

      {/* Overlays */}
      <div className="pointer-events-none absolute inset-0 z-10">
        <div className="absolute top-3 right-48 left-3">
          <StatsBar stats={props.stats} active={props.quickFilter} onSelect={props.onQuickFilter} />
        </div>
        <div className="absolute bottom-3 left-3">
          <GraphLegend counts={props.statusCounts} active={props.activeStatuses} onToggle={props.onToggleStatus} />
        </div>
        <div className="absolute top-3 right-3">
          <GraphControls
            onZoomIn={zoomIn}
            onZoomOut={zoomOut}
            onReset={reset}
            onToggleFullscreen={toggleFullscreen}
            isFullscreen={isFullscreen}
            groupBy={props.groupBy}
            onGroupByChange={props.onGroupByChange}
          />
        </div>

        {isEmptyDb && (
          <div className="pointer-events-auto absolute inset-0 flex items-center justify-center">
            <div className="max-w-sm text-center">
              <div className="mx-auto mb-4 size-2.5 rounded-full bg-[#4f8cff] shadow-[0_0_24px_6px] shadow-[#4f8cff]/50" />
              <h2 className="text-sm font-medium text-zinc-200">Your company graph is empty</h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-500">
                Add companies as you research them. Related companies link up automatically by industry, location and tags.
              </p>
              <div className="mt-5 flex items-center justify-center gap-2">
                <Button size="sm" onClick={props.onAddCompany}>
                  <Plus /> Add company
                </Button>
                <Button size="sm" variant="outline" onClick={props.onLoadSample}>
                  <Database /> Load sample data
                </Button>
              </div>
            </div>
          </div>
        )}

        {isEmptyView && (
          <div className="pointer-events-auto absolute inset-0 flex items-center justify-center">
            <div className="text-center">
              <p className="text-[13px] text-zinc-500">No companies match the current filters.</p>
              <Button size="sm" variant="ghost" className="mt-2 text-zinc-300" onClick={props.onClearFilters}>
                Clear filters
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
