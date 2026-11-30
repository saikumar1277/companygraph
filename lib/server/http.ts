import { NextResponse } from "next/server";
import { DuplicateCompanyError, ValidationError } from "@/lib/company-record";
import { ConfigError } from "@/lib/server/config";
import { ForbiddenError, UnauthorizedError } from "@/lib/server/session";

export function json<T>(body: T, status = 200, headers?: Record<string, string>): NextResponse {
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store", ...headers } });
}

export function errorJson(message: string, status: number, extra?: Record<string, unknown>): NextResponse {
  return json({ error: message, ...extra }, status);
}

/** Thrown for "not found" so routes can stay linear. */
export class NotFoundError extends Error {}

/** Map known errors to JSON responses; log and hide anything unexpected. */
export function handleError(err: unknown): NextResponse {
  if (err instanceof UnauthorizedError) return errorJson(err.message, 401);
  if (err instanceof ForbiddenError) return errorJson(err.message, 403);
  if (err instanceof ValidationError) return errorJson(err.message, 400);
  if (err instanceof NotFoundError) return errorJson(err.message || "Not found", 404);
  if (err instanceof DuplicateCompanyError) return errorJson(err.message, 409, { domain: err.domain, existing: err.existing });
  if (err instanceof ConfigError) {
    console.error(err.message);
    return errorJson(err.message, 500);
  }
  console.error(err);
  return errorJson("Something went wrong on the server", 500);
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = (await request.json()) as unknown;
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {
    /* fall through */
  }
  throw new ValidationError("Request body must be a JSON object");
}
