import type { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/server/supabase";
import { dummyVerify, usernameKey, verifyPin } from "@/lib/server/pin";
import { formatWait, LOGIN_BACKOFF, parseCredentials, secondsUntil, waitAfter } from "@/lib/server/auth";
import { ConfigError } from "@/lib/server/config";
import { assertSameOrigin, setSessionCookie } from "@/lib/server/session";
import { errorJson, handleError, json, readJson } from "@/lib/server/http";
import { clientIp, rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";

interface UserRow {
  id: string;
  username: string;
  pin_hash: string;
}

interface AttemptRow {
  allowed: boolean;
  attempts: number;
  locked_until: string | null;
}

const WRONG = "Wrong username or PIN";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const limit = rateLimit(`login:${clientIp(request.headers)}`, 30, 10 * 60 * 1000);
    if (!limit.ok) return errorJson("Too many sign-in attempts from this network. Try again in a few minutes.", 429);

    const { username, pin } = parseCredentials(await readJson(request), false);
    const db = supabaseAdmin();
    const { data: user, error } = await db
      .from("app_users")
      .select("id, username, pin_hash")
      .eq("username_key", usernameKey(username))
      .maybeSingle<UserRow>();
    if (error) throw new Error(`Sign-in lookup failed: ${error.message}`);
    if (!user) {
      await dummyVerify();
      // Same answer as a first wrong PIN, so the reply doesn't reveal which usernames exist.
      return wrongPin(1);
    }

    // Count the attempt *before* checking the PIN (atomic, so parallel guesses can't skip the wait).
    const { data: attemptRows, error: attemptError } = await db.rpc("begin_login_attempt", {
      p_user: user.id,
      p_free_attempts: LOGIN_BACKOFF.freeAttempts,
      p_base_seconds: LOGIN_BACKOFF.baseSeconds,
      p_max_seconds: LOGIN_BACKOFF.maxSeconds,
    });
    if (attemptError) {
      if (attemptError.code === "PGRST202") {
        throw new ConfigError(
          "The database needs a one-time update: run supabase/migrations/002_login_backoff.sql in the Supabase SQL editor.",
        );
      }
      throw new Error(`Sign-in attempt failed: ${attemptError.message}`);
    }
    const attempt = (attemptRows as AttemptRow[] | null)?.[0];
    if (!attempt?.allowed) {
      // Still waiting after earlier wrong PINs: refused without checking (or counting) this one.
      return waitResponse("Too many wrong PINs.", secondsUntil(attempt?.locked_until ?? null));
    }

    if (await verifyPin(pin, user.pin_hash)) {
      const { error: resetError } = await db.from("app_users").update({ failed_attempts: 0, locked_until: null }).eq("id", user.id);
      if (resetError) throw new Error(`Sign-in reset failed: ${resetError.message}`);
      const session = { id: user.id, username: user.username };
      const response = json({ user: session });
      setSessionCookie(response, session);
      return response;
    }

    const wait = secondsUntil(attempt.locked_until);
    if (wait > 0) return waitResponse(`${WRONG}.`, wait);
    return wrongPin(attempt.attempts);
  } catch (err) {
    return handleError(err);
  }
}

/** A wrong PIN that needs no wait yet; says what the next wrong one will cost. */
function wrongPin(failures: number) {
  const next = waitAfter(failures + 1);
  const warning = next > 0 ? ` Another wrong PIN means a ${formatWait(next)} wait.` : "";
  return errorJson(`${WRONG}.${warning}`, 401, { nextWaitSeconds: next });
}

/** A wrong PIN (or a try during the wait) that must wait before the next try. */
function waitResponse(reason: string, seconds: number) {
  const response = errorJson(`${reason} Try again in ${formatWait(seconds)}.`, 429, { retryAfterSeconds: seconds });
  response.headers.set("Retry-After", String(seconds));
  return response;
}
