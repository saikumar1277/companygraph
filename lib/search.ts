import type { Company } from "@/types/company";

export interface SearchIndexEntry {
  company: Company;
  /** Lowercased name, kept separately to rank name matches first. */
  name: string;
  haystack: string;
}

export type SearchIndex = SearchIndexEntry[];

/**
 * Build a flat, pre-lowercased index. Rebuilt only when companies change;
 * each query is then a cheap linear scan of substrings, which comfortably
 * handles thousands of records per keystroke.
 */
export function buildSearchIndex(companies: readonly Company[]): SearchIndex {
  return companies.map((c) => ({
    company: c,
    name: c.name.toLowerCase(),
    haystack: [
      c.name,
      c.website,
      c.domain,
      c.notes,
      c.location,
      c.industry,
      c.tags.join(" "),
      c.contactName,
      c.contactEmail,
    ]
      .join("\u0001")
      .toLowerCase(),
  }));
}

export function tokenize(query: string): string[] {
  return query.toLowerCase().trim().split(/\s+/).filter(Boolean);
}

export interface SearchResult {
  /** Ids of every matching company. */
  ids: Set<string>;
  /** Best matches, ranked, for the results dropdown. */
  top: Company[];
}

export function searchIndex(index: SearchIndex, query: string, limit = 8): SearchResult | null {
  const tokens = tokenize(query);
  if (!tokens.length) return null;

  const ids = new Set<string>();
  const scored: Array<{ company: Company; score: number }> = [];

  for (const entry of index) {
    let ok = true;
    for (const t of tokens) {
      if (!entry.haystack.includes(t)) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    ids.add(entry.company.id);

    const first = tokens[0];
    const score = entry.name.startsWith(first) ? 0 : entry.name.includes(first) ? 1 : 2;
    scored.push({ company: entry.company, score });
  }

  scored.sort((a, b) => a.score - b.score || a.company.name.localeCompare(b.company.name));
  return { ids, top: scored.slice(0, limit).map((s) => s.company) };
}
