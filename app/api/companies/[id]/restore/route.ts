import type { NextRequest } from "next/server";
import { buildCompany, isUuid, ValidationError } from "@/lib/company-record";
import type { CompanyInput } from "@/types/company";
import { supabaseAdmin } from "@/lib/server/supabase";
import { assertSameOrigin, requireUser } from "@/lib/server/session";
import { handleError, json, NotFoundError, readJson } from "@/lib/server/http";
import { companyToRow, rowToCompany, type CompanyRow } from "@/lib/server/company-row";
import { throwDbError } from "@/lib/server/companies";

export const runtime = "nodejs";

/** Undo a delete: bring the company back with the values it had. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const user = requireUser(request);
    const { id } = await params;
    if (!isUuid(id)) throw new NotFoundError("Company not found");
    const body = await readJson(request);
    const raw = (body.company ?? null) as (Partial<CompanyInput> & { sample?: unknown }) | null;
    if (!raw || typeof raw !== "object") throw new ValidationError("Missing company");
    const company = buildCompany(raw, raw.sample === 1 ? 1 : 0, id, true);
    const { id: _id, user_id: _uid, ...columns } = companyToRow(company, user.id);
    void _id;
    void _uid;

    const db = supabaseAdmin();
    const { data, error } = await db
      .from("companies")
      .update({ ...columns, deleted_at: null })
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .maybeSingle<CompanyRow>();
    if (error) await throwDbError(error, user.id, company.domain, "Restoring the company");
    if (data) return json({ company: rowToCompany(data) });

    // Not in the database any more (or never synced): insert it fresh.
    const inserted = await db.from("companies").insert(companyToRow(company, user.id)).select("*").single<CompanyRow>();
    if (inserted.error) await throwDbError(inserted.error, user.id, company.domain, "Restoring the company");
    return json({ company: rowToCompany(inserted.data as CompanyRow) }, 201);
  } catch (err) {
    return handleError(err);
  }
}
