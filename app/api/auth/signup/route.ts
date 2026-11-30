import type { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/server/supabase";
import { hashPin, usernameKey } from "@/lib/server/pin";
import { parseCredentials } from "@/lib/server/auth";
import { assertSameOrigin, setSessionCookie } from "@/lib/server/session";
import { errorJson, handleError, json, readJson } from "@/lib/server/http";
import { clientIp, rateLimit } from "@/lib/server/rate-limit";
import { UNIQUE_VIOLATION } from "@/lib/server/company-row";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const limit = rateLimit(`signup:${clientIp(request.headers)}`, 10, 60 * 60 * 1000);
    if (!limit.ok) return errorJson("Too many new accounts from this network. Try again later.", 429);

    const { username, pin } = parseCredentials(await readJson(request), true);
    const { data, error } = await supabaseAdmin()
      .from("app_users")
      .insert({ username, username_key: usernameKey(username), pin_hash: await hashPin(pin) })
      .select("id, username")
      .single<{ id: string; username: string }>();
    if (error) {
      if (error.code === UNIQUE_VIOLATION) return errorJson("That username is taken", 409);
      throw new Error(`Sign-up failed: ${error.message}`);
    }
    const user = { id: data.id, username: data.username };
    const response = json({ user }, 201);
    setSessionCookie(response, user);
    return response;
  } catch (err) {
    return handleError(err);
  }
}
