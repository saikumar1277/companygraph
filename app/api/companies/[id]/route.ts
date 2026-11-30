import type { NextRequest } from "next/server";
import { isUuid, normalizePatch, sanitizeInput, ValidationError } from "@/lib/company-record";
import { supabaseAdmin } from "@/lib/server/supabase";
import { assertSameOrigin, requireUser } from "@/lib/server/session";
import { handleError, json, NotFoundError, readJson } from "@/lib/server/http";
import { patchToColumns, rowToCompany, type CompanyRow } from "@/lib/server/company-row";
import { throwDbError } from "@/lib/server/companies";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

async function companyId(params: Params["params"]): Promise<string> {
  const { id } = await params;
  if (!isUuid(id)) throw new NotFoundError("Company not found");
  return id;
}

/** Update some fields of one company. */
export async function PATCH(request: NextRequest, { params }: Params) {
  try {
    assertSameOrigin(request);
    const user = requireUser(request);
    const id = await companyId(params);
    const body = await readJson(request);
    const changes = normalizePatch(sanitizeInput(body.patch, true));
    const columns = patchToColumns(changes);
    if (!Object.keys(columns).length) throw new ValidationError("Nothing to update");

    const { data, error } = await supabaseAdmin()
      .from("companies")
      .update(columns)
      .eq("id", id)
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .select("*")
      .maybeSingle<CompanyRow>();
    if (error) await throwDbError(error, user.id, changes.domain, "Saving the company");
    if (!data) throw new NotFoundError("Company not found");
    return json({ company: rowToCompany(data) });
  } catch (err) {
    return handleError(err);
  }
}

/** Delete one company (soft delete, so other devices see it disappear). */
export async function DELETE(request: NextRequest, { params }: Params) {
  try {
    assertSameOrigin(request);
    const user = requireUser(request);
    const id = await companyId(params);
    const { data, error } = await supabaseAdmin()
      .from("companies")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(`Delete failed: ${error.message}`);
    if (!data) throw new NotFoundError("Company not found");
    return json({ deleted: id });
  } catch (err) {
    return handleError(err);
  }
}
