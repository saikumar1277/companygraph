import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { sessionSecret } from "@/lib/server/config";

export const SESSION_COOKIE = "cg_session";
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export interface SessionUser {
  id: string;
  username: string;
}

interface Payload {
  uid: string;
  u: string;
  exp: number;
}

export class UnauthorizedError extends Error {
  constructor(message = "Please sign in") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  constructor(message = "Request blocked") {
    super(message);
    this.name = "ForbiddenError";
  }
}

function sign(data: string): string {
  return createHmac("sha256", sessionSecret()).update(data).digest("base64url");
}

export function createSessionToken(user: SessionUser): string {
  const payload: Payload = { uid: user.id, u: user.username, exp: Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS };
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${data}.${sign(data)}`;
}

export function readSessionToken(token: string | undefined): SessionUser | null {
  if (!token) return null;
  const [data, signature] = token.split(".");
  if (!data || !signature) return null;
  const expected = Buffer.from(sign(data));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const payload = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as Payload;
    if (typeof payload.uid !== "string" || typeof payload.u !== "string" || typeof payload.exp !== "number") return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return { id: payload.uid, username: payload.u };
  } catch {
    return null;
  }
}

export function setSessionCookie(response: NextResponse, user: SessionUser): void {
  response.cookies.set(SESSION_COOKIE, createSessionToken(user), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
}

/** The signed-in user, or throws UnauthorizedError. */
export function requireUser(request: NextRequest): SessionUser {
  const user = readSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) throw new UnauthorizedError();
  return user;
}

/**
 * CSRF guard for state-changing requests: browsers always send Origin on
 * cross-site POST/PATCH/DELETE, so a mismatch means another site is calling us.
 */
export function assertSameOrigin(request: NextRequest): void {
  const origin = request.headers.get("origin");
  if (!origin) return; // non-browser client; it can't ride a victim's cookies
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new ForbiddenError();
  }
  if (!host || originHost !== host) throw new ForbiddenError();
}
