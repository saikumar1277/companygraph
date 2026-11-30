import {
  COMPANY_SIZES,
  COMPANY_STATUSES,
  type Company,
  type CompanySize,
  type CompanyStatus,
  type Filters,
  type QuickFilter,
} from "@/types/company";

export function normalizeTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const tag = raw.trim().replace(/^#/, "").replace(/\s+/g, " ").toLowerCase();
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
  }
  return out;
}

export function parseTagList(raw: unknown): string[] {
  if (Array.isArray(raw)) return normalizeTags(raw.map(String));
  if (typeof raw !== "string") return [];
  return normalizeTags(raw.split(/[;,|]/));
}

const STATUS_ALIASES: Record<string, CompanyStatus> = {
  offerreceived: "offer",
  offered: "offer",
  interview: "interviewing",
  interviews: "interviewing",
  applied: "applied",
  application: "applied",
  reject: "rejected",
  declined: "rejected",
  research: "researched",
  contact: "contacted",
  interest: "interested",
  visit: "visited",
};

export function parseStatus(raw: unknown): CompanyStatus {
  const key = String(raw ?? "").toLowerCase().replace(/[^a-z]/g, "");
  if ((COMPANY_STATUSES as readonly string[]).includes(key)) return key as CompanyStatus;
  return STATUS_ALIASES[key] ?? "visited";
}

export function parseSize(raw: unknown): CompanySize | "" {
  const value = String(raw ?? "").replace(/\s/g, "");
  return (COMPANY_SIZES as readonly string[]).includes(value) ? (value as CompanySize) : "";
}

const CLOSED_STATUSES: ReadonlySet<CompanyStatus> = new Set(["offer", "rejected"]);
const APPLIED_STATUSES: ReadonlySet<CompanyStatus> = new Set(["applied", "interviewing", "offer"]);

export const QUICK_FILTER_PREDICATES: Record<QuickFilter, (c: Company) => boolean> = {
  researched: (c) => c.status === "researched",
  applied: (c) => APPLIED_STATUSES.has(c.status) || (Boolean(c.applicationDate) && c.status !== "rejected"),
  contacted: (c) => c.status === "contacted",
  interviewing: (c) => c.status === "interviewing",
  followups: (c) => Boolean(c.followUpDate) && !CLOSED_STATUSES.has(c.status),
};

export function matchesFilters(company: Company, filters: Filters): boolean {
  if (filters.statuses.length && !filters.statuses.includes(company.status)) return false;
  if (filters.industries.length && !filters.industries.includes(company.industry)) return false;
  if (filters.tags.length && !filters.tags.some((t) => company.tags.includes(t))) return false;
  if (filters.quick && !QUICK_FILTER_PREDICATES[filters.quick](company)) return false;
  return true;
}

export function activeFilterCount(filters: Filters): number {
  return (
    filters.statuses.length +
    filters.industries.length +
    filters.tags.length +
    (filters.quick ? 1 : 0)
  );
}

/** Count values for a string field, most common first. */
export function countValues(
  companies: readonly Company[],
  pick: (c: Company) => string | readonly string[],
): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const c of companies) {
    const value = pick(c);
    const values = typeof value === "string" ? [value] : value;
    for (const v of values) {
      if (!v) continue;
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
