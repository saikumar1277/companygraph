/**
 * Server-only fetch helper for reading public company homepages.
 *
 * Because the URL comes from the user, every request (and every redirect hop)
 * is checked so the server can't be pointed at itself or the local network:
 * http/https only, default ports only, no credentials in the URL, and the
 * hostname must resolve exclusively to public IP addresses.
 *
 * Limitation: `fetch` resolves DNS again after our check, so a hostile DNS
 * server could still race us (DNS rebinding). Acceptable for a local,
 * single-user app; a multi-tenant deployment should pin the resolved IP.
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export class LookupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LookupError";
  }
}

const USER_AGENT = "Mozilla/5.0 (compatible; CompanyGraph/1.0; +link-preview)";
const MAX_REDIRECTS = 4;
const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".lan", ".home", ".home.arpa", ".intranet", ".corp"];

const V4_BLOCKS: ReadonlyArray<readonly [string, number]> = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

function ipv4ToInt(ip: string): number {
  return ip.split(".").reduce((acc, octet) => ((acc << 8) + Number(octet)) >>> 0, 0);
}

function inV4Block(ip: string, base: string, bits: number): boolean {
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (ipv4ToInt(ip) & mask) >>> 0 === (ipv4ToInt(base) & mask) >>> 0;
}

/** True for loopback, private, link-local, CGNAT, multicast and reserved addresses. */
export function isBlockedAddress(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return V4_BLOCKS.some(([base, bits]) => inV4Block(ip, base, bits));
  if (version === 6) {
    const lower = ip.toLowerCase().split("%")[0];
    if (lower === "::" || lower === "::1") return true;
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isBlockedAddress(mapped[1]);
    if (lower.startsWith("::ffff:") || lower.startsWith("::")) return true; // other mapped / compat forms
    if (lower.startsWith("64:ff9b:") || lower.startsWith("2001:db8:") || lower.startsWith("2002:")) return true;
    const first = parseInt(lower.split(":")[0] || "0", 16);
    if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
    if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((first & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    return false;
  }
  return true; // not an IP at all
}

/** Throws LookupError unless `url` points at a public http(s) host on a default port. */
export async function assertPublicUrl(url: URL): Promise<void> {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new LookupError("Only http and https links can be looked up");
  if (url.username || url.password) throw new LookupError("Links with credentials can't be looked up");
  if (url.port && url.port !== "80" && url.port !== "443") throw new LookupError("Only standard web ports can be looked up");

  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.+$/, "");
  if (isIP(host)) {
    if (isBlockedAddress(host)) throw new LookupError("Private and local addresses can't be looked up");
    return;
  }
  if (!host.includes(".") || host === "localhost" || BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) {
    throw new LookupError("Private and local addresses can't be looked up");
  }
  let addresses: Array<{ address: string }>;
  try {
    addresses = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new LookupError("Couldn't find that website");
  }
  if (!addresses.length) throw new LookupError("Couldn't find that website");
  // Refuse if *any* answer is private, so a mixed answer can't sneak through.
  if (addresses.some((a) => isBlockedAddress(a.address))) {
    throw new LookupError("Private and local addresses can't be looked up");
  }
}

export interface PublicResponse {
  response: Response;
  finalUrl: URL;
}

/** GET a public URL, following (and re-checking) redirects manually. */
export async function fetchPublic(start: URL, signal: AbortSignal, accept = "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5"): Promise<PublicResponse> {
  let current = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    await assertPublicUrl(current);
    let response: Response;
    try {
      response = await fetch(current, {
        method: "GET",
        redirect: "manual",
        signal,
        headers: { "user-agent": USER_AGENT, accept, "accept-language": "en-US,en;q=0.8" },
        cache: "no-store",
      });
    } catch (err) {
      throw toLookupError(err);
    }
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel().catch(() => undefined);
      try {
        current = new URL(location, current);
      } catch {
        throw new LookupError("The site sent an invalid redirect");
      }
      continue;
    }
    return { response, finalUrl: current };
  }
  throw new LookupError("The site redirected too many times");
}

/** Read at most `maxBytes` of a response body as text, then stop downloading. */
export async function readTextLimited(response: Response, maxBytes: number): Promise<string> {
  const charset = response.headers.get("content-type")?.match(/charset=([^;]+)/i)?.[1]?.trim().replace(/["']/g, "");
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(charset || "utf-8");
  } catch {
    decoder = new TextDecoder("utf-8");
  }
  if (!response.body) return "";
  const reader = response.body.getReader();
  let received = 0;
  let text = "";
  try {
    while (received < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      text += decoder.decode(value, { stream: true });
    }
  } catch (err) {
    if (!text) throw toLookupError(err);
  } finally {
    reader.cancel().catch(() => undefined);
  }
  return text + decoder.decode();
}

export function toLookupError(err: unknown): LookupError {
  if (err instanceof LookupError) return err;
  const name = err instanceof Error ? err.name : "";
  if (name === "AbortError" || name === "TimeoutError") return new LookupError("The site took too long to respond");
  const code = (err as { cause?: { code?: string } } | null)?.cause?.code ?? "";
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return new LookupError("Couldn't find that website");
  if (/CERT|SSL|TLS/i.test(code)) return new LookupError("The site's security certificate couldn't be verified");
  return new LookupError("Couldn't connect to the site");
}
