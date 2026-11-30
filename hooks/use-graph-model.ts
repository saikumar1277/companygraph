"use client";

import { useMemo, useRef } from "react";
import type { Company } from "@/types/company";
import { buildLinks, nodeRadius, type GraphLink, type GraphModel, type GraphNode } from "@/lib/graph";

/**
 * Turn companies into a force-graph model while keeping node objects stable.
 *
 * - Node objects are cached by id so positions/velocities survive updates.
 * - When only non-structural fields change (notes, dates, status…), the
 *   previous graphData object is reused and nodes are updated in place, so
 *   the simulation is not reheated on every autosave.
 */
export function useGraphModel(companies: readonly Company[]): GraphModel {
  const cache = useRef(new Map<string, GraphNode>());
  const previous = useRef<GraphModel | null>(null);

  return useMemo(() => {
    const { links, adjacency } = buildLinks(companies);
    const nodeCache = cache.current;
    const ids = new Set<string>();

    const nodes: GraphNode[] = companies.map((company) => {
      ids.add(company.id);
      const degree = adjacency.get(company.id)?.size ?? 0;
      const existing = nodeCache.get(company.id);
      if (existing) {
        existing.company = company;
        existing.radius = nodeRadius(degree);
        return existing;
      }
      const node: GraphNode = { id: company.id, company, radius: nodeRadius(degree) };
      nodeCache.set(company.id, node);
      return node;
    });

    for (const id of nodeCache.keys()) if (!ids.has(id)) nodeCache.delete(id);

    const signature =
      nodes.map((n) => n.id).join(",") +
      "#" +
      links.map((l) => `${l.source as string}-${l.target as string}`).join(",");

    const prev = previous.current;
    if (prev && prev.signature === signature) {
      // Same structure: keep the identical arrays so react-force-graph doesn't reheat.
      const model: GraphModel = { ...prev, adjacency };
      previous.current = model;
      return model;
    }

    const model: GraphModel = { nodes, links: links as GraphLink[], adjacency, signature };
    previous.current = model;
    return model;
  }, [companies]);
}
