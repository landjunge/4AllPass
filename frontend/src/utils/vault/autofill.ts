import type { EntryDraft } from "../../types/vault.ts";

export type AutofillState = "ready" | "insecure" | "no-credentials" | "missing-url" | "invalid-url";

export interface AutofillStatus {
  state: AutofillState;
  host: string;
  /** http(s) address that may be opened in the browser, otherwise null. */
  openUrl: string | null;
}

function isLoopback(host: string): boolean {
  const bare = host.toLowerCase().replace(/^\[|\]$/g, "");
  return bare === "127.0.0.1" || bare === "localhost" || bare === "::1";
}

/**
 * What the browser extension can do for a website login. The extension fills (it needs
 * a browser page and the user's action), this only states whether the entry is ready
 * for it, with the same scheme rule as the extension: https, or http on loopback or
 * when the stored URL itself is http (then flagged as insecure). Null for other kinds.
 */
export function autofillStatus(draft: Pick<EntryDraft, "kind" | "url" | "username" | "password">): AutofillStatus | null {
  if (draft.kind !== "web") return null;
  const raw = draft.url.trim();
  if (!raw) return { state: "missing-url", host: "", openUrl: null };
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { state: "invalid-url", host: "", openUrl: null };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { state: "invalid-url", host: "", openUrl: null };
  }
  const host = url.hostname;
  const openUrl = url.href;
  if (!draft.username && !draft.password) return { state: "no-credentials", host, openUrl };
  const secure = url.protocol === "https:" || isLoopback(host);
  return { state: secure ? "ready" : "insecure", host, openUrl };
}
