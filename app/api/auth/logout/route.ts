import type { NextRequest } from "next/server";
import { assertSameOrigin, clearSessionCookie } from "@/lib/server/session";
import { handleError, json } from "@/lib/server/http";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const response = json({ ok: true });
    clearSessionCookie(response);
    return response;
  } catch (err) {
    return handleError(err);
  }
}
