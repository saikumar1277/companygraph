import type { NextRequest } from "next/server";
import { buildCompany, newId, ValidationError } from "@/lib/company-record";
import type { Company, CompanyInput } from "@/types/company";
import { supabaseAdmin } from "@/lib/server/supabase";
import { assertSameOrigin, requireUser } from "@/lib/server/session";
import { handleError, json, readJson } from "@/lib/server/http";
import { companyToRow, rowToCompany, type CompanyRow } from "@/lib/server/company-row";

export const runtime = "nodejs";

const MAX_PER_REQUEST = 1000;
const CHUNK = 500;

/** Insert many companies (import / sample data), skipping duplicates and invalid rows. */
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const user = requireUser(request);
    const body = await readJson(request);
    if (!Array.isArray(body.companies)) throw new ValidationError("companies must be a list");
    if (body.companies.length > MAX_PER_REQUEST) throw new ValidationError(`Send at most ${MAX_PER_REQUEST} companies per request`);
    const sample: 0 | 1 = body.sample === true ? 1 : 0;

    const valid: Company[] = [];
    const seen = new Set<string>();
    let duplicates = 0;
    let invalid = 0;
    const errors: string[] = [];
    (body.companies as unknown[]).forEach((raw, index) => {
      try {
        const input = (raw ?? {}) as Partial<CompanyInput> & { id?: unknown };
        // Always a fresh id: a client-chosen one could clash with another account's row.
        const company = buildCompany(input, sample, newId(), true);
        if (seen.has(company.domain)) {
          duplicates += 1;
          return;
        }
        seen.add(company.domain);
        valid.push(company);
      } catch (err) {
        invalid += 1;
        if (errors.length < 5) errors.push(`Row ${index + 1}: ${err instanceof Error ? err.message : "invalid"}`);
      }
    });

    const inserted: Company[] = [];
    for (let i = 0; i < valid.length; i += CHUNK) {
      const chunk = valid.slice(i, i + CHUNK);
      const { data, error } = await supabaseAdmin().rpc("insert_companies", {
        p_user: user.id,
        p_rows: chunk.map((c) => companyToRow(c, user.id)),
      });
      if (error) throw new Error(`Import failed: ${error.message}`);
      const rows = (data ?? []) as CompanyRow[];
      duplicates += chunk.length - rows.length; // already in the account
      inserted.push(...rows.map(rowToCompany));
    }
    return json({ companies: inserted, duplicates, invalid, errors });
  } catch (err) {
    return handleError(err);
  }
}
