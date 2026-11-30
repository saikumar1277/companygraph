import type { CompanyInput } from "@/types/company";
import type { EnrichedDetails } from "@/lib/enrich/types";
import { safeHttpUrl } from "@/lib/url";

/** Company fields that a homepage lookup can fill. */
export const ENRICH_FIELDS = [
  "name",
  "notes",
  "careersUrl",
  "linkedinUrl",
  "industry",
  "location",
  "size",
  "logoUrl",
] as const;

export type EnrichField = (typeof ENRICH_FIELDS)[number];
export type EnrichPatch = Partial<Pick<CompanyInput, EnrichField>>;

export const ENRICH_FIELD_LABELS: Record<EnrichField, string> = {
  name: "name",
  notes: "description",
  careersUrl: "careers page",
  linkedinUrl: "LinkedIn",
  industry: "industry",
  location: "location",
  size: "size",
  logoUrl: "logo",
};

/** Map looked-up details onto company fields, dropping anything unusable. */
export function detailsToPatch(details: EnrichedDetails): EnrichPatch {
  const patch: EnrichPatch = {};
  const text = (v: string | undefined) => (v ?? "").trim();
  if (text(details.name)) patch.name = text(details.name);
  if (text(details.description)) patch.notes = text(details.description);
  if (safeHttpUrl(details.careersUrl)) patch.careersUrl = safeHttpUrl(details.careersUrl);
  if (safeHttpUrl(details.linkedinUrl)) patch.linkedinUrl = safeHttpUrl(details.linkedinUrl);
  if (text(details.industry)) patch.industry = text(details.industry);
  if (text(details.location)) patch.location = text(details.location);
  if (details.size) patch.size = details.size;
  if (safeHttpUrl(details.logoUrl)) patch.logoUrl = safeHttpUrl(details.logoUrl);
  return patch;
}

function isBlank(value: unknown): boolean {
  return typeof value !== "string" || value.trim() === "";
}

interface PlanOptions {
  /** Whether the name may be overwritten (it is still a placeholder). */
  canReplaceName: boolean;
  /**
   * Values that an earlier auto-fill put in place. A field whose current value
   * still equals its entry here may be replaced, because the user hasn't touched it.
   */
  replaceable?: EnrichPatch;
}

/**
 * Decide which fields to fill. Never overwrites a value the user entered:
 * only blank fields (or untouched earlier auto-fills) are eligible.
 */
export function planFill(current: Pick<CompanyInput, EnrichField>, details: EnrichedDetails, opts: PlanOptions): EnrichPatch {
  const incoming = detailsToPatch(details);
  const patch: EnrichPatch = {};
  for (const field of ENRICH_FIELDS) {
    const value = incoming[field];
    if (value === undefined) continue;
    const now = current[field];
    if (value === now) continue;
    const eligible =
      field === "name"
        ? opts.canReplaceName
        : isBlank(now) || (opts.replaceable !== undefined && opts.replaceable[field] === now);
    if (eligible) (patch as Record<EnrichField, unknown>)[field] = value;
  }
  return patch;
}

/** "careers page, LinkedIn and description" */
export function describeFields(fields: readonly EnrichField[]): string {
  const labels = fields.map((f) => ENRICH_FIELD_LABELS[f]);
  if (labels.length <= 1) return labels.join("");
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}
