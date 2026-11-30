/** Ensure a URL-ish string has a protocol. Returns "" for blank input. */
export function ensureProtocol(raw: string): string {
  const value = raw.trim();
  if (!value) return "";
  if (/^[a-z][a-z\d+\-.]*:\/\//i.test(value)) return value;
  return `https://${value.replace(/^\/+/, "")}`;
}

/**
 * Normalize a website into a comparable domain:
 * "HTTPS://www.Stripe.com/jobs?x=1" -> "stripe.com".
 * Returns null when the input cannot be parsed as a host.
 */
export function normalizeDomain(raw: string): string | null {
  const withProtocol = ensureProtocol(raw);
  if (!withProtocol) return null;
  try {
    const url = new URL(withProtocol);
    const host = url.hostname
      .toLowerCase()
      .replace(/^www\d*\./, "")
      .replace(/\.+$/, "");
    if (!host || !host.includes(".") || /\s/.test(host)) return null;
    return host;
  } catch {
    return null;
  }
}

/** Normalize a user-provided website into a canonical, openable URL. */
export function normalizeWebsite(raw: string): string {
  const withProtocol = ensureProtocol(raw);
  try {
    const url = new URL(withProtocol);
    const path = url.pathname === "/" ? "" : url.pathname.replace(/\/+$/, "");
    return `${url.protocol}//${url.host.toLowerCase()}${path}`;
  } catch {
    return withProtocol;
  }
}

export function isValidOptionalUrl(raw: string): boolean {
  if (!raw.trim()) return true;
  try {
    const url = new URL(ensureProtocol(raw));
    return url.hostname.includes(".");
  } catch {
    return false;
  }
}

/** Returns the URL when it is an absolute http(s) URL, otherwise "". Safe for <img src>. */
export function safeHttpUrl(raw: string | undefined | null): string {
  const value = (raw ?? "").trim();
  if (!value) return "";
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

/** Paths that are a company's careers/jobs page: /careers, /en/jobs, /company/join-us … */
export const CAREERS_PATH_RE =
  /^\/(?:[a-z]{2}(?:[-_][a-z]{2})?\/)?(?:about\/|company\/|en\/)?(careers?|jobs|join(?:-us)?|join-the-team|work-with-us|work-at-[a-z0-9-]+|hiring|open-positions|openings|vacancies|opportunities)(?:\/|\.html?|$)/i;

/**
 * Split a link into the company's homepage and, when the link points at a
 * careers page, that careers URL. "acme.com/careers" -> { home: "https://acme.com", careers: "https://acme.com/careers" }.
 */
export function splitCareersLink(raw: string): { home: string; careers: string } | null {
  try {
    const url = new URL(ensureProtocol(raw));
    if (!CAREERS_PATH_RE.test(url.pathname)) return null;
    return { home: `${url.protocol}//${url.host.toLowerCase()}`, careers: normalizeWebsite(url.href) };
  } catch {
    return null;
  }
}

/**
 * Whether pasted text is a single website link ("acme.com", "https://acme.com/careers"),
 * as opposed to arbitrary text that happens to contain a dot.
 */
export function looksLikeWebsite(raw: string): boolean {
  const value = raw.trim();
  if (!value || value.length > 500 || /\s/.test(value)) return false;
  if (!/^https?:\/\//i.test(value) && !/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#]\S*)?$/i.test(value)) return false;
  const domain = normalizeDomain(value);
  if (!domain) return false;
  const tld = domain.split(".").pop() ?? "";
  return /^[a-z]{2,24}$/.test(tld) || tld.startsWith("xn--");
}

export function isValidOptionalEmail(raw: string): boolean {
  if (!raw.trim()) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.trim());
}

export function openExternal(raw: string): void {
  const href = ensureProtocol(raw);
  if (!href) return;
  window.open(href, "_blank", "noopener,noreferrer");
}
