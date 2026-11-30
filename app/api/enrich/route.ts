import { NextResponse, type NextRequest } from "next/server";
import { CAREERS_PATH_RE, ensureProtocol, normalizeDomain, normalizeWebsite } from "@/lib/url";
import type { EnrichedDetails, EnrichResponse } from "@/lib/enrich/types";
import { extractDetails, isChallengePage } from "@/lib/enrich/parse";
import { fetchPublic, readTextLimited, toLookupError } from "@/lib/enrich/safe-fetch";
import { readSessionToken, SESSION_COOKIE } from "@/lib/server/session";
import { clientIp, rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TOTAL_BUDGET_MS = 8000;
const MAX_HTML_BYTES = 1_500_000;
const OK_TTL_MS = 24 * 60 * 60 * 1000;
const FAIL_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;

type CachedLookup = { ok: true; details: EnrichedDetails } | { ok: false; error: string };

// Module-level cache: survives across requests for the lifetime of the server process.
const cache = new Map<string, { at: number; value: CachedLookup }>();
const inflight = new Map<string, Promise<CachedLookup>>();

function readCache(key: string): CachedLookup | null {
  const hit = cache.get(key);
  if (!hit) return null;
  const ttl = hit.value.ok ? OK_TTL_MS : FAIL_TTL_MS;
  if (Date.now() - hit.at > ttl) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}

function writeCache(key: string, value: CachedLookup): void {
  cache.delete(key);
  cache.set(key, { at: Date.now(), value });
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

function json(body: EnrichResponse, status = 200) {
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });
}

function describeHttpStatus(status: number): string {
  if (status === 401 || status === 403 || status === 429 || status === 503) return "The site blocked the automatic lookup";
  if (status === 404 || status === 410) return "The site's homepage wasn't found";
  return `The site responded with an error (HTTP ${status})`;
}

/** Look for /careers or /jobs when the homepage doesn't link to one. */
async function probeCareers(origin: URL, domain: string, signal: AbortSignal): Promise<string | undefined> {
  for (const path of ["/careers", "/jobs"]) {
    if (signal.aborted) return undefined;
    try {
      const { response, finalUrl } = await fetchPublic(new URL(path, origin), signal);
      await response.body?.cancel().catch(() => undefined);
      const host = finalUrl.hostname.toLowerCase().replace(/^www\d*\./, "");
      const sameSite = host === domain || host.endsWith(`.${domain}`);
      // A redirect back to the homepage means the page doesn't really exist.
      if (response.ok && sameSite && finalUrl.pathname !== "/" && finalUrl.pathname !== "") {
        return `${finalUrl.origin}${finalUrl.pathname.replace(/\/+$/, "")}`;
      }
    } catch {
      // Probing is best-effort.
    }
  }
  return undefined;
}

async function lookupHomepage(homepage: URL): Promise<CachedLookup> {
  const signal = AbortSignal.timeout(TOTAL_BUDGET_MS);
  const started = Date.now();
  try {
    const { response, finalUrl } = await fetchPublic(homepage, signal);
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return { ok: false, error: describeHttpStatus(response.status) };
    }
    const type = response.headers.get("content-type") ?? "";
    if (type && !/html|xml/i.test(type)) {
      await response.body?.cancel().catch(() => undefined);
      return { ok: false, error: "The site didn't return a web page" };
    }
    const html = await readTextLimited(response, MAX_HTML_BYTES);
    if (isChallengePage(html)) return { ok: false, error: "The site blocked the automatic lookup" };

    const details = extractDetails(html, finalUrl);
    const domain = finalUrl.hostname.toLowerCase().replace(/^www\d*\./, "");
    if (!details.careersUrl && Date.now() - started < TOTAL_BUDGET_MS - 2000) {
      const careers = await probeCareers(new URL(finalUrl.origin), domain, signal);
      if (careers) details.careersUrl = careers;
    }
    if (!details.logoUrl) details.logoUrl = `${finalUrl.origin}/favicon.ico`;
    return { ok: true, details };
  } catch (err) {
    const error = toLookupError(err);
    return { ok: false, error: error.message };
  }
}

export async function GET(request: NextRequest) {
  // Only signed-in users may use the lookup, so the public site isn't an open web proxy.
  let signedIn = false;
  try {
    signedIn = Boolean(readSessionToken(request.cookies.get(SESSION_COOKIE)?.value));
  } catch {
    return json({ ok: false, error: "The server isn't configured yet" }, 500);
  }
  if (!signedIn) return json({ ok: false, error: "Please sign in to look up companies" }, 401);
  const limit = rateLimit(`enrich:${clientIp(request.headers)}`, 120, 10 * 60 * 1000);
  if (!limit.ok) return json({ ok: false, error: "Too many lookups. Try again in a few minutes" }, 429);

  const raw = (request.nextUrl.searchParams.get("url") ?? "").trim();
  if (!raw || raw.length > 2048) return json({ ok: false, error: "Enter a website to look up" }, 400);

  let input: URL;
  try {
    input = new URL(ensureProtocol(raw));
  } catch {
    return json({ ok: false, error: "That doesn't look like a website" }, 400);
  }
  const domain = normalizeDomain(raw);
  if (!domain) return json({ ok: false, error: "That doesn't look like a website" }, 400);

  // A pasted careers link ("acme.com/careers") is the best careers URL there is.
  const careersHint = CAREERS_PATH_RE.test(input.pathname) ? normalizeWebsite(input.href) : undefined;

  const homepage = new URL(`${input.protocol}//${input.host}/`);
  const key = homepage.href;

  let cached = true;
  let result = readCache(key);
  if (!result) {
    cached = false;
    let pending = inflight.get(key);
    if (!pending) {
      pending = lookupHomepage(homepage).finally(() => inflight.delete(key));
      inflight.set(key, pending);
    }
    result = await pending;
    writeCache(key, result);
  }

  if (!result.ok) {
    const refused = /looked up$/.test(result.error);
    // Even if the homepage can't be read, a pasted careers link is still useful.
    if (careersHint && !refused) return json({ ok: true, cached, details: { careersUrl: careersHint } });
    return json({ ok: false, error: result.error }, refused ? 400 : 200);
  }
  const details = careersHint ? { ...result.details, careersUrl: careersHint } : result.details;
  return json({ ok: true, cached, details });
}
