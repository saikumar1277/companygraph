/**
 * Data layer.
 *
 * The server (Supabase behind our API routes) is the source of truth. Each
 * signed-in user gets a local IndexedDB cache (Dexie) that the UI reads from
 * through live queries, so the graph and search stay instant. Every write goes
 * to the server first and lands in the cache only once the server accepted it.
 */
import Dexie, { type EntityTable } from "dexie";
import type { Company, CompanyInput } from "@/types/company";
import {
  buildCompany,
  DuplicateCompanyError,
  newId,
  normalizePatch,
  sanitizeInput,
  ValidationError,
} from "@/lib/company-record";
import { api, ApiError } from "@/lib/api";
import { nameFromDomain } from "@/lib/validation";
import type { EnrichedDetails } from "@/lib/enrich/types";
import { planFill, type EnrichField } from "@/lib/enrich/merge";

export { DuplicateCompanyError, ValidationError } from "@/lib/company-record";

// ---------------------------------------------------------------------------
// Per-user cache

interface MetaRow {
  key: string;
  value: string;
}

export class CompanyCache extends Dexie {
  companies!: EntityTable<Company, "id">;
  meta!: EntityTable<MetaRow, "key">;

  constructor(name: string) {
    super(name);
    // `domain` is not unique here: uniqueness is enforced by the server.
    this.version(1).stores({
      companies: "id, domain, name, status, industry, location, *tags, sample, updatedAt",
      meta: "key",
    });
  }
}

const CACHE_PREFIX = "companygraph-user-";
let active: { userId: string; db: CompanyCache } | null = null;

/** Open (or switch to) the signed-in user's cache. */
export function openUserDb(userId: string): CompanyCache {
  if (active?.userId === userId) return active.db;
  active?.db.close();
  active = { userId, db: new CompanyCache(`${CACHE_PREFIX}${userId}`) };
  return active.db;
}

export function activeDb(): CompanyCache | null {
  return active?.db ?? null;
}

function getDb(): CompanyCache {
  if (!active) throw new Error("Not signed in");
  return active.db;
}

/** Close the cache; with `wipe`, delete it from this browser too (sign-out). */
export async function closeUserDb(wipe: boolean): Promise<void> {
  const current = active;
  active = null;
  if (!current) return;
  current.db.close();
  if (wipe) await Dexie.delete(current.db.name).catch(() => undefined);
}

// Ids deleted in this tab recently: a sync response that was already in flight
// must not bring them back.
const recentlyDeleted = new Map<string, number>();

export function wasRecentlyDeleted(id: string): boolean {
  const at = recentlyDeleted.get(id);
  if (at === undefined) return false;
  if (Date.now() - at > 60_000) {
    recentlyDeleted.delete(id);
    return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Error mapping

function rethrow(err: unknown): never {
  if (err instanceof ApiError && err.status === 409) {
    const existing = err.body.existing as Company | undefined;
    throw new DuplicateCompanyError(String(err.body.domain ?? ""), existing ?? undefined);
  }
  if (err instanceof ApiError && err.status === 400) throw new ValidationError(err.message);
  throw err;
}

/** Keep the cache in step when the server reports a duplicate we didn't know about. */
async function rememberExisting(err: unknown): Promise<void> {
  if (err instanceof DuplicateCompanyError && err.existing) await getDb().companies.put(err.existing);
}

// ---------------------------------------------------------------------------
// Reads (from the cache)

export async function findByDomain(domain: string): Promise<Company | undefined> {
  return activeDb()?.companies.where("domain").equals(domain).first();
}

// ---------------------------------------------------------------------------
// Writes (server first, then cache)

export async function addCompany(input: Partial<CompanyInput>): Promise<Company> {
  const company = buildCompany(input); // same validation the server applies
  const local = await findByDomain(company.domain);
  if (local) throw new DuplicateCompanyError(company.domain, local);
  try {
    const { company: saved } = await api<{ company: Company }>("/api/companies", "POST", { company });
    await getDb().companies.put(saved);
    return saved;
  } catch (err) {
    try {
      rethrow(err);
    } catch (mapped) {
      await rememberExisting(mapped);
      throw mapped;
    }
  }
}

export async function updateCompany(id: string, patch: Partial<CompanyInput>): Promise<void> {
  const clean = sanitizeInput(patch, true);
  const changes = normalizePatch(clean);
  if (changes.domain) {
    const existing = await findByDomain(changes.domain);
    if (existing && existing.id !== id) throw new DuplicateCompanyError(changes.domain, existing);
  }
  try {
    const { company } = await api<{ company: Company }>(`/api/companies/${id}`, "PATCH", { patch: clean });
    await getDb().companies.put(company);
  } catch (err) {
    try {
      rethrow(err);
    } catch (mapped) {
      await rememberExisting(mapped);
      throw mapped;
    }
  }
}

export async function deleteCompany(id: string): Promise<void> {
  try {
    await api(`/api/companies/${id}`, "DELETE");
  } catch (err) {
    // Already gone on the server (deleted on another device): just drop it locally.
    if (!(err instanceof ApiError && err.status === 404)) throw err;
  }
  recentlyDeleted.set(id, Date.now());
  await getDb().companies.delete(id);
}

/** Undo a delete. */
export async function restoreCompany(company: Company): Promise<void> {
  try {
    const { company: saved } = await api<{ company: Company }>(`/api/companies/${company.id}/restore`, "POST", { company });
    recentlyDeleted.delete(company.id);
    await getDb().companies.put(saved);
  } catch (err) {
    rethrow(err);
  }
}

/**
 * Merge looked-up details into a stored company, touching only fields that are
 * still blank. The name is replaced only while it is the placeholder derived
 * from the domain (i.e. the user never typed one). Returns the fields it filled.
 */
export async function fillMissingFields(id: string, details: EnrichedDetails): Promise<EnrichField[]> {
  const company = await getDb().companies.get(id);
  if (!company) return [];
  const patch = planFill(company, details, { canReplaceName: company.name === nameFromDomain(company.domain) });
  const fields = Object.keys(patch) as EnrichField[];
  if (fields.length) await updateCompany(id, patch);
  return fields;
}

export interface BulkInsertResult {
  added: number;
  duplicates: number;
  invalid: number;
  errors: string[];
}

const BULK_CHUNK = 500;

/**
 * Insert many companies, skipping duplicates (already in the account or
 * repeated in the batch) and invalid rows.
 */
export async function bulkInsert(inputs: Partial<CompanyInput>[], sample: 0 | 1 = 0): Promise<BulkInsertResult> {
  const result: BulkInsertResult = { added: 0, duplicates: 0, invalid: 0, errors: [] };
  const db = getDb();
  const seen = new Set<string>((await db.companies.orderBy("domain").keys()) as string[]);
  const batch: Company[] = [];

  inputs.forEach((input, index) => {
    try {
      const company = buildCompany(input, sample, newId(), true);
      if (seen.has(company.domain)) {
        result.duplicates += 1;
        return;
      }
      seen.add(company.domain);
      batch.push(company);
    } catch (err) {
      result.invalid += 1;
      if (result.errors.length < 5) result.errors.push(`Row ${index + 1}: ${err instanceof Error ? err.message : "Invalid row"}`);
    }
  });

  for (let i = 0; i < batch.length; i += BULK_CHUNK) {
    const chunk = batch.slice(i, i + BULK_CHUNK);
    const res = await api<{ companies: Company[]; duplicates: number; invalid: number; errors: string[] }>(
      "/api/companies/bulk",
      "POST",
      { companies: chunk, sample: sample === 1 },
    );
    await db.companies.bulkPut(res.companies);
    result.added += res.companies.length;
    result.duplicates += res.duplicates;
    result.invalid += res.invalid;
    for (const e of res.errors) if (result.errors.length < 5) result.errors.push(e);
  }
  return result;
}

export async function removeSampleData(): Promise<number> {
  const { deleted } = await api<{ deleted: string[] }>("/api/companies?scope=sample", "DELETE");
  const db = getDb();
  const now = Date.now();
  for (const id of deleted) recentlyDeleted.set(id, now);
  await db.companies.bulkDelete(deleted);
  await db.companies.where("sample").equals(1).delete();
  return deleted.length;
}

export async function clearAll(): Promise<void> {
  const { deleted } = await api<{ deleted: string[] }>("/api/companies?scope=all", "DELETE");
  const now = Date.now();
  for (const id of deleted) recentlyDeleted.set(id, now);
  await getDb().companies.clear();
}

// ---------------------------------------------------------------------------
// Companies saved in this browser before accounts existed

class LegacyDB extends Dexie {
  companies!: EntityTable<Company, "id">;

  constructor() {
    super("companygraph");
    const stores = { companies: "id, &domain, name, status, industry, location, *tags, sample, updatedAt" };
    this.version(1).stores(stores);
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

/** Companies from the old shared, account-less database (left untouched). */
export async function readLegacyCompanies(): Promise<Company[]> {
  try {
    if (!(await Dexie.exists("companygraph"))) return [];
    const legacy = new LegacyDB();
    try {
      return await legacy.companies.toArray();
    } finally {
      legacy.close();
    }
  } catch {
    return [];
  }
}
