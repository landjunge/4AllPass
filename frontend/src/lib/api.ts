/**
 * Typed client for the 4AllPass API.
 *
 * Everything crossing this boundary is already encrypted or is metadata. The
 * session token lives in memory and origin-scoped storage; it authenticates the
 * account, not the vault.
 */
import type {
  WireDeviceKeyEnvelope,
  WireKeyEnvelope,
  WireSealedManifest,
  WireVaultSnapshot,
} from "@4allpass/crypto";

import { deviceId } from "./device-identity.ts";
import { OfflineTransportError, type SidecarOfflineCode, snapshotCache, reconcileTrash, rememberTrashReceipt, forgetTrashReceipt, finishVaultRemoval } from "./snapshot-cache.ts";
import { readStorageOrigin } from "./storage-origin.ts";

const SIDECAR_API = "http://127.0.0.1:8788/api/v1";

function target() {
  const desktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
  const remote = typeof window !== "undefined" ? readStorageOrigin() : null;
  const sidecar = desktop && !remote;
  const base = remote ? `${remote}/api/v1` : sidecar ? SIDECAR_API : "/api/v1";
  // A local IPC route and a configured HTTP endpoint are distinct authorities.
  const scope = sidecar ? "sidecar" : base;
  return { base, sidecar, scope, desktop };
}

const TOKEN_KEY = "4allpass.session";

function sessionKey(route: ReturnType<typeof target>): string {
  return route.base === "/api/v1" ? TOKEN_KEY : `${TOKEN_KEY}:${route.scope}`;
}

export type SidecarErrorCode =
  | "offline_network"
  | "offline_timeout"
  | "offline_io"
  | "validation"
  | "protocol"
  | "capability"
  | "internal";

export class SidecarRequestError extends Error {
  readonly code: SidecarErrorCode;

  constructor(code: SidecarErrorCode) {
    super("desktop sidecar request failed");
    this.name = "SidecarRequestError";
    this.code = code;
  }
}

const OFFLINE_SIDECAR_CODES = new Set<SidecarErrorCode>([
  "offline_network",
  "offline_timeout",
  "offline_io",
]);
const SIDECAR_ERROR_CODES = new Set<SidecarErrorCode>([
  ...OFFLINE_SIDECAR_CODES,
  "validation",
  "protocol",
  "capability",
  "internal",
]);

function sidecarErrorCode(error: unknown): SidecarErrorCode | null {
  if (typeof error !== "object" || error === null || !("code" in error)) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && SIDECAR_ERROR_CODES.has(code as SidecarErrorCode)
    ? (code as SidecarErrorCode)
    : null;
}

function isOfflineSidecarCode(code: SidecarErrorCode | null): code is SidecarOfflineCode {
  return code !== null && OFFLINE_SIDECAR_CODES.has(code);
}

/** Map only the typed local transport codes to the offline/cache classifier. */
export function classifySidecarTransportRejection(error: unknown): OfflineTransportError | null {
  const code = sidecarErrorCode(error);
  return isOfflineSidecarCode(code) ? new OfflineTransportError(code) : null;
}

/** Preserve validation/protocol/capability; never classify them as offline. */
export function classifySidecarRequestError(error: unknown): SidecarRequestError {
  return new SidecarRequestError(sidecarErrorCode(error) ?? "capability");
}

export interface AccountSession {
  token: string;
  expiresIn: number;
  accountId: string;
  email: string;
  deviceId: string;
}

export interface TrashedVault {
  vaultId: string;
  ticket: string;
  expiresAt: number;
}

export interface VaultSummary {
  vaultId: string;
  cryptoProtocolVersion: number;
  activeRevision: number | null;
  activeVaultKeyVersion: number | null;
  createdAt: string;
}

/** One stored revision, metadata only. `entryCount` counts ciphertext rows. */
export interface VaultRevisionSummary {
  revision: number;
  vaultKeyVersion: number;
  createdAt: string;
  entryCount: number;
  isActive: boolean;
}

export interface CredentialSummary {
  id: string;
  credentialId: string;
  rpId: string;
  mechanism: "prf" | "large_blob" | "uv_gated_local";
  prfSupported: boolean;
  largeBlobSupported: boolean;
  userVerificationRequired: boolean;
  hasMirroredDeviceKeyEnvelope: boolean;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  serverVerified?: boolean;
  verification?: "client_asserted" | "cose_verified";
}

export interface DeviceSummary {
  deviceId: string;
  label: string;
  platform: string | null;
  userAgentSummary: string | null;
  createdAt: string;
  lastSeenAt: string | null;
  revokedAt: string | null;
  hasDeviceEnvelope: boolean;
  revocation?: "none" | "metadata_only";
  credentials: CredentialSummary[];
}

export interface HistoryRemoval {
  automatic?: boolean;
  accountPassword: string;
  ids: string[];
  replacements: {revision: number; original: WireSealedManifest; replacement: WireSealedManifest}[];
}

export interface ExpiryStep {
  ids: string[];
  replacements: HistoryRemoval["replacements"];
  successor: WireSealedManifest;
}

export interface SnapshotCommit {
  expirySteps?: ExpiryStep[];
  carryExpiry?: boolean;
  trashedEntryIds?: string[];
  restoredEntryId?: string;
  expectedRevision?: number;
  revision: number;
  vaultKeyVersion: number;
  cryptoProtocolVersion: 1;
  envelopes: WireKeyEnvelope[];
  entries: WireVaultSnapshot["entries"];
  sealedManifest?: WireSealedManifest;
}

export interface WebAuthnChallenge {
  challengeId: string;
  challenge: string;
  expiresIn: number;
  purpose: "create" | "assert";
}

export class ApiError extends Error {
  readonly status: number;
  readonly body: Record<string, unknown>;

  constructor(status: number, body: Record<string, unknown>) {
    super(typeof body.detail === "string" ? body.detail : `request failed (${status})`);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }

  get currentRevision(): number | null {
    const value = this.body.currentRevision;
    return typeof value === "number" ? value : null;
  }
}

let active: { value: string; route: ReturnType<typeof target> } | null = null;
let generation = 0;
let accountId: string | null = null;
let cleanupPending = false;

function trashContext() {
  const route = target();
  const epoch = generation;
  const owner = accountId;
  const checkSession = () => {
    if (epoch !== generation || target().scope !== route.scope || accountId !== owner) throw new Error("Session changed");
  };
  return { route, scope: JSON.stringify([route.scope, owner]), checkSession };
}

export function getToken(): string | null {
  const route = target();
  if (active) return active.route.scope === route.scope ? active.value : null;
  try {
    const store = route.desktop ? localStorage : sessionStorage;
    const key = sessionKey(route);
    // Ignore unbound values left by an older client at the same-origin key.
    if (key === TOKEN_KEY && store.getItem(`${key}.bound`) !== route.scope) return null;
    const value = store.getItem(key);
    if (value) active = { value, route };
    return value;
  } catch {
    return null;
  }
}

export function setToken(value: string | null): void {
  storeToken(value, !value && active ? active.route : target());
}

function storeToken(value: string | null, route: ReturnType<typeof target>): void {
  const key = sessionKey(route);
  generation++;
  accountId = null;
  cleanupPending = false;
  active = value ? { value, route } : null;
  const store = route.desktop ? localStorage : sessionStorage;
  if (key === TOKEN_KEY) store.removeItem(`${key}.bound`);
  if (value) {
    store.setItem(key, value);
    if (key === TOKEN_KEY) store.setItem(`${key}.bound`, route.scope);
  } else {
    store.removeItem(key);
  }
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  route = target(),
): Promise<T> {
  if (active && active.route.scope !== route.scope) throw new Error("Session origin changed");
  const token = active?.value;
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  headers["X-Device-Id"] = deviceId();
  let status: number;
  let text: string;
  if (route.sidecar) {
    const { invoke } = await import("@tauri-apps/api/core");
    let result: { status: number; body: string };
    try {
      result = await invoke<{ status: number; body: string }>("sidecar_http", {
        method,
        path: `/api/v1${path}`,
        headers,
        body: body !== undefined ? JSON.stringify(body) : null,
      });
    } catch (error) {
      const offline = classifySidecarTransportRejection(error);
      if (offline) throw offline;
      throw classifySidecarRequestError(error);
    }
    status = result.status;
    text = result.body;
  } else {
    const init: RequestInit = { method, headers, credentials: "omit", redirect: "error" };
    if (body !== undefined) init.body = JSON.stringify(body);
    // Native transports already have their own bounded request lifetime.
    if (path === "/vault-trash/restrictions" && typeof AbortSignal !== "undefined" && AbortSignal.timeout) {
      init.signal = AbortSignal.timeout(5000);
    }
    const response = await fetch(`${route.base}${path}`, init);
    status = response.status;
    text = await response.text();
  }
  if (status === 204) return undefined as T;
  const parsed: unknown = text ? JSON.parse(text) : {};
  if (status < 200 || status >= 300) {
    throw new ApiError(
      status,
      typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {},
    );
  }
  return parsed as T;
}

/** base64 → base64url without padding, for credential ids in URL paths. */
export function toPathId(base64: string): string {
  return base64.replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

async function authenticate(path: string, body?: unknown): Promise<AccountSession> {
  const route = target();
  const epoch = generation;
  const session = await request<AccountSession>("POST", path, body, route);
  if (epoch !== generation || target().scope !== route.scope) throw new Error("Session origin changed");
  storeToken(session.token, route);
  accountId = session.accountId;
  return session;
}

export const api = {
  async register(email: string, password: string): Promise<AccountSession> {
    return authenticate("/auth/register", { email, password });
  },

  async login(email: string, password: string): Promise<AccountSession> {
    return authenticate("/auth/login", { email, password });
  },

  async logout(): Promise<void> {
    try {
      const route = active?.route ?? target();
      await request<void>("POST", "/auth/logout", undefined, route);
    } finally {
      setToken(null);
    }
  },

  async me(): Promise<{ id: string; email: string; createdAt: string }> {
    const { route, checkSession } = trashContext();
    const user = await request<{ id: string; email: string; createdAt: string }>("GET", "/auth/me", undefined, route);
    checkSession();
    if (typeof user?.id !== "string" || !user.id) throw new Error("Unconfirmed account");
    accountId = user.id;
    return user;
  },

  cleanupUnconfirmed(): boolean {
    return cleanupPending;
  },

  listTrashedVaults(): Promise<TrashedVault[]> {
    return request("GET", "/vault-trash");
  },

  restrictions(): Promise<{vaults: string[]; removedVaults?: {vaultId:string;ticket:string}[]; entries: {vaultId: string; id: string}[]}> {
    return request("GET", "/vault-trash/restrictions");
  },

  async emptyVaultTrash(rows: TrashedVault[], accountPassword: string): Promise<{externalCopiesVerified: false}> {
    const { scope, checkSession } = trashContext();
    const items = rows.map(({ vaultId, ticket }) => ({ vaultId, ticket }));
    const result = await request<{ state: string; externalCopiesVerified: false; items: typeof items }>(
      "POST", "/vault-trash/empty", { items, accountPassword });
    if (result?.state !== "database_removed" || result.externalCopiesVerified !== false ||
        result.items?.length !== items.length || items.some((item, index) =>
          item.ticket !== result.items[index]?.ticket || item.vaultId !== result.items[index]?.vaultId)) {
      throw new Error("Unconfirmed removal");
    }
    for (const row of items) {
      checkSession();
      await finishVaultRemoval(scope, row, snapshotCache());
    }
    return result;
  },

  async trashVault(id: string, revision: number, accountPassword: string): Promise<TrashedVault> {
    const { scope, checkSession } = trashContext();
    const row = await request<TrashedVault>("POST", `/vault-trash/${encodeURIComponent(id)}/move`, { revision, accountPassword });
    if (row?.vaultId !== id || !row.ticket || !Number.isSafeInteger(row.expiresAt)) throw new Error("Unconfirmed move");
    checkSession();
    rememberTrashReceipt(scope, row);
    await snapshotCache().remove(id, true);
    return row;
  },

  async decideVault(id: string, ticket: string, action: "restore" | "purge", accountPassword: string):
    Promise<{ state: "database_removed" | "restored" }> {
    const { scope, checkSession } = trashContext();
    const result = await request<{ state: "database_removed" | "restored"; externalCopiesVerified?: false;
      vaultId: string; ticket: string }>("POST", `/vault-trash/${encodeURIComponent(id)}/decide`, { ticket, action, accountPassword });
    if (result?.vaultId !== id || result.ticket !== ticket || (action === "purge"
      ? result.state !== "database_removed" || result.externalCopiesVerified !== false
      : result.state !== "restored")) throw new Error("Unconfirmed action");
    checkSession();
    if (action === "restore") forgetTrashReceipt(scope, id, ticket);
    else await finishVaultRemoval(scope, result, snapshotCache());
    return result;
  },

  async listVaults(): Promise<VaultSummary[]> {
    const { route, scope, checkSession } = trashContext();
    const rows = await request<VaultSummary[]>("GET", "/vaults", undefined, route);
    checkSession();
    let confirmed = false;
    try {
      confirmed = await reconcileTrash(scope, rows.map(row => row.vaultId), async () => {
        const ledger = await api.restrictions();
        checkSession();
        return ledger.removedVaults ?? [];
      }, snapshotCache(), Date.now(), checkSession);
    } catch {
      // Keep outstanding receipts. Cleanup failure must not invalidate an authenticated list.
    }
    checkSession();
    cleanupPending = !confirmed;
    return rows;
  },

  createVault(): Promise<VaultSummary> {
    return request("POST", "/vaults");
  },

  getVault(vaultId: string): Promise<VaultSummary> {
    return request("GET", `/vaults/${vaultId}`);
  },

  getSnapshot(vaultId: string): Promise<WireVaultSnapshot> {
    return request("GET", `/vaults/${vaultId}/snapshot`);
  },

  bindTrashSession(): () => void {
    return trashContext().checkSession;
  },

  trashDeadlines(vaultId: string): Promise<{vaultId:string; revision:number|null; batches:string[][];
    pending:{id:string; expiresAt:number}[]}> {
    return request("GET", "/vault-trash/" + encodeURIComponent(vaultId) + "/deadlines");
  },

  commitSnapshot(vaultId: string, payload: SnapshotCommit, removal?: HistoryRemoval,
    accountPassword?: string): Promise<WireVaultSnapshot> {
    if (accountPassword !== undefined && !removal) {
      return request("POST", "/vault-trash/" + encodeURIComponent(vaultId) + "/arm", {head:payload, accountPassword});
    }
    if (removal) return request("POST", `/vault-trash/${encodeURIComponent(vaultId)}/entries`, { ...removal, head: payload });
    return request("POST", `/vaults/${vaultId}/snapshots`, payload);
  },

  listRevisions(vaultId: string): Promise<VaultRevisionSummary[]> {
    return request("GET", `/vaults/${vaultId}/revisions`);
  },

  /** A superseded revision. Reading one is not an advance — see openHistoricEntries. */
  getRevision(vaultId: string, revision: number): Promise<WireVaultSnapshot> {
    return request("GET", `/vaults/${vaultId}/revisions/${revision}`);
  },

  listDevices(vaultId: string): Promise<DeviceSummary[]> {
    return request("GET", `/vaults/${vaultId}/devices`);
  },

  registerDevice(
    vaultId: string,
    device: { deviceId: string; label: string; platform?: string; userAgentSummary?: string },
  ): Promise<DeviceSummary> {
    return request("POST", `/vaults/${vaultId}/devices`, device);
  },

  registerCredential(
    vaultId: string,
    deviceId: string,
    credential: {
      credentialId: string;
      rpId: string;
      mechanism: CredentialSummary["mechanism"];
      prfSupported: boolean;
      largeBlobSupported: boolean;
      challengeId?: string;
      challenge?: string;
      clientDataJSON?: string;
      attestationObject?: string;
    },
  ): Promise<CredentialSummary> {
    return request("POST", `/vaults/${vaultId}/devices/${deviceId}/credentials`, credential);
  },

  putDeviceKeyEnvelope(
    vaultId: string,
    deviceId: string,
    credentialIdBase64: string,
    envelope: WireDeviceKeyEnvelope,
    expectedRevision: number,
  ): Promise<WireDeviceKeyEnvelope> {
    const path = `/vaults/${vaultId}/devices/${deviceId}/credentials/${toPathId(credentialIdBase64)}/device-key-envelope?expectedRevision=${expectedRevision}`;
    return request("PUT", path, envelope);
  },

  getDeviceKeyEnvelope(
    vaultId: string,
    deviceId: string,
    credentialIdBase64: string,
  ): Promise<WireDeviceKeyEnvelope> {
    const path = `/vaults/${vaultId}/devices/${deviceId}/credentials/${toPathId(credentialIdBase64)}/device-key-envelope`;
    return request("GET", path);
  },

  revokeDevice(vaultId: string, deviceId: string): Promise<DeviceSummary> {
    return request("DELETE", `/vaults/${vaultId}/devices/${deviceId}`);
  },

  issueWebAuthnChallenge(
    vaultId: string,
    body: { purpose: "create" | "assert"; deviceId?: string },
  ): Promise<WebAuthnChallenge> {
    return request("POST", `/vaults/${vaultId}/webauthn/challenges`, body);
  },

  consumeWebAuthnChallenge(
    vaultId: string,
    challengeId: string,
    body: {
      purpose: "create" | "assert";
      challenge: string;
      deviceId?: string;
      credentialId?: string;
      clientDataJSON?: string;
      authenticatorData?: string;
      signature?: string;
    },
  ): Promise<void> {
    return request("POST", `/vaults/${vaultId}/webauthn/challenges/${challengeId}/consume`, body);
  },

  health(): Promise<{
    status: string;
    database: boolean;
    redis: boolean;
    webauthn_rp_id: string;
    profile: string;
  }> {
    return request("GET", "/health");
  },

  /**
   * Sidecar binds after the window paints. One failed fetch is not a hung
   * server — retry until 8788 answers or the deadline.
   */
  async waitForHealth(timeoutMs = 20_000): Promise<{
    status: string;
    database: boolean;
    redis: boolean;
    webauthn_rp_id: string;
    profile: string;
  }> {
    const started = Date.now();
    let last: unknown;
    while (Date.now() - started < timeoutMs) {
      try {
        return await api.health();
      } catch (error) {
        last = error;
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
    }
    throw last instanceof Error ? last : new Error("Load failed");
  },

  async localSession(): Promise<AccountSession> {
    return authenticate("/auth/local");
  },

  localStatus(): Promise<{
    hasLocalVault: boolean;
    localEntries: number;
    hasOtherAccounts: boolean;
    localVaultId: string | null;
  }> {
    return request("GET", "/local/status");
  },

  adoptLocalVault(): Promise<{ vaultId: string | null; entries: number }> {
    return request("POST", "/local/adopt-local-vault");
  },

  localBroker(): Promise<{ url: string; token: string }> {
    return request("GET", "/local/broker");
  },

  reportWebviewCaps(caps: {
    publicKeyCredential: boolean;
    credentialsCreate: boolean;
    platformAuthenticator: boolean | null;
    prf: boolean | null;
  }): Promise<typeof caps> {
    return request("POST", "/local/webview-caps", caps);
  },
};
