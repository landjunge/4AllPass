/** Plaintext entry schema. Only ever exists on the client after unlock. */
import { bytesToHex, randomBytes } from "@4allpass/crypto";

export const ENTRY_SCHEMA_VERSION = 1;

/** MVP provider classes (8-week plan). More kinds stay in provider-service-vision.md. */
export type EntryKind = "web" | "api" | "sftp";

export interface VaultEntry {
  id: string;
  kind: EntryKind;
  title: string;
  provider: string;
  account: string;
  username: string;
  password: string;
  url: string;
  host: string;
  port: string;
  protocol: string;
  capabilities: string;
  credentialType: string;
  notes: string;
  totpSecret: string;
  updatedAt: string;
  domain: string;
  providerId: string;
  providerConfidence: number;
  providerMatchType: string;
  favorite: boolean;
  /**
   * Soft-delete marker (P0 #279 "Papierkorb"). `null`/absent means the entry
   * is live. A set ISO timestamp moves it to the trash view; the entry stays
   * in the committed snapshot (sealed like every other entry) so sync and
   * version history keep seeing exactly this array — only `lib/trash.ts`
   * decides what counts as "active" vs. "trashed". Never set directly;
   * go through `softDeleteEntry` / `restoreFromTrash`.
   */
  deletedAt: string | null;
  purgeAfter?: string | undefined;
  /**
   * Verwendungsübersicht (#279 Punkt 6): manual, user-entered names of local
   * tools/projects that use this key — 4AllPass has no way to detect this
   * automatically, so it never pretends to. Encrypted with the rest of the
   * entry like `notes`. Used only to warn before revoke/rotate/delete; never
   * a secret itself.
   */
  usedBy: string[];
}

export type EntryDraft = Omit<VaultEntry, "id" | "updatedAt" | "deletedAt">;

export function newEntryId(): string {
  return `entry_${bytesToHex(randomBytes(12))}`;
}

export function emptyDraft(kind: EntryKind = "web"): EntryDraft {
  return {
    kind,
    title: "",
    provider: "",
    account: "",
    username: "",
    password: "",
    url: "",
    host: "",
    port: kind === "sftp" ? "22" : "",
    protocol: kind === "sftp" ? "sftp" : "",
    capabilities: "",
    credentialType: kind === "api" ? "api_key" : "password",
    notes: "",
    totpSecret: "",
    domain: "",
    providerId: "",
    providerConfidence: 0,
    providerMatchType: "",
    favorite: false,
    usedBy: [],
  };
}

function asKind(value: unknown): EntryKind {
  return value === "api" || value === "sftp" || value === "web" ? value : "web";
}

export function encodeEntryPlaintext(entry: VaultEntry): Uint8Array {
  const payload = {
    kind: entry.kind,
    title: entry.title,
    provider: entry.provider,
    account: entry.account,
    username: entry.username,
    password: entry.password,
    url: entry.url,
    host: entry.host,
    port: entry.port,
    protocol: entry.protocol,
    capabilities: entry.capabilities,
    credentialType: entry.credentialType,
    notes: entry.notes,
    totpSecret: entry.totpSecret,
    updatedAt: entry.updatedAt,
    domain: entry.domain,
    providerId: entry.providerId,
    providerConfidence: entry.providerConfidence,
    providerMatchType: entry.providerMatchType,
    favorite: entry.favorite,
    deletedAt: entry.deletedAt,
    purgeAfter: entry.purgeAfter,
    usedBy: entry.usedBy,
  };
  return new TextEncoder().encode(JSON.stringify(payload));
}

export function wipeVaultEntry(entry: VaultEntry): void {
  entry.password = "";
  entry.notes = "";
  entry.totpSecret = "";
}

/** True when an entry with this id is already present — single restore must reject it. */
export function entryIdExists(entries: readonly VaultEntry[], id: string): boolean {
  return entries.some((entry) => entry.id === id);
}

export function decodeEntryPlaintext(id: string, plaintext: Uint8Array): VaultEntry {
  const parsed = JSON.parse(new TextDecoder().decode(plaintext)) as Partial<VaultEntry> & { kind?: unknown };
  return {
    id,
    kind: asKind(parsed.kind),
    title: parsed.title ?? "",
    provider: parsed.provider ?? "",
    account: parsed.account ?? "",
    username: parsed.username ?? "",
    password: parsed.password ?? "",
    url: parsed.url ?? "",
    host: parsed.host ?? "",
    port: parsed.port ?? "",
    protocol: parsed.protocol ?? "",
    capabilities: parsed.capabilities ?? "",
    credentialType: parsed.credentialType ?? "",
    notes: parsed.notes ?? "",
    totpSecret: typeof parsed.totpSecret === "string" ? parsed.totpSecret : "",
    updatedAt: parsed.updatedAt ?? new Date().toISOString(),
    domain: parsed.domain ?? "",
    providerId: parsed.providerId ?? "",
    providerConfidence: parsed.providerConfidence ?? 0,
    providerMatchType: parsed.providerMatchType ?? "",
    favorite: parsed.favorite === true,
    purgeAfter: typeof parsed.purgeAfter === "string" ? parsed.purgeAfter : undefined,
    deletedAt: typeof parsed.deletedAt === "string" ? parsed.deletedAt : null,
    usedBy: Array.isArray(parsed.usedBy) ? parsed.usedBy.filter((value): value is string => typeof value === "string") : [],
  };
}

export function generatePassword(length = 24): string {
  const alphabet = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%^&*-_=+";
  const bytes = randomBytes(length * 2);
  let out = "";
  for (const byte of bytes) {
    if (out.length === length) break;
    if (byte < Math.floor(256 / alphabet.length) * alphabet.length) {
      out += alphabet[byte % alphabet.length];
    }
  }
  return out.length === length ? out : generatePassword(length);
}
