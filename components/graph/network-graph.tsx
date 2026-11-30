"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import ForceGraph2D, { type ForceGraphMethods, type LinkObject, type NodeObject } from "react-force-graph-2d";
import { forceCollide } from "d3-force";
import type { GroupBy } from "@/types/company";
import { GRAPH_COLORS, STATUS_META } from "@/lib/constants";
import { layoutClusters, type GraphLink, type GraphModel, type GraphNode } from "@/lib/graph";
import { useElementSize } from "@/hooks/use-element-size";
import { NodePreview } from "@/components/graph/node-preview";

export interface GraphController {
  zoomIn: () => void;
  zoomOut: () => void;
  reset: () => void;
  focus: (id: string) => void;
}

interface NetworkGraphProps {
  model: GraphModel;
  groupBy: GroupBy;
  /** Ids matching the current search, or null when not searching. */
  matchIds: Set<string> | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  controller: RefObject<GraphController | null>;
}

type FGNode = NodeObject<GraphNode>;
type FGLink = LinkObject<GraphNode, GraphLink>;
type FGMethods = ForceGraphMethods<FGNode, FGLink>;

const TAU = Math.PI * 2;
const GLOW_SPRITE_SIZE = 64;

/** Pre-rendered radial glow per color; drawImage is far cheaper than gradients per frame. */
const glowCache = new Map<string, HTMLCanvasElement>();
function glowSprite(color: string): HTMLCanvasElement {
  const cached = glowCache.get(color);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = GLOW_SPRITE_SIZE;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const half = GLOW_SPRITE_SIZE / 2;
    const g = ctx.createRadialGradient(half, half, 0, half, half, half);
    g.addColorStop(0, `${color}aa`);
    g.addColorStop(0.35, `${color}40`);
    g.addColorStop(1, `${color}00`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, GLOW_SPRITE_SIZE, GLOW_SPRITE_SIZE);
  }
  glowCache.set(color, canvas);
  return canvas;
}

let cachedFont: string | null = null;
/** Canvas can't resolve CSS variables, so read the resolved body font once. */
function canvasFont(): string {
  if (!cachedFont) cachedFont = getComputedStyle(document.body).fontFamily || "ui-sans-serif, system-ui, sans-serif";
  return cachedFont;
}

function endpointId(end: FGLink["source"]): string {
  return typeof end === "object" && end !== null ? String((end as FGNode).id) : String(end);
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * force-graph re-applies its default zoom after updates while the zoom level is
 * untouched, which can cancel an animated zoomToFit. A tiny instant zoom first
 * marks the view as user-positioned.
 */
function fitView(fg: FGMethods | undefined, duration = 700) {
  if (!fg) return;
  fg.zoom(fg.zoom() * 1.0001, 0);
  fg.zoomToFit(duration, 80);
}

/** Custom d3 force pulling each node toward its cluster center. */
function clusterForce(
  getTarget: (node: FGNode) => { x: number; y: number } | undefined,
  strength: number,
) {
  let nodes: FGNode[] = [];
  const force = (alpha: number) => {
    const k = strength * alpha;
    for (const node of nodes) {
      const target = getTarget(node);
      if (!target || node.x === undefined || node.y === undefined) continue;
      node.vx = (node.vx ?? 0) + (target.x - node.x) * k;
      node.vy = (node.vy ?? 0) + (target.y - node.y) * k;
    }
  };
  force.initialize = (n: FGNode[]) => {
    nodes = n;
  };
  return force;
}

function NetworkGraphImpl({ model, groupBy, matchIds, selectedId, onSelect, controller }: NetworkGraphProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const fgRef = useRef<FGMethods | undefined>(undefined);
  const { width, height } = useElementSize(wrapperRef);
  const ready = width > 0 && height > 0;
  const [hovered, setHovered] = useState<GraphNode | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const lastFitCount = useRef(0);

  const nodeCount = model.nodes.length;
  const graphData = useMemo(() => ({ nodes: model.nodes, links: model.links }), [model.nodes, model.links]);

  // Cluster layout depends on which cluster each node belongs to.
  const clusterSignature = useMemo(() => {
    if (groupBy === "none") return "none";
    const layout = layoutClusters(model.nodes, groupBy);
    return `${groupBy}:${[...(layout?.keyOf.entries() ?? [])].map(([id, k]) => `${id}=${k}`).join(",")}`;
    // model.signature + company changes are captured via model identity.
  }, [model, groupBy]);

  const layoutRef = useRef<ReturnType<typeof layoutClusters>>(null);

  // Configure physics whenever structure or grouping changes.
  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;
    const layout = layoutClusters(model.nodes, groupBy);
    layoutRef.current = layout;
    // Seed brand-new nodes at their cluster center so they don't fly in from the origin.
    for (const node of model.nodes) {
      if (node.x !== undefined) continue;
      const key = layout?.keyOf.get(node.id);
      const c = key ? layout?.centers.get(key) : undefined;
      const jitter = () => (Math.random() - 0.5) * 40;
      node.x = (c?.x ?? 0) + jitter();
      node.y = (c?.y ?? 0) + jitter();
    }
    const sameCluster = (l: FGLink) =>
      !layout || layout.keyOf.get(endpointId(l.source)) === layout.keyOf.get(endpointId(l.target));

    const large = nodeCount > 1200;
    fg.d3Force("charge")?.strength(large ? -20 : nodeCount > 400 ? -28 : -55).distanceMax(large ? 180 : 260);
    fg.d3Force("link")
      ?.distance((l: FGLink) => (sameCluster(l) ? 40 - Math.min((l as GraphLink).weight, 7) * 2.5 : 90))
      // Links across clusters stay visible but barely pull, so groups can separate.
      .strength((l: FGLink) =>
        !sameCluster(l) ? 0.006 : (groupBy === "none" ? 0.12 : 0.05) + Math.min((l as GraphLink).weight, 7) * 0.012,
      );
    fg.d3Force("collide", forceCollide<FGNode>((n) => (n as GraphNode).radius + (nodeCount < 300 ? 9 : 4)).iterations(1));
    fg.d3Force(
      "cluster",
      clusterForce((n) => {
        const key = layout?.keyOf.get(String(n.id));
        return key ? layout?.centers.get(key) : undefined;
      }, groupBy === "none" ? 0 : 0.14),
    );
    // Gentle centering when not clustering, so disconnected nodes don't drift away.
    fg.d3Force("center", null);
    fg.d3Force(
      "gravity",
      clusterForce(() => ({ x: 0, y: 0 }), groupBy === "none" ? 0.012 : 0.002),
    );
    fg.d3ReheatSimulation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, clusterSignature, model.signature, nodeCount]);

  const hoverNeighbors = useMemo(
    () => (hovered ? model.adjacency.get(hovered.id) ?? new Set<string>() : null),
    [hovered, model.adjacency],
  );

  const labelThreshold = nodeCount < 100 ? 0.3 : nodeCount < 300 ? 0.75 : nodeCount < 1000 ? 1.3 : 2.1;

  const isDimmed = useCallback(
    (id: string) => {
      if (matchIds && !matchIds.has(id)) return true;
      if (hovered && hoverNeighbors && id !== hovered.id && !hoverNeighbors.has(id)) return true;
      return false;
    },
    [matchIds, hovered, hoverNeighbors],
  );

  const paintNode = useCallback(
    (raw: FGNode, ctx: CanvasRenderingContext2D, scale: number) => {
      const node = raw as GraphNode;
      const x = node.x ?? 0;
      const y = node.y ?? 0;
      const color = STATUS_META[node.company.status].color;
      const dimmed = isDimmed(node.id);
      const selected = node.id === selectedId;
      const emphasized = selected || hovered?.id === node.id || (matchIds !== null && !dimmed);
      const r = node.radius;

      // Glow (skipped for dimmed nodes — invisible anyway and the main per-node cost)
      if (!dimmed) {
        const glow = r * (emphasized ? 6.5 : 4.8);
        ctx.globalAlpha = emphasized ? 1 : 0.7;
        ctx.drawImage(glowSprite(color), x - glow / 2, y - glow / 2, glow, glow);
      }

      // Core
      ctx.globalAlpha = dimmed ? 0.18 : 1;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();

      if (selected) {
        ctx.strokeStyle = "rgba(255,255,255,0.9)";
        ctx.lineWidth = 1.4 / scale;
        ctx.beginPath();
        ctx.arc(x, y, r + 2.6 / scale + 1, 0, TAU);
        ctx.stroke();
      }

      // Label: fades in with zoom, always shown for emphasized nodes.
      const fade = Math.min(1, Math.max(0, (scale - labelThreshold) / 0.5));
      const labelAlpha = dimmed ? 0 : emphasized ? 1 : fade;
      if (labelAlpha > 0.02) {
        const fontSize = Math.min(11.5 / scale, r * 3.4);
        ctx.globalAlpha = labelAlpha * (emphasized ? 1 : 0.85);
        ctx.font = `${emphasized ? 500 : 400} ${fontSize}px ${canvasFont()}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillStyle = emphasized ? "#f2f4f8" : GRAPH_COLORS.label;
        ctx.fillText(truncate(node.company.name, 28), x, y + r + 2.5 / scale + 1);
      }
      ctx.globalAlpha = 1;
    },
    [isDimmed, selectedId, hovered, matchIds, labelThreshold],
  );

  const paintPointerArea = useCallback((raw: FGNode, color: string, ctx: CanvasRenderingContext2D) => {
    const node = raw as GraphNode;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(node.x ?? 0, node.y ?? 0, node.radius + 3, 0, TAU);
    ctx.fill();
  }, []);

  const linkColor = useCallback(
    (link: FGLink) => {
      const a = endpointId(link.source);
      const b = endpointId(link.target);
      if (hovered) {
        return a === hovered.id || b === hovered.id ? GRAPH_COLORS.linkHighlight : GRAPH_COLORS.linkDim;
      }
      if (matchIds) {
        return matchIds.has(a) && matchIds.has(b) ? GRAPH_COLORS.linkHighlight : GRAPH_COLORS.linkDim;
      }
      if (selectedId && (a === selectedId || b === selectedId)) return GRAPH_COLORS.linkHighlight;
      const layout = layoutRef.current;
      if (layout && layout.keyOf.get(a) !== layout.keyOf.get(b)) return GRAPH_COLORS.linkCross;
      return GRAPH_COLORS.link;
    },
    [hovered, matchIds, selectedId],
  );

  const linkWidth = useCallback(
    (link: FGLink) => {
      const a = endpointId(link.source);
      const b = endpointId(link.target);
      const active = hovered ? a === hovered.id || b === hovered.id : selectedId ? a === selectedId || b === selectedId : false;
      return active ? 1.1 : 0.5;
    },
    [hovered, selectedId],
  );

  // Faint cluster labels at each group's centroid.
  const paintClusters = useCallback(
    (ctx: CanvasRenderingContext2D, scale: number) => {
      const layout = layoutRef.current;
      if (!layout || groupBy === "none") return;
      const sums = new Map<string, { x: number; y: number; n: number; minY: number }>();
      for (const node of model.nodes) {
        const key = layout.keyOf.get(node.id);
        if (!key || node.x === undefined || node.y === undefined) continue;
        const s = sums.get(key);
        if (s) {
          s.x += node.x;
          s.y += node.y;
          s.n += 1;
          if (node.y < s.minY) s.minY = node.y;
        } else sums.set(key, { x: node.x, y: node.y, n: 1, minY: node.y });
      }
      const fontSize = Math.max(13 / scale, 4);
      ctx.font = `500 ${fontSize}px ${canvasFont()}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillStyle = GRAPH_COLORS.cluster;
      for (const [key, s] of sums) {
        if (s.n < 2) continue;
        const cx = s.x / s.n;
        const cy = s.y / s.n;
        // Place label just above the cluster's top edge, but not too far from its centroid.
        const labelY = Math.max(s.minY - 14 / scale, cy - 140);
        ctx.fillText(key.toUpperCase(), cx, labelY);
      }
    },
    [groupBy, model.nodes],
  );

  const handleHover = useCallback((node: FGNode | null) => {
    setHovered((node as GraphNode | null) ?? null);
    if (wrapperRef.current) wrapperRef.current.style.cursor = node ? "pointer" : "default";
  }, []);

  const handleClick = useCallback((node: FGNode) => onSelect(String(node.id)), [onSelect]);
  const handleBackgroundClick = useCallback(() => onSelect(null), [onSelect]);

  // Re-fit the view when the node set changes a lot (first load, import, filters).
  const needsFit = useRef(true);
  useEffect(() => {
    if (!ready) return;
    const last = lastFitCount.current;
    if (last !== 0 && Math.abs(nodeCount - last) / Math.max(nodeCount, last, 1) <= 0.2) return;
    needsFit.current = true;
    const t = setTimeout(() => {
      lastFitCount.current = nodeCount;
      fitView(fgRef.current);
    }, 1500);
    return () => clearTimeout(t);
  }, [nodeCount, ready]);

  const handleEngineStop = useCallback(() => {
    if (!needsFit.current || !nodeCount) return;
    needsFit.current = false;
    lastFitCount.current = nodeCount;
    fitView(fgRef.current);
  }, [nodeCount]);

  // Imperative API for the floating controls & search focus.
  useEffect(() => {
    const focusWithRetry = (id: string, attempt = 0) => {
      const fg = fgRef.current;
      const node = model.nodes.find((n) => n.id === id);
      if (!fg || !node) return;
      if (node.x === undefined || node.y === undefined) {
        if (attempt < 10) setTimeout(() => focusWithRetry(id, attempt + 1), 120);
        return;
      }
      fg.centerAt(node.x, node.y, 700);
      fg.zoom(Math.max(fg.zoom(), 2.8), 700);
    };
    controller.current = {
      zoomIn: () => fgRef.current?.zoom(fgRef.current.zoom() * 1.45, 250),
      zoomOut: () => fgRef.current?.zoom(fgRef.current.zoom() / 1.45, 250),
      reset: () => fitView(fgRef.current),
      focus: (id) => focusWithRetry(id),
    };
  }, [controller, model.nodes]);

  // Position the hover preview next to the cursor without re-rendering React.
  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const el = previewRef.current;
    const wrap = wrapperRef.current;
    if (!el || !wrap) return;
    const rect = wrap.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const flipX = px + 280 > rect.width;
    const flipY = py + 170 > rect.height;
    el.style.transform = `translate(${flipX ? px - 16 - el.offsetWidth : px + 16}px, ${
      flipY ? py - 12 - el.offsetHeight : py + 16
    }px)`;
  }, []);

  return (
    <div ref={wrapperRef} className="absolute inset-0" onPointerMove={handlePointerMove}>
      {ready && (
        <ForceGraph2D<GraphNode, GraphLink>
          ref={fgRef as React.MutableRefObject<FGMethods | undefined>}
          width={width}
          height={height}
          graphData={graphData}
          backgroundColor={GRAPH_COLORS.background}
          nodeId="id"
          nodeCanvasObject={paintNode}
          nodePointerAreaPaint={paintPointerArea}
          linkColor={linkColor}
          linkWidth={linkWidth}
          onRenderFramePre={paintClusters}
          onNodeHover={handleHover}
          onNodeClick={handleClick}
          onBackgroundClick={handleBackgroundClick}
          onEngineStop={handleEngineStop}
          enableNodeDrag
          minZoom={0.05}
          maxZoom={14}
          d3AlphaDecay={nodeCount > 1500 ? 0.035 : 0.022}
          d3VelocityDecay={0.32}
          cooldownTime={nodeCount > 1500 ? 7000 : 9000}
          warmupTicks={nodeCount < 400 ? 60 : nodeCount < 1500 ? 25 : 8}
        />
      )}
      <NodePreview ref={previewRef} node={hovered} />
    </div>
  );
}

export const NetworkGraph = memo(NetworkGraphImpl);
export default NetworkGraph;
