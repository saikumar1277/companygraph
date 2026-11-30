import type { PostgrestError } from "@supabase/supabase-js";
import { DuplicateCompanyError } from "@/lib/company-record";
import { supabaseAdmin } from "@/lib/server/supabase";
import { rowToCompany, UNIQUE_VIOLATION, type CompanyRow } from "@/lib/server/company-row";

export async function liveCompanyByDomain(userId: string, domain: string) {
  const { data } = await supabaseAdmin()
    .from("companies")
    .select("*")
    .eq("user_id", userId)
    .eq("domain", domain)
    .is("deleted_at", null)
    .maybeSingle<CompanyRow>();
  return data ? rowToCompany(data) : undefined;
}

/**
 * Turn a Postgres error into an app error: a clash on the per-user domain
 * index becomes DuplicateCompanyError (with the existing company attached).
 */
export async function throwDbError(error: PostgrestError, userId: string, domain: string | undefined, action: string): Promise<never> {
  if (error.code === UNIQUE_VIOLATION && domain && /domain/i.test(`${error.message} ${error.details ?? ""}`)) {
    throw new DuplicateCompanyError(domain, await liveCompanyByDomain(userId, domain));
  }
  if (error.code === UNIQUE_VIOLATION) throw new DuplicateCompanyError(domain ?? "this company", undefined);
  throw new Error(`${action} failed: ${error.message}`);
}
