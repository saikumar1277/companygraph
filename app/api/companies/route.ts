import type { NextRequest } from "next/server";
import { buildCompany, isUuid, newId, ValidationError } from "@/lib/company-record";
import type { CompanyInput } from "@/types/company";
import { supabaseAdmin } from "@/lib/server/supabase";
import { assertSameOrigin, requireUser } from "@/lib/server/session";
import { handleError, json, readJson } from "@/lib/server/http";
import { companyToRow, rowToCompany, type CompanyRow } from "@/lib/server/company-row";
import { throwDbError } from "@/lib/server/companies";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_SIZE = 500;

/**
 * Incremental sync. Without `since`: all live companies (first page).
 * With `since`: everything changed after it, including deletions.
 */
export async function GET(request: NextRequest) {
  try {
    const user = requireUser(request);
    const since = request.nextUrl.searchParams.get("since");
    if (since && Number.isNaN(Date.parse(since))) throw new ValidationError("Invalid sync cursor");

    let query = supabaseAdmin()
      .from("companies")
      .select("*")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: true })
      .limit(PAGE_SIZE + 1);
    query = since ? query.gt("updated_at", since) : query.is("deleted_at", null);

    const { data, error } = await query.returns<CompanyRow[]>();
    if (error) throw new Error(`Sync failed: ${error.message}`);
    const rows = data ?? [];
    const page = rows.slice(0, PAGE_SIZE);
    return json({
      companies: page.filter((r) => !r.deleted_at).map(rowToCompany),
      deleted: page.filter((r) => r.deleted_at).map((r) => r.id),
      cursor: page.length ? page[page.length - 1].updated_at : since,
      hasMore: rows.length > PAGE_SIZE,
    });
  } catch (err) {
    return handleError(err);
  }
}

/** Create one company. */
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const user = requireUser(request);
    const body = await readJson(request);
    const raw = (body.company ?? null) as (Partial<CompanyInput> & { id?: unknown }) | null;
    if (!raw || typeof raw !== "object") throw new ValidationError("Missing company");
    const company = buildCompany(raw, 0, isUuid(raw.id) ? raw.id : newId());

    const { data, error } = await supabaseAdmin()
      .from("companies")
      .insert(companyToRow(company, user.id))
      .select("*")
      .single<CompanyRow>();
    if (error) await throwDbError(error, user.id, company.domain, "Saving the company");
    return json({ company: rowToCompany(data as CompanyRow) }, 201);
  } catch (err) {
    return handleError(err);
  }
}

/** Bulk delete: ?scope=sample (sample data only) or ?scope=all. */
export async function DELETE(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const user = requireUser(request);
    const scope = request.nextUrl.searchParams.get("scope");
    if (scope !== "sample" && scope !== "all") throw new ValidationError("scope must be 'sample' or 'all'");

    let query = supabaseAdmin()
      .from("companies")
      .update({ deleted_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .is("deleted_at", null);
    if (scope === "sample") query = query.eq("sample", true);
    const { data, error } = await query.select("id");
    if (error) throw new Error(`Delete failed: ${error.message}`);
    return json({ deleted: (data ?? []).map((r: { id: string }) => r.id) });
  } catch (err) {
    return handleError(err);
  }
}
