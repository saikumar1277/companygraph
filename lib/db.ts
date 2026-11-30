import Dexie, { type EntityTable } from "dexie";
import type { Company, CompanyInput } from "@/types/company";
import { normalizeDomain, normalizeWebsite, safeHttpUrl } from "@/lib/url";
import { todayIso } from "@/lib/dates";
import { normalizeTags } from "@/lib/company";
import { nameFromDomain } from "@/lib/validation";
import type { EnrichedDetails } from "@/lib/enrich/types";
import { planFill, type EnrichField } from "@/lib/enrich/merge";

class CompanyGraphDB extends Dexie {
  companies!: EntityTable<Company, "id">;

  constructor() {
    super("companygraph");
    // &domain => unique index enforces duplicate prevention at the DB layer.
    const stores = { companies: "id, &domain, name, status, industry, location, *tags, sample, updatedAt" };
    this.version(1).stores(stores);
    // v2: every record gets a `logoUrl` string (not indexed, so the schema is unchanged).
    this.version(2)
      .stores(stores)
      .upgrade((tx) =>
        tx
          .table("companies")
          .toCollection()
          .modify((c: Partial<Company>) => {
            if (typeof c.logoUrl !== "string") c.logoUrl = "";
          }),
      );
  }
}

export const db = new CompanyGraphDB();

export class DuplicateCompanyError extends Error {
  constructor(
    public readonly domain: string,
    public readonly existing: Company | undefined,
  ) {
    super(
      existing
        ? `${existing.name} already uses ${domain}`
        : `A company with domain ${domain} already exists`,
    );
    this.name = "DuplicateCompanyError";
  }
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function findByDomain(domain: string): Promise<Company | undefined> {
  return db.companies.where("domain").equals(domain).first();
}

/** Build a full, validated Company record from user input. */
export function buildCompany(input: Partial<CompanyInput>, sample: 0 | 1 = 0): Company {
  const name = (input.name ?? "").trim();
  const website = (input.website ?? "").trim();
  if (!name) throw new ValidationError("Company name is required");
  if (!website) throw new ValidationError("Website URL is required");
  const domain = normalizeDomain(website);
  if (!domain) throw new ValidationError("Website URL is not valid");

  return {
    id: newId(),
    name,
    website: normalizeWebsite(website),
    domain,
    careersUrl: (input.careersUrl ?? "").trim(),
    linkedinUrl: (input.linkedinUrl ?? "").trim(),
    location: (input.location ?? "").trim(),
    industry: (input.industry ?? "").trim(),
    size: input.size ?? "",
    contactName: (input.contactName ?? "").trim(),
    contactEmail: (input.contactEmail ?? "").trim(),
    status: input.status ?? "visited",
    notes: input.notes ?? "",
    tags: normalizeTags(input.tags ?? []),
    dateAdded: input.dateAdded || todayIso(),
    lastVisited: input.lastVisited ?? "",
    applicationDate: input.applicationDate ?? "",
    followUpDate: input.followUpDate ?? "",
    logoUrl: safeHttpUrl(input.logoUrl),
    updatedAt: Date.now(),
    sample,
  };
}

export async function addCompany(input: Partial<CompanyInput>): Promise<Company> {
  const company = buildCompany(input);
  const existing = await findByDomain(company.domain);
  if (existing) throw new DuplicateCompanyError(company.domain, existing);
  try {
    await db.companies.add(company);
  } catch (err) {
    if (err instanceof Dexie.ConstraintError) {
      throw new DuplicateCompanyError(company.domain, await findByDomain(company.domain));
    }
    throw err;
  }
  return company;
}

export async function updateCompany(id: string, patch: Partial<CompanyInput>): Promise<void> {
  const changes: Partial<Company> = { ...patch, updatedAt: Date.now() };

  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (!name) throw new ValidationError("Company name is required");
    changes.name = name;
  }
  if (patch.website !== undefined) {
    const domain = normalizeDomain(patch.website);
    if (!domain) throw new ValidationError("Website URL is not valid");
    const existing = await findByDomain(domain);
    if (existing && existing.id !== id) throw new DuplicateCompanyError(domain, existing);
    changes.domain = domain;
    changes.website = normalizeWebsite(patch.website);
  }
  if (patch.tags !== undefined) changes.tags = normalizeTags(patch.tags);
  if (patch.logoUrl !== undefined) changes.logoUrl = safeHttpUrl(patch.logoUrl);

  try {
    await db.companies.update(id, changes);
  } catch (err) {
    if (err instanceof Dexie.ConstraintError && changes.domain) {
      throw new DuplicateCompanyError(changes.domain, await findByDomain(changes.domain));
    }
    throw err;
  }
}

/**
 * Merge looked-up details into a stored company, touching only fields that are
 * still blank. The name is replaced only while it is the placeholder derived
 * from the domain (i.e. the user never typed one). Returns the fields it filled.
 */
export async function fillMissingFields(id: string, details: EnrichedDetails): Promise<EnrichField[]> {
  return db.transaction("rw", db.companies, async () => {
    const company = await db.companies.get(id);
    if (!company) return [];
    const patch = planFill(company, details, { canReplaceName: company.name === nameFromDomain(company.domain) });
    const fields = Object.keys(patch) as EnrichField[];
    if (fields.length) await db.companies.update(id, { ...patch, updatedAt: Date.now() });
    return fields;
  });
}

export function deleteCompany(id: string): Promise<void> {
  return db.companies.delete(id);
}

export interface BulkInsertResult {
  added: number;
  duplicates: number;
  invalid: number;
  errors: string[];
}

/**
 * Insert many companies, skipping duplicates (against the DB and within the batch)
 * and invalid rows. Runs inside a single transaction.
 */
export async function bulkInsert(
  inputs: Partial<CompanyInput>[],
  sample: 0 | 1 = 0,
): Promise<BulkInsertResult> {
  const result: BulkInsertResult = { added: 0, duplicates: 0, invalid: 0, errors: [] };

  await db.transaction("rw", db.companies, async () => {
    const existingDomains = (await db.companies.orderBy("domain").keys()) as string[];
    const seen = new Set<string>(existingDomains);
    const batch: Company[] = [];

    inputs.forEach((input, index) => {
      try {
        const company = buildCompany(input, sample);
        if (seen.has(company.domain)) {
          result.duplicates += 1;
          return;
        }
        seen.add(company.domain);
        batch.push(company);
      } catch (err) {
        result.invalid += 1;
        if (result.errors.length < 5) {
          const message = err instanceof Error ? err.message : "Invalid row";
          result.errors.push(`Row ${index + 1}: ${message}`);
        }
      }
    });

    if (batch.length) await db.companies.bulkAdd(batch);
    result.added = batch.length;
  });

  return result;
}

export function removeSampleData(): Promise<number> {
  return db.companies.where("sample").equals(1).delete();
}

export function clearAll(): Promise<void> {
  return db.companies.clear();
}
