import type { Company, GroupBy } from "@/types/company";
import { STATUS_META } from "@/lib/constants";

export interface GraphNode {
  id: string;
  company: Company;
  radius: number;
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
  fx?: number;
  fy?: number;
}

export interface GraphLink {
  source: string | GraphNode;
  target: string | GraphNode;
  weight: number;
}

export interface GraphModel {
  nodes: GraphNode[];
  links: GraphLink[];
  adjacency: Map<string, Set<string>>;
  /** Changes only when the node set or edge set changes. */
  signature: string;
}

const MAX_LINKS_PER_NODE = 4;
const WINDOW = 8;
const MIN_SCORE = 2;

export function locationKey(location: string): string {
  return location.split(",")[0].trim().toLowerCase();
}

function similarity(a: Company, b: Company): number {
  let score = 0;
  if (a.industry && a.industry.toLowerCase() === b.industry.toLowerCase()) score += 3;
  const la = locationKey(a.location);
  if (la && la === locationKey(b.location)) score += 2;
  if (a.tags.length && b.tags.length) {
    for (const t of a.tags) if (b.tags.includes(t)) score += 2;
  }
  return score;
}

function profileKey(c: Company): string {
  return `${c.industry.toLowerCase()}|${locationKey(c.location)}|${c.tags.join(",")}`;
}

/**
 * Connect companies that share meaningful attributes (industry, location, tags).
 *
 * Naively linking every pair inside a group is O(n²) edges. Instead, members of
 * each attribute group are sorted by profile so similar companies sit next to
 * each other, candidates are drawn from a small sliding window, and each node
 * keeps only its strongest few edges. Edge count is bounded by ~K·n.
 */
export function buildLinks(companies: readonly Company[]): {
  links: GraphLink[];
  adjacency: Map<string, Set<string>>;
} {
  const groups = new Map<string, Company[]>();
  const push = (key: string, c: Company) => {
    const list = groups.get(key);
    if (list) list.push(c);
    else groups.set(key, [c]);
  };

  for (const c of companies) {
    if (c.industry) push(`i:${c.industry.toLowerCase()}`, c);
    const loc = locationKey(c.location);
    if (loc) push(`l:${loc}`, c);
    for (const t of c.tags) push(`t:${t}`, c);
  }

  const pairScores = new Map<string, number>();
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    members.sort((a, b) => profileKey(a).localeCompare(profileKey(b)));
    for (let i = 0; i < members.length; i++) {
      const a = members[i];
      const end = Math.min(members.length, i + 1 + WINDOW);
      for (let j = i + 1; j < end; j++) {
        const b = members[j];
        const key = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
        if (pairScores.has(key)) continue;
        pairScores.set(key, similarity(a, b));
      }
    }
  }

  // Per-node strongest candidates.
  const candidates = new Map<string, Array<{ other: string; key: string; score: number }>>();
  for (const [key, score] of pairScores) {
    if (score < MIN_SCORE) continue;
    const [a, b] = key.split("|");
    (candidates.get(a) ?? candidates.set(a, []).get(a)!).push({ other: b, key, score });
    (candidates.get(b) ?? candidates.set(b, []).get(b)!).push({ other: a, key, score });
  }

  const kept = new Set<string>();
  for (const list of candidates.values()) {
    list.sort((x, y) => y.score - x.score || x.other.localeCompare(y.other));
    for (let i = 0; i < Math.min(MAX_LINKS_PER_NODE, list.length); i++) kept.add(list[i].key);
  }

  const links: GraphLink[] = [];
  const adjacency = new Map<string, Set<string>>();
  const sortedKeys = [...kept].sort();
  for (const key of sortedKeys) {
    const [a, b] = key.split("|");
    links.push({ source: a, target: b, weight: pairScores.get(key) ?? MIN_SCORE });
    (adjacency.get(a) ?? adjacency.set(a, new Set()).get(a)!).add(b);
    (adjacency.get(b) ?? adjacency.set(b, new Set()).get(b)!).add(a);
  }

  return { links, adjacency };
}

export function nodeRadius(degree: number): number {
  return 3.4 + Math.min(Math.sqrt(degree), 3) * 0.95;
}

export function clusterKey(company: Company, groupBy: GroupBy): string | null {
  switch (groupBy) {
    case "industry":
      return company.industry || "Other";
    case "location": {
      const city = company.location.split(",")[0].trim();
      return city || "Unknown";
    }
    case "status":
      return STATUS_META[company.status].label;
    case "tags":
      return company.tags[0] ?? "Untagged";
    case "none":
      return null;
  }
}

export interface ClusterLayout {
  centers: Map<string, { x: number; y: number }>;
  keyOf: Map<string, string>;
}

/**
 * Place cluster centers on a phyllotaxis spiral (largest clusters in the middle)
 * so groups spread evenly without overlapping.
 */
export function layoutClusters(nodes: readonly GraphNode[], groupBy: GroupBy): ClusterLayout | null {
  if (groupBy === "none") return null;
  const keyOf = new Map<string, string>();
  const sizes = new Map<string, number>();
  for (const n of nodes) {
    const key = clusterKey(n.company, groupBy);
    if (!key) continue;
    keyOf.set(n.id, key);
    sizes.set(key, (sizes.get(key) ?? 0) + 1);
  }
  const ordered = [...sizes.entries()].sort((a, b) => b[1] - a[1]);
  const avg = nodes.length / Math.max(1, ordered.length);
  const spacing = 95 + Math.sqrt(avg) * 26;
  const golden = Math.PI * (3 - Math.sqrt(5));
  const centers = new Map<string, { x: number; y: number }>();
  ordered.forEach(([key], i) => {
    const r = spacing * Math.sqrt(i + (i === 0 ? 0 : 0.6));
    centers.set(key, { x: Math.cos(i * golden) * r, y: Math.sin(i * golden) * r });
  });
  return { centers, keyOf };
}

export function nodeColor(company: Company): string {
  return STATUS_META[company.status].color;
}
