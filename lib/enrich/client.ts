import type { EnrichedDetails, EnrichResponse } from "@/lib/enrich/types";

const SERVER_MISSING =
  "Can't reach the CompanyGraph server. If you're running it locally, start it with npm run dev and reload the page";

export type LookupResult = { ok: true; details: EnrichedDetails } | { ok: false; error: string; aborted?: boolean };

/**
 * Ask the app's own server to read a company's homepage.
 * Never throws: network problems and refusals come back as `{ ok: false }`.
 */
export async function fetchCompanyDetails(website: string, signal?: AbortSignal): Promise<LookupResult> {
  try {
    const res = await fetch(`/api/enrich?url=${encodeURIComponent(website)}`, { signal, headers: { accept: "application/json" } });
    const data = (await res.json().catch(() => null)) as EnrichResponse | null;
    // A non-JSON answer means this page isn't being served by the CompanyGraph server
    // (static hosting, another app on the port, or an error page).
    if (!data) return { ok: false, error: SERVER_MISSING };
    return data.ok ? { ok: true, details: data.details } : { ok: false, error: data.error };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") return { ok: false, error: "Cancelled", aborted: true };
    // fetch() itself failed: the app's server isn't running (or the network is down).
    return { ok: false, error: SERVER_MISSING };
  }
}
