/**
 * Pure company validation/normalisation shared by the browser and the server,
 * so both sides apply exactly the same rules.
 */
import { COMPANY_SIZES, COMPANY_STATUSES, type Company, type CompanyInput } from "@/types/company";
import { isValidOptionalEmail, isValidOptionalUrl, normalizeDomain, normalizeWebsite, safeHttpUrl } from "@/lib/url";
import { normalizeTags } from "@/lib/company";
import { todayIso } from "@/lib/dates";

export class DuplicateCompanyError extends Error {
  constructor(
    public readonly domain: string,
    public readonly existing: Company | undefined,
  ) {
    super(existing ? `${existing.name} already uses ${domain}` : `A company with domain ${domain} already exists`);
    this.name = "DuplicateCompanyError";
  }
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

export function newId(): string {
  return crypto.randomUUID();
}

const TEXT_LIMITS = {
  name: 200,
  website: 2048,
  careersUrl: 2048,
  linkedinUrl: 2048,
  location: 200,
  industry: 100,
  contactName: 200,
  contactEmail: 320,
  notes: 20000,
  logoUrl: 2048,
} as const satisfies Partial<Record<keyof CompanyInput, number>>;

const DATE_FIELDS = ["dateAdded", "lastVisited", "applicationDate", "followUpDate"] as const;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Check and clean untrusted company input (e.g. a request body).
 * With `partial`, only the keys present are checked; otherwise name and website are required.
 * With `lenient` (imports), bad optional values are blanked instead of rejecting the record.
 */
export function sanitizeInput(raw: unknown, partial: boolean, lenient = false): Partial<CompanyInput> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new ValidationError("Invalid company data");
  const r = raw as Record<string, unknown>;
  const out: Partial<CompanyInput> = {};

  for (const [key, limit] of Object.entries(TEXT_LIMITS) as Array<[keyof typeof TEXT_LIMITS, number]>) {
    if (!(key in r) || r[key] === undefined) continue;
    const value = r[key] ?? "";
    if (typeof value !== "string") {
      if (lenient && (typeof value === "number" || typeof value === "boolean")) {
        out[key] = String(value).trim();
        continue;
      }
      throw new ValidationError(`${key} must be text`);
    }
    if (value.length > limit && !lenient) throw new ValidationError(`${key} is too long`);
    const text = value.slice(0, limit);
    out[key] = key === "notes" ? text : text.trim();
  }

  if ("status" in r && r.status !== undefined) {
    if (COMPANY_STATUSES.includes(r.status as never)) out.status = r.status as CompanyInput["status"];
    else if (!lenient) throw new ValidationError("Unknown status");
  }
  if ("size" in r && r.size !== undefined) {
    if (r.size === "" || COMPANY_SIZES.includes(r.size as never)) out.size = r.size as CompanyInput["size"];
    else if (!lenient) throw new ValidationError("Unknown company size");
  }
  if ("tags" in r && r.tags !== undefined) {
    const valid = Array.isArray(r.tags) ? r.tags.filter((t): t is string => typeof t === "string" && t.length <= 60) : [];
    if (!lenient && (!Array.isArray(r.tags) || r.tags.length > 50 || valid.length !== r.tags.length)) {
      throw new ValidationError("Tags must be a list of short words");
    }
    out.tags = normalizeTags(valid.slice(0, 50));
  }
  for (const key of DATE_FIELDS) {
    if (!(key in r) || r[key] === undefined) continue;
    const value = r[key] ?? "";
    if (typeof value === "string" && (value === "" || ISO_DATE_RE.test(value))) out[key] = value;
    else if (lenient) out[key] = "";
    else throw new ValidationError(`${key} must be a date`);
  }

  if (out.name !== undefined && !out.name) throw new ValidationError("Company name is required");
  if (out.website !== undefined) {
    if (!out.website) throw new ValidationError("Website URL is required");
    if (!normalizeDomain(out.website)) throw new ValidationError("Website URL is not valid");
  }
  const optional: Array<[keyof CompanyInput & ("careersUrl" | "linkedinUrl" | "contactEmail"), boolean, string]> = [
    ["careersUrl", Boolean(out.careersUrl) && !isValidOptionalUrl(out.careersUrl ?? ""), "Careers URL is not valid"],
    ["linkedinUrl", Boolean(out.linkedinUrl) && !isValidOptionalUrl(out.linkedinUrl ?? ""), "LinkedIn URL is not valid"],
    ["contactEmail", Boolean(out.contactEmail) && !isValidOptionalEmail(out.contactEmail ?? ""), "Contact email is not valid"],
  ];
  for (const [key, bad, message] of optional) {
    if (!bad) continue;
    if (!lenient) throw new ValidationError(message);
    out[key] = "";
  }
  if (out.logoUrl !== undefined) out.logoUrl = safeHttpUrl(out.logoUrl);

  if (!partial) {
    if (!out.name) throw new ValidationError("Company name is required");
    if (!out.website) throw new ValidationError("Website URL is required");
  }
  return out;
}

/** Changes to store for a patch: normalised values plus a recomputed domain when the website changes. */
export function normalizePatch(patch: Partial<CompanyInput>): Partial<Omit<Company, "id" | "updatedAt" | "sample">> {
  const changes: Partial<Omit<Company, "id" | "updatedAt" | "sample">> = { ...patch };
  if (patch.website !== undefined) {
    const domain = normalizeDomain(patch.website);
    if (!domain) throw new ValidationError("Website URL is not valid");
    changes.domain = domain;
    changes.website = normalizeWebsite(patch.website);
  }
  return changes;
}

/** Build a full, validated Company record from user input. */
export function buildCompany(input: Partial<CompanyInput>, sample: 0 | 1 = 0, id: string = newId(), lenient = false): Company {
  const clean = sanitizeInput(input, false, lenient);
  const website = clean.website ?? "";
  const domain = normalizeDomain(website);
  if (!domain) throw new ValidationError("Website URL is not valid");
  return {
    id,
    name: clean.name ?? "",
    website: normalizeWebsite(website),
    domain,
    careersUrl: clean.careersUrl ?? "",
    linkedinUrl: clean.linkedinUrl ?? "",
    location: clean.location ?? "",
    industry: clean.industry ?? "",
    size: clean.size ?? "",
    contactName: clean.contactName ?? "",
    contactEmail: clean.contactEmail ?? "",
    status: clean.status ?? "visited",
    notes: clean.notes ?? "",
    tags: clean.tags ?? [],
    dateAdded: clean.dateAdded || todayIso(),
    lastVisited: clean.lastVisited ?? "",
    applicationDate: clean.applicationDate ?? "",
    followUpDate: clean.followUpDate ?? "",
    logoUrl: clean.logoUrl ?? "",
    updatedAt: Date.now(),
    sample,
  };
}
