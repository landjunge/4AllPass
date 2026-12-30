import { resolveProvider } from "@4allpass/providers";

export interface FillEntry {
  id: string;
  title: string;
  username: string;
  password: string;
  url: string;
  kind?: string;
  providerId?: string;
  totpSecret?: string;
}

const PROVIDER_FILL_MIN = 0.95;

export function hostnameOf(value: string): string | null {
  try {
    // URL.hostname, not string splits: github.com@evil.com → evil.com;
    // IDN homographs → punycode. Tests in match.test.ts.
    const host = new URL(value).hostname.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
    return host || null;
  } catch {
    return null;
  }
}

function isLoopbackHost(host: string): boolean {
  const bare = host.toLowerCase().replace(/^\[|\]$/g, "");
  return bare === "127.0.0.1" || bare === "localhost" || bare === "::1";
}

/** URL origins include the port. Never infer permission from a provider or DNS suffix. */
function fillOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.username || url.password) return null;
    if (url.protocol === "https:" || (url.protocol === "http:" && isLoopbackHost(url.hostname))) {
      return url.origin;
    }
  } catch {
    // Invalid or absent targets never match.
  }
  return null;
}

/** Overwrite unlocked strings. JS cannot securely zeroize; still clear all of them. */
export function wipeFillEntry(entry: FillEntry): void {
  entry.username = "";
  entry.password = "";
  entry.totpSecret = "";
}

export function entriesForPage(entries: FillEntry[], pageUrl: string): FillEntry[] {
  const origin = fillOrigin(pageUrl);
  return origin ? entries.filter((entry) => entry.kind === "web" && fillOrigin(entry.url) === origin) : [];
}

/** A detected provider can narrow the allowed set, never expand it. */
export function entriesForProvider(entries: FillEntry[], providerId: string, pageUrl: string): FillEntry[] {
  const origin = fillOrigin(pageUrl);
  if (!origin || !providerId) return [];
  const page = resolveProvider(origin);
  if (page.providerId !== providerId || page.confidence < PROVIDER_FILL_MIN) return [];
  const shape = new Map([
    ["github", /^(?:ghp_|github_pat_)[a-zA-Z0-9_-]+$/],
    ["openai", /^sk-(?:proj|svcacct)-[a-zA-Z0-9_-]+$/],
    ["openrouter", /^sk-or-[a-zA-Z0-9_-]+$/],
    ["stripe", /^sk_(?:live|test)_[a-zA-Z0-9_-]+$/],
  ]).get(providerId);
  if (!shape) return [];
  return entries.filter((entry) => entry.kind === "api" && entry.providerId === providerId && shape.test(entry.password) &&
    fillOrigin(entry.url) === origin);
}

/** Popup list only — never the password. */
export function maskUsername(name: string): string {
  const value = name.trim();
  if (!value) return "";
  const at = value.indexOf("@");
  if (at > 0) {
    const user = value.slice(0, at);
    const domain = value.slice(at + 1);
    const head = user.charAt(0);
    return `${head}***@${domain}`;
  }
  if (value.length <= 2) return "*".repeat(value.length);
  return `${value.charAt(0)}***${value.charAt(value.length - 1)}`;
}

export function publicPicks(entries: FillEntry[]): Array<{ id: string; title: string; username: string }> {
  return entries.map((entry) => ({
    id: entry.id,
    title: entry.title,
    username: maskUsername(entry.username),
  }));
}
