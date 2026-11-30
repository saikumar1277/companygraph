import Papa from "papaparse";
import type { Company, CompanyInput } from "@/types/company";
import { parseSize, parseStatus, parseTagList } from "@/lib/company";
import { toIsoDate } from "@/lib/dates";

/** Column order used for CSV export (and the preferred import headers). */
export const CSV_COLUMNS = [
  "name",
  "website",
  "careersUrl",
  "linkedinUrl",
  "location",
  "industry",
  "size",
  "contactName",
  "contactEmail",
  "status",
  "notes",
  "tags",
  "dateAdded",
  "lastVisited",
  "applicationDate",
  "followUpDate",
  "logoUrl",
] as const satisfies ReadonlyArray<keyof CompanyInput>;

type CsvColumn = (typeof CSV_COLUMNS)[number];

/** Accept common alternate header spellings on import. */
const HEADER_ALIASES: Record<string, CsvColumn> = {
  name: "name",
  company: "name",
  companyname: "name",
  organization: "name",
  website: "website",
  url: "website",
  websiteurl: "website",
  domain: "website",
  homepage: "website",
  careersurl: "careersUrl",
  careers: "careersUrl",
  careerspage: "careersUrl",
  jobs: "careersUrl",
  linkedinurl: "linkedinUrl",
  linkedin: "linkedinUrl",
  location: "location",
  city: "location",
  hq: "location",
  industry: "industry",
  sector: "industry",
  size: "size",
  companysize: "size",
  employees: "size",
  contactname: "contactName",
  contact: "contactName",
  recruiter: "contactName",
  founder: "contactName",
  founderorrecruitername: "contactName",
  contactemail: "contactEmail",
  email: "contactEmail",
  status: "status",
  stage: "status",
  notes: "notes",
  personalnotes: "notes",
  tags: "tags",
  customtags: "tags",
  labels: "tags",
  dateadded: "dateAdded",
  added: "dateAdded",
  createdat: "dateAdded",
  lastvisited: "lastVisited",
  lastvisiteddate: "lastVisited",
  applicationdate: "applicationDate",
  applied: "applicationDate",
  dateapplied: "applicationDate",
  followupdate: "followUpDate",
  followup: "followUpDate",
  logourl: "logoUrl",
  logo: "logoUrl",
  icon: "logoUrl",
};

function canonicalHeader(header: string): CsvColumn | null {
  return HEADER_ALIASES[header.toLowerCase().replace(/[^a-z]/g, "")] ?? null;
}

function str(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

/** Convert an arbitrary record (CSV row or JSON object) into company input. */
export function recordToInput(record: Record<string, unknown>): Partial<CompanyInput> {
  const mapped: Partial<Record<CsvColumn, unknown>> = {};
  for (const [key, value] of Object.entries(record)) {
    const column = canonicalHeader(key);
    if (column && mapped[column] === undefined) mapped[column] = value;
  }
  return {
    name: str(mapped.name),
    website: str(mapped.website),
    careersUrl: str(mapped.careersUrl),
    linkedinUrl: str(mapped.linkedinUrl),
    location: str(mapped.location),
    industry: str(mapped.industry),
    size: parseSize(mapped.size),
    contactName: str(mapped.contactName),
    contactEmail: str(mapped.contactEmail),
    status: parseStatus(mapped.status),
    notes: str(mapped.notes),
    tags: parseTagList(mapped.tags),
    dateAdded: toIsoDate(mapped.dateAdded),
    lastVisited: toIsoDate(mapped.lastVisited),
    applicationDate: toIsoDate(mapped.applicationDate),
    followUpDate: toIsoDate(mapped.followUpDate),
    logoUrl: str(mapped.logoUrl),
  };
}

export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportError";
  }
}

export async function parseImportFile(file: File): Promise<Partial<CompanyInput>[]> {
  const text = await file.text();
  const lower = file.name.toLowerCase();
  const looksJson = lower.endsWith(".json") || /^\s*[[{]/.test(text);

  if (looksJson) {
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      throw new ImportError("The JSON file could not be parsed.");
    }
    const rows = Array.isArray(data)
      ? data
      : data && typeof data === "object" && Array.isArray((data as { companies?: unknown }).companies)
        ? (data as { companies: unknown[] }).companies
        : null;
    if (!rows) throw new ImportError("JSON must be an array of companies or { companies: [...] }.");
    return rows
      .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === "object")
      .map(recordToInput);
  }

  const parsed = Papa.parse<Record<string, unknown>>(text, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });
  if (parsed.errors.length && !parsed.data.length) {
    throw new ImportError(`CSV parse error: ${parsed.errors[0].message}`);
  }
  const headers = parsed.meta.fields ?? [];
  if (!headers.some((h) => canonicalHeader(h) === "name") || !headers.some((h) => canonicalHeader(h) === "website")) {
    throw new ImportError("CSV needs at least a name and website column.");
  }
  return parsed.data.map(recordToInput);
}

function companyToRecord(c: Company): Record<CsvColumn, string> {
  return {
    name: c.name,
    website: c.website,
    careersUrl: c.careersUrl,
    linkedinUrl: c.linkedinUrl,
    location: c.location,
    industry: c.industry,
    size: c.size,
    contactName: c.contactName,
    contactEmail: c.contactEmail,
    status: c.status,
    notes: c.notes,
    tags: c.tags.join("; "),
    dateAdded: c.dateAdded,
    lastVisited: c.lastVisited,
    applicationDate: c.applicationDate,
    followUpDate: c.followUpDate,
    logoUrl: c.logoUrl ?? "",
  };
}

export function toCsv(companies: readonly Company[]): string {
  return Papa.unparse(
    { fields: [...CSV_COLUMNS], data: companies.map((c) => CSV_COLUMNS.map((k) => companyToRecord(c)[k])) },
    { quotes: false, newline: "\n" },
  );
}

export function toJson(companies: readonly Company[]): string {
  return JSON.stringify(
    {
      app: "CompanyGraph",
      version: 1,
      exportedAt: new Date().toISOString(),
      count: companies.length,
      companies: companies.map((c) => ({ ...companyToRecord(c), tags: c.tags })),
    },
    null,
    2,
  );
}

export function downloadFile(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
