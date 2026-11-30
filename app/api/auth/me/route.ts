import type { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/server/supabase";
import { clearSessionCookie, readSessionToken, SESSION_COOKIE } from "@/lib/server/session";
import { errorJson, handleError, json } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const session = readSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
    if (!session) return errorJson("Not signed in", 401);
    // The account may have been deleted since the cookie was issued.
    const { data, error } = await supabaseAdmin().from("app_users").select("id, username").eq("id", session.id).maybeSingle();
    if (error) throw new Error(`Session check failed: ${error.message}`);
    if (!data) {
      const response = errorJson("Not signed in", 401);
      clearSessionCookie(response);
      return response;
    }
    return json({ user: { id: data.id as string, username: data.username as string } });
  } catch (err) {
    return handleError(err);
  }
}
