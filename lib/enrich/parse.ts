/**
 * Pure, dependency-free extraction of company details from a homepage's HTML.
 * Reads <title>, <meta> (Open Graph etc.), <link rel=icon>, schema.org JSON-LD
 * and <a href> links. Regex-based on purpose: we only need a handful of tags,
 * and it never executes anything from the page.
 */
import { COMPANY_SIZES, type CompanySize } from "@/types/company";
import type { EnrichedDetails } from "@/lib/enrich/types";
import { guessIndustry } from "@/lib/enrich/industry";
import { CAREERS_PATH_RE } from "@/lib/url";

// ---------------------------------------------------------------------------
// Text helpers

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", middot: "·",
  bull: "•", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…", trade: "™", reg: "®",
  copy: "©", laquo: "«", raquo: "»", vert: "|", verbar: "|", colon: ":", period: ".",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : match;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? match;
  });
}

/** Strip tags, decode entities, collapse whitespace. */
function cleanText(s: string): string {
  return decodeEntities(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function alnum(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]/g, "");
}

function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–—-]+$/, "")}…`;
}

const ATTR_RE = /([^\s=/>"']+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?/g;

function parseAttrs(tag: string): Record<string, string> {
  const inner = tag.replace(/^<\/?[a-z0-9-]+/i, "").replace(/\/?>$/, "");
  const out: Record<string, string> = {};
  for (const m of inner.matchAll(ATTR_RE)) {
    const key = m[1].toLowerCase();
    if (!(key in out)) out[key] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return out;
}

function resolveUrl(href: string | undefined, base: URL): URL | null {
  const value = (href ?? "").trim();
  if (!value || value.startsWith("#") || /^(javascript|mailto|tel|data):/i.test(value)) return null;
  try {
    const url = new URL(value, base);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/** Registrable label: "stripe" for stripe.com, "monzo" for monzo.co.uk. */
function rootLabel(domain: string): string {
  const parts = domain.split(".");
  if (parts.length >= 3 && /^(co|com|net|org|ac|gov|edu)$/.test(parts[parts.length - 2]) && parts[parts.length - 1].length === 2) {
    return parts[parts.length - 3];
  }
  return parts[parts.length - 2] ?? parts[0];
}

function isSameSite(host: string, domain: string): boolean {
  const h = host.toLowerCase().replace(/^www\d*\./, "");
  return h === domain || h.endsWith(`.${domain}`);
}

// ---------------------------------------------------------------------------
// Raw document readers

interface LinkTag {
  rel: string;
  href: string;
  sizes: string;
  type: string;
}

interface Anchor {
  url: URL;
  text: string;
}

type JsonObject = Record<string, unknown>;

interface RawDocument {
  title: string;
  /** Text of the first few h1–h3 headings: what the page leads with. */
  headings: string[];
  meta: Map<string, string>;
  links: LinkTag[];
  anchors: Anchor[];
  jsonLd: JsonObject[];
}

const MAX_ANCHORS = 4000;

function readDocument(html: string, base: URL): RawDocument {
  const withoutComments = html.replace(/<!--[\s\S]*?-->/g, "");

  const titleMatch = withoutComments.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? cleanText(titleMatch[1]) : "";

  const meta = new Map<string, string>();
  for (const m of withoutComments.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = parseAttrs(m[0]);
    const key = (attrs.property || attrs.name || attrs.itemprop || "").toLowerCase().trim();
    const content = (attrs.content ?? "").trim();
    if (key && content && !meta.has(key)) meta.set(key, content);
  }

  const links: LinkTag[] = [];
  for (const m of withoutComments.matchAll(/<link\b[^>]*>/gi)) {
    const attrs = parseAttrs(m[0]);
    if (attrs.rel && attrs.href) {
      links.push({ rel: attrs.rel.toLowerCase(), href: attrs.href, sizes: attrs.sizes ?? "", type: (attrs.type ?? "").toLowerCase() });
    }
  }

  const jsonLd: JsonObject[] = [];
  for (const m of withoutComments.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    const raw = m[1].trim();
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      try {
        data = JSON.parse(decodeEntities(raw));
      } catch {
        continue;
      }
    }
    walkJsonLd(data, jsonLd, 0);
  }

  // Anchors: ignore anything inside <script>/<style>/<noscript>.
  const body = withoutComments.replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, " ");
  const anchors: Anchor[] = [];
  for (const m of body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    if (anchors.length >= MAX_ANCHORS) break;
    const attrs = parseAttrs(`<a ${m[1]}>`);
    const url = resolveUrl(attrs.href, base);
    if (!url) continue;
    const text = cleanText(m[2]) || attrs["aria-label"] || attrs.title || "";
    anchors.push({ url, text: text.slice(0, 120) });
  }

  const headings: string[] = [];
  for (const m of body.matchAll(/<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>/gi)) {
    const text = cleanText(m[2]);
    if (text && text.length <= 160) headings.push(text);
    if (headings.length >= 12) break;
  }

  return { title, headings, meta, links, anchors, jsonLd };
}

function walkJsonLd(value: unknown, out: JsonObject[], depth: number): void {
  if (depth > 5 || out.length > 200) return;
  if (Array.isArray(value)) {
    for (const v of value) walkJsonLd(v, out, depth + 1);
    return;
  }
  if (!value || typeof value !== "object") return;
  const obj = value as JsonObject;
  out.push(obj);
  if (obj["@graph"]) walkJsonLd(obj["@graph"], out, depth + 1);
  // A WebSite / WebPage often nests the organisation as its publisher.
  for (const key of ["publisher", "provider", "mainEntity", "about"]) {
    if (obj[key] && typeof obj[key] === "object") walkJsonLd(obj[key], out, depth + 1);
  }
}

// ---------------------------------------------------------------------------
// JSON-LD organisation

const ORG_TYPE_RE = /organization|corporation|business|company|store|ngo|airline|bank|insurance/i;

function types(node: JsonObject): string[] {
  const t = node["@type"];
  return Array.isArray(t) ? t.filter((x): x is string => typeof x === "string") : typeof t === "string" ? [t] : [];
}

function asText(v: unknown): string {
  if (typeof v === "string") return cleanText(v);
  if (typeof v === "number") return String(v);
  if (v && typeof v === "object") {
    const o = v as JsonObject;
    if (typeof o.name === "string") return cleanText(o.name);
    if (typeof o["@value"] === "string") return cleanText(o["@value"]);
  }
  return "";
}

function asUrl(v: unknown): string {
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return asUrl(v[0]);
  if (v && typeof v === "object") {
    const o = v as JsonObject;
    return asUrl(o.url ?? o.contentUrl ?? o["@id"] ?? "");
  }
  return "";
}

function pickOrganization(nodes: JsonObject[], domain: string): JsonObject | null {
  const orgs = nodes.filter((n) => types(n).some((t) => ORG_TYPE_RE.test(t)));
  if (!orgs.length) return null;
  const root = alnum(rootLabel(domain));
  const score = (o: JsonObject) => {
    let s = 0;
    const url = asUrl(o.url);
    try {
      if (url && isSameSite(new URL(url).hostname, domain)) s += 2;
    } catch {
      /* ignore */
    }
    const name = alnum(asText(o.name));
    if (name && (name === root || root.includes(name) || name.includes(root))) s += 2;
    if (o.address || o.sameAs || o.logo) s += 1;
    return s;
  };
  return [...orgs].sort((a, b) => score(b) - score(a))[0];
}

// ---------------------------------------------------------------------------
// Individual fields

const GENERIC_NAME_RE =
  /^(home|homepage|home page|welcome|index|official (site|website)|untitled|loading\.*|default|main|landing|start)$/i;

function cleanName(raw: string): string | null {
  const name = cleanText(raw)
    .replace(/^(home|welcome)\s*[-|–—:]\s*/i, "")
    .replace(/\s*[-|–—:]\s*(home|homepage|official (site|website))$/i, "")
    .replace(/[\s™®©]+$/, "")
    .replace(/,?\s+(inc\.?|incorporated|llc|l\.l\.c\.|ltd\.?|limited|gmbh|corp\.?|corporation|pbc|plc|s\.a\.|ag|b\.v\.)$/i, "")
    .trim();
  if (!name || name.length > 50 || GENERIC_NAME_RE.test(name)) return null;
  return name;
}

function matchesDomain(candidate: string, domain: string): boolean {
  const root = alnum(rootLabel(domain));
  const c = alnum(candidate);
  if (!c || !root) return false;
  return c === root || (c.length >= 3 && root.includes(c)) || (root.length >= 3 && c.startsWith(root));
}

const TITLE_SPLIT_RE = /\s*[|–—·•»]\s*|\s+-\s+|:\s+/;

function pickName(doc: RawDocument, org: JsonObject | null, domain: string): string | undefined {
  const orgName = org ? cleanName(asText(org.name)) : null;
  const siteName = cleanName(doc.meta.get("og:site_name") ?? "");
  const appName = cleanName(doc.meta.get("application-name") ?? "");
  const titleParts = [doc.title, doc.meta.get("og:title") ?? ""]
    .flatMap((t) => cleanText(t).split(TITLE_SPLIT_RE))
    .map((p) => cleanName(p))
    .filter((p): p is string => Boolean(p));

  const ordered = [orgName, siteName, appName, ...titleParts].filter((c): c is string => Boolean(c));
  const matching = ordered.find((c) => matchesDomain(c, domain));
  if (matching) return matching;
  // Nothing matches the domain: only trust explicit, short organisation names.
  if (orgName && orgName.length <= 40) return orgName;
  if (siteName && siteName.length <= 30) return siteName;
  return undefined;
}

function pickDescription(doc: RawDocument, org: JsonObject | null): string | undefined {
  const candidates = [
    doc.meta.get("og:description"),
    doc.meta.get("description"),
    doc.meta.get("twitter:description"),
    org ? asText(org.description) : "",
  ];
  for (const c of candidates) {
    const text = cleanText(c ?? "");
    if (text.length >= 12) return truncate(text, 320);
  }
  return undefined;
}

export function normalizeLinkedIn(href: string): string | null {
  try {
    const url = new URL(href);
    if (!/(^|\.)linkedin\.com$/i.test(url.hostname)) return null;
    const m = url.pathname.match(/^\/(company|school|showcase)\/([^/?#]+)/i);
    if (!m) return null;
    const slug = decodeURIComponent(m[2]).trim();
    if (!slug || /^(linkedin|login|share|sharearticle)$/i.test(slug)) return null;
    return `https://www.linkedin.com/${m[1].toLowerCase()}/${encodeURIComponent(slug)}`;
  } catch {
    return null;
  }
}

function pickLinkedIn(doc: RawDocument, org: JsonObject | null): string | undefined {
  const sameAs = org?.sameAs;
  const fromSchema = (Array.isArray(sameAs) ? sameAs : [sameAs])
    .map((v) => (typeof v === "string" ? normalizeLinkedIn(v) : null))
    .find(Boolean);
  if (fromSchema) return fromSchema;

  const counts = new Map<string, number>();
  for (const a of doc.anchors) {
    const li = normalizeLinkedIn(a.url.href);
    if (li) counts.set(li, (counts.get(li) ?? 0) + 1);
  }
  let best: string | undefined;
  let bestCount = 0;
  for (const [url, n] of counts) {
    if (n > bestCount) {
      best = url;
      bestCount = n;
    }
  }
  return best;
}

const ATS_HOST_RE =
  /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|myworkdayjobs\.com|smartrecruiters\.com|recruitee\.com|teamtailor\.com|bamboohr\.com|jobvite\.com|breezy\.hr|personio\.(de|com)|pinpointhq\.com|rippling-ats\.com|gem\.com|join\.com|homerun\.co|workatastartup\.com)$/i;
const CAREERS_TEXT_RE =
  /^(careers?|jobs|job openings|join (us|our team|the team)|we('|’)re hiring|work (with|for|at) us|open (roles|positions)|hiring|vacancies|careers at .{1,30})$/i;
const CAREERS_HOST_RE = /^(careers?|jobs|join|work|hiring)\./i;

function pickCareers(doc: RawDocument, domain: string): string | undefined {
  let best: { url: string; score: number } | null = null;
  for (const a of doc.anchors) {
    const host = a.url.hostname.toLowerCase();
    if (/(^|\.)linkedin\.com$/.test(host)) continue;
    const sameSite = isSameSite(host, domain);
    let score = 0;
    if (ATS_HOST_RE.test(host) && a.url.pathname.length > 1) score = 5;
    else if (sameSite && CAREERS_HOST_RE.test(host)) score = 5;
    else if (sameSite && CAREERS_PATH_RE.test(a.url.pathname)) score = 4;
    else if (sameSite && CAREERS_TEXT_RE.test(a.text.trim())) score = 2;
    if (!score) continue;
    if (CAREERS_TEXT_RE.test(a.text.trim())) score += 1;
    const url = `${a.url.origin}${a.url.pathname.replace(/\/+$/, "") || ""}`;
    // Prefer higher scores, then shorter (less specific) URLs.
    if (!best || score > best.score || (score === best.score && url.length < best.url.length)) best = { url, score };
  }
  return best?.url;
}

function parseSizes(sizes: string): number {
  if (/any/i.test(sizes)) return 512;
  const m = sizes.match(/(\d+)\s*x\s*(\d+)/i);
  return m ? Math.min(Number(m[1]), Number(m[2])) : 0;
}

function pickLogo(doc: RawDocument, org: JsonObject | null, base: URL): string | undefined {
  type Candidate = { url: URL; rank: number };
  const candidates: Candidate[] = [];
  for (const link of doc.links) {
    const url = resolveUrl(link.href, base);
    if (!url) continue;
    const rels = link.rel.split(/\s+/);
    const size = parseSizes(link.sizes);
    const isSvg = link.type.includes("svg") || /\.svg(\?|$)/i.test(url.pathname);
    if (rels.includes("apple-touch-icon") || rels.includes("apple-touch-icon-precomposed")) {
      candidates.push({ url, rank: 3000 + (size || 180) });
    } else if (rels.includes("icon") || rels.includes("shortcut")) {
      // Prefer large raster icons; SVG favicons often depend on page CSS for colour.
      candidates.push({ url, rank: 1000 + (isSvg ? 200 : size || 32) });
    } else if (rels.includes("mask-icon")) {
      continue; // monochrome mask, not a logo
    }
  }
  const orgLogo = org ? resolveUrl(asUrl(org.logo), base) : null;
  if (orgLogo) candidates.push({ url: orgLogo, rank: 1100 });

  const ogImage = resolveUrl(doc.meta.get("og:image") ?? "", base);
  const w = Number(doc.meta.get("og:image:width"));
  const h = Number(doc.meta.get("og:image:height"));
  if (ogImage && w > 0 && h > 0 && w / h > 0.8 && w / h < 1.25) candidates.push({ url: ogImage, rank: 500 });

  candidates.sort((a, b) => b.rank - a.rank);
  return candidates[0]?.url.href;
}

function pickLocation(org: JsonObject | null): string | undefined {
  if (!org) return undefined;
  const sources = [org.address, (org.location as JsonObject | undefined)?.address, org.location].flatMap((v) =>
    Array.isArray(v) ? v : [v],
  );
  for (const src of sources) {
    if (!src) continue;
    if (typeof src === "string") {
      const text = cleanText(src);
      if (text && text.length <= 80) {
        // "1 Main St, San Francisco, CA 94105, US" -> keep the last meaningful parts.
        const parts = text.split(",").map((p) => p.trim()).filter((p) => p && !/\d{3,}/.test(p) && !/^\d/.test(p));
        if (parts.length) return parts.slice(0, 2).join(", ");
      }
      continue;
    }
    if (typeof src !== "object") continue;
    const a = src as JsonObject;
    const city = asText(a.addressLocality);
    const region = asText(a.addressRegion);
    const country = asText(a.addressCountry);
    const loc = [city, region || country].filter(Boolean).join(", ");
    if (loc && loc.length <= 60) return loc;
  }
  return undefined;
}

export function sizeFromEmployees(n: number): CompanySize | undefined {
  if (!Number.isFinite(n) || n <= 0) return undefined;
  const limits = [10, 50, 200, 500, 1000, 5000];
  const index = limits.findIndex((limit) => n <= limit);
  return COMPANY_SIZES[index === -1 ? COMPANY_SIZES.length - 1 : index];
}

function pickSize(org: JsonObject | null): CompanySize | undefined {
  const raw = org?.numberOfEmployees;
  if (raw === undefined || raw === null) return undefined;
  const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/[^\d.]/g, "")) : NaN);
  if (typeof raw === "object" && !Array.isArray(raw)) {
    const o = raw as JsonObject;
    return sizeFromEmployees(num(o.value ?? o.maxValue ?? o.minValue));
  }
  return sizeFromEmployees(num(raw));
}

// ---------------------------------------------------------------------------
// Public API

const CHALLENGE_TITLE_RE =
  /^(just a moment|attention required|access denied|verify you are human|checking your browser|please wait|security check|ddos-guard|are you a robot|one more step|request blocked)/i;

/** True for bot-protection interstitials (Cloudflare challenge etc.). */
export function isChallengePage(html: string): boolean {
  const title = (html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").trim();
  return CHALLENGE_TITLE_RE.test(cleanText(title)) || /<form[^>]+id=["']challenge-form/i.test(html) || /cf-chl-/i.test(html.slice(0, 20000));
}

/**
 * Extract details from a homepage. `pageUrl` is the final URL after redirects
 * and is used to resolve relative links.
 */
export function extractDetails(html: string, pageUrl: URL): EnrichedDetails {
  const domain = pageUrl.hostname.toLowerCase().replace(/^www\d*\./, "");
  const doc = readDocument(html, pageUrl);
  const org = pickOrganization(doc.jsonLd, domain);

  const name = pickName(doc, org, domain);
  const description = pickDescription(doc, org);
  const industry = guessIndustry({
    strong: [doc.title, doc.meta.get("og:title") ?? "", doc.meta.get("og:site_name") ?? ""].join(" \n "),
    weak: [description ?? "", doc.meta.get("keywords") ?? "", org ? asText(org.description) : "", ...doc.headings].join(" \n "),
  });

  const details: EnrichedDetails = {
    name,
    description,
    careersUrl: pickCareers(doc, domain),
    linkedinUrl: pickLinkedIn(doc, org),
    location: pickLocation(org),
    industry,
    size: pickSize(org),
    logoUrl: pickLogo(doc, org, pageUrl),
  };
  // Drop empty keys so the payload only carries what was found.
  for (const key of Object.keys(details) as Array<keyof EnrichedDetails>) {
    if (details[key] === undefined || details[key] === "") delete details[key];
  }
  return details;
}
