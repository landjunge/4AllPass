/**
 * Optional Tauri shell adapter. Missing in a normal browser — overlay is enough there.
 * Never pass vault secrets through these calls.
 */

export interface DesktopAccessDetail {
  requestId: string;
  application: string;
  provider: string;
  scope: string[];
  ttlSeconds: number;
}

export interface DesktopAccessDecision {
  requestId: string;
  allow: boolean;
}

export async function promptDesktopAccess(detail: DesktopAccessDetail): Promise<boolean> {
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("access_prompt", {
      requestId: detail.requestId,
      application: detail.application,
      provider: detail.provider,
      scope: detail.scope,
      ttlSeconds: detail.ttlSeconds,
    });
    return true;
  } catch {
    return false;
  }
}

export async function dismissDesktopAccess(): Promise<void> {
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("access_dismiss");
  } catch {
    // Browser / PWA.
  }
}

export type FamilySwitchOutcome = "focused" | "failed" | "uncertain" | "missing" | "opened";

export type FamilySwitchResult = FamilySwitchOutcome | "permission-required" | "bring-to-front" | "ambiguous";

const FAMILY_OUTCOMES: readonly FamilySwitchResult[] = [
  "focused",
  "failed",
  "uncertain",
  "missing",
  "opened",
  "permission-required",
  "bring-to-front",
  "ambiguous",
];

// Survives header remounts. A lost native receipt must not become a fresh
// dispatch merely because the shared renderer was destroyed and mounted again.
let familySwitchBlocked = false;

/** Ask the native host to switch the visible family product. Catalog id only. */
export async function familySwitch(targetId: string): Promise<FamilySwitchResult> {
  let invoke: typeof import("@tauri-apps/api/core").invoke;
  try {
    ({ invoke } = await import("@tauri-apps/api/core"));
  } catch {
    return "missing";
  }
  if (familySwitchBlocked) return "uncertain";
  familySwitchBlocked = true;
  try {
    const outcome = await invoke<string>("family_switch", { target: targetId });
    const result = FAMILY_OUTCOMES.includes(outcome as FamilySwitchResult)
      ? (outcome as FamilySwitchResult)
      : "uncertain";
    familySwitchBlocked = result === "uncertain";
    return result;
  } catch {
    // Once dispatched, a lost IPC response may conceal an executed switch.
    // The shared header blocks uncertain outcomes instead of offering retry.
    return "uncertain";
  }
}

/** Magnet mode (shared family window frame). Null outside the packaged app. */
export async function magnetState(): Promise<boolean | null> {
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<boolean>("magnet_state");
  } catch {
    return null;
  }
}

export async function magnetToggle(): Promise<boolean | null> {
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<boolean>("magnet_toggle");
  } catch {
    return null;
  }
}

export async function launchAtLoginEnabled(): Promise<boolean | null> {
  try {
    const { isEnabled } = await import("@tauri-apps/plugin-autostart");
    return await isEnabled();
  } catch {
    return null;
  }
}

export async function setLaunchAtLogin(enabled: boolean): Promise<boolean> {
  try {
    const { enable, disable } = await import("@tauri-apps/plugin-autostart");
    if (enabled) await enable();
    else await disable();
    return true;
  } catch {
    return false;
  }
}

export async function listenDesktopLock(handler: () => void): Promise<() => void> {
  try {
    const { listen } = await import("@tauri-apps/api/event");
    return await listen("desktop-lock", () => {
      handler();
    });
  } catch {
    return () => undefined;
  }
}

export async function listenDesktopAccessDecision(
  handler: (decision: DesktopAccessDecision) => void,
): Promise<() => void> {
  try {
    const { listen } = await import("@tauri-apps/api/event");
    return await listen<DesktopAccessDecision>("access-decision", (event) => {
      handler(event.payload);
    });
  } catch {
    return () => undefined;
  }
}

export interface ProviderKeyCheckItem {
  id: string;
  providerId: string;
  /** The decrypted key value. Stays in-process; never logged, never echoed back. */
  key: string;
}

export interface ProviderKeyCheckResult {
  id: string;
  status:
    | "valid"
    | "invalid"
    | "insufficient_permission"
    | "quota_exceeded"
    | "unreachable"
    | "not_checkable";
  scopeHint: string | null;
  /** Issue #279. Mirrors `KeyExpiry` in `provider_key_check.rs`: a real
   * expiry the provider reported (currently only GitHub's fine-grained/
   * expiring PATs via its `github-authentication-token-expiration` response
   * header), or `unknown` — never a guessed/estimated lifetime. */
  expiry: { kind: "unknown" } | { kind: "known"; expiresAt: string };
}

/**
 * Explicit, user-triggered check of one or more vault entries against the
 * real provider domain — never 4AllPass's own server, never ChatGPT, never a
 * log. Outside the desktop shell (no trusted native transport exists there)
 * every item comes back `not_checkable` rather than attempting a fetch that
 * would be blocked by CSP or would bypass the trusted-client boundary.
 */
export async function checkProviderKeys(items: ProviderKeyCheckItem[]): Promise<ProviderKeyCheckResult[]> {
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<ProviderKeyCheckResult[]>("check_provider_keys", { items });
  } catch {
    return items.map((item) => ({ id: item.id, status: "not_checkable", scopeHint: null, expiry: { kind: "unknown" } }));
  }
}

/**
 * Opens the given provider's verified, official key-creation page in the
 * user's default *external* browser — never the 4AllPass webview (issue
 * #278). The Rust command maps `providerId` to one of a small fixed
 * allow-list of official URLs and rejects anything else; this call never
 * carries a URL across the IPC boundary. Returns whether the OS call
 * actually happened: `false` outside the desktop shell (no trusted native
 * transport exists there) or when the provider id was not recognized.
 */
export async function openProviderKeyPage(providerId: string): Promise<boolean> {
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("open_provider_key_page", { providerId });
    return true;
  } catch {
    return false;
  }
}

/**
 * Opens TollGate's local dashboard (`http://127.0.0.1:8787`) in the user's
 * default *external* browser — never the 4AllPass webview (issue #279,
 * point 9). TollGate is a separate, self-contained product; 4AllPass never
 * fetches its API, never reads or shows its limits/cost data, and never
 * sends a vault key or password to it. The Rust command takes no
 * parameters and always opens the same fixed URL; this call carries no
 * data across the IPC boundary at all. Returns whether the OS call
 * actually happened: `false` outside the desktop shell (no trusted native
 * transport exists there).
 */
export async function openTollgateDashboard(): Promise<boolean> {
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("open_tollgate_dashboard");
    return true;
  } catch {
    return false;
  }
}

// Main webview only. No path, URL, provider or shell command comes from the caller.
export async function readActiveOpenCodeRouter(): Promise<string> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<string>("import_opencode_openrouter");
}

// No credential is read until the native gate has a matching, pending KirOS turn.
export async function brokerReview(account: string, current: () => string | undefined) {
  const { invoke } = await import("@tauri-apps/api/core");
  const offer = await invoke<string>("kiros_offer", { account });
  if (offer === "idle" || offer === "done") return offer;
  if (!/^[1-9][0-9]{0,19}$/.test(offer)) throw new Error("unavailable");
  const key = current();
  if (!key) throw new Error("locked");
  return invoke<string>("kiros_finish", { account, id: offer, key });
}

export type KirOSCLIOffer = {
  offer: string;
  request: {id: string; version: string; model: string; prompt: string};
};

export async function brokerCLIReview(account: string, requestId: string): Promise<KirOSCLIOffer> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<KirOSCLIOffer>("kiros_cli_offer", {account, requestId});
}

export async function brokerCLIFinish(account: string, id: string, key: string): Promise<string> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<string>("kiros_cli_finish", {account, id, key});
}

export async function brokerCLICancel(account: string, id: string): Promise<void> {
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke<void>("kiros_cli_cancel", {account, id});
}
