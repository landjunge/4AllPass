/**
 * Last verified wire snapshot for a vault. Ciphertext only — never VK or
 * plaintext. The revision pin still gates what may be unlocked
 * (vault-revision.md §3). IndexedDB so a full snapshot fits; XSS on this
 * origin can read it the same way it can read a live GET.
 */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@4allpass/crypto";
import type { WireVaultSnapshot } from "@4allpass/crypto";

export interface SnapshotCache {
  load(vaultId: string): Promise<WireVaultSnapshot | null>;
  save(vaultId: string, snapshot: WireVaultSnapshot): Promise<void>;
  remove(vaultId: string, keepLegacy?: boolean): Promise<void>;
  /** Durable pre-migration legacy wire backup; separate from the live head slot. */
  loadLegacyBackup(vaultId: string): Promise<WireVaultSnapshot | null>;
  saveLegacyBackup(vaultId: string, snapshot: WireVaultSnapshot): Promise<void>;
  removeLegacyBackup(vaultId: string): Promise<void>;
}

const LEGACY_PREFIX = "legacy:";

function legacyKey(vaultId: string): string {
  return LEGACY_PREFIX + vaultId;
}

export function memorySnapshotCache(
  initial: ReadonlyArray<readonly [string, WireVaultSnapshot]> = [],
): SnapshotCache {
  const records = new Map<string, WireVaultSnapshot>(initial);
  return {
    async load(vaultId) {
      return records.get(vaultId) ?? null;
    },
    async save(vaultId, snapshot) {
      if (snapshot.vaultId !== vaultId) {
        throw new Error("cached snapshot vaultId does not match key");
      }
      records.set(vaultId, snapshot);
    },
    async remove(vaultId, keepLegacy = false) {
      records.delete(vaultId);
      if (!keepLegacy) records.delete(legacyKey(vaultId));
    },
    async loadLegacyBackup(vaultId) {
      const value = records.get(legacyKey(vaultId));
      return value && value.vaultId === vaultId ? value : null;
    },
    async saveLegacyBackup(vaultId, snapshot) {
      if (snapshot.vaultId !== vaultId) {
        throw new Error("cached legacy snapshot vaultId does not match key");
      }
      records.set(legacyKey(vaultId), snapshot);
    },
    async removeLegacyBackup(vaultId) {
      records.delete(legacyKey(vaultId));
    },
  };
}

const DB_NAME = "4allpass-snapshot-cache";
const STORE_NAME = "wire";
const DB_VERSION = 1;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("indexedDB open failed"));
  });
}

function transact<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    let value: T;
    tx.oncomplete = () => resolve(value);
    tx.onabort = () => reject(tx.error ?? new Error("indexedDB transaction aborted"));
    tx.onerror = () => reject(tx.error ?? new Error("indexedDB transaction failed"));
    const request = action(tx.objectStore(STORE_NAME));
    request.onsuccess = () => { value = request.result; };
    request.onerror = () => reject(request.error ?? new Error("indexedDB request failed"));
  });
}

export function indexedDbSnapshotCache(): SnapshotCache {
  return {
    async load(vaultId) {
      const db = await openDatabase();
      try {
        const value = await transact<WireVaultSnapshot | undefined>(db, "readonly", (store) =>
          store.get(vaultId) as IDBRequest<WireVaultSnapshot | undefined>,
        );
        if (!value || value.vaultId !== vaultId) return null;
        return value;
      } finally {
        db.close();
      }
    },
    async save(vaultId, snapshot) {
      if (snapshot.vaultId !== vaultId) {
        throw new Error("cached snapshot vaultId does not match key");
      }
      const db = await openDatabase();
      try {
        await transact(db, "readwrite", (store) => store.put(snapshot, vaultId));
      } finally {
        db.close();
      }
    },
    async remove(vaultId, keepLegacy = false) {
      const db = await openDatabase();
      try {
        // Keep the migration backup while trash remains recoverable.
        await transact(db, "readwrite", (store) => {
          if (keepLegacy) return store.delete(vaultId);
          store.delete(vaultId);
          return store.delete(legacyKey(vaultId));
        });
      } finally {
        db.close();
      }
    },
    async loadLegacyBackup(vaultId) {
      const db = await openDatabase();
      try {
        const value = await transact<WireVaultSnapshot | undefined>(db, "readonly", (store) =>
          store.get(legacyKey(vaultId)) as IDBRequest<WireVaultSnapshot | undefined>,
        );
        if (!value || value.vaultId !== vaultId) return null;
        return value;
      } finally {
        db.close();
      }
    },
    async saveLegacyBackup(vaultId, snapshot) {
      if (snapshot.vaultId !== vaultId) {
        throw new Error("cached legacy snapshot vaultId does not match key");
      }
      const db = await openDatabase();
      try {
        await transact(db, "readwrite", (store) => store.put(snapshot, legacyKey(vaultId)));
      } finally {
        db.close();
      }
    },
    async removeLegacyBackup(vaultId) {
      const db = await openDatabase();
      try {
        await transact(db, "readwrite", (store) => store.delete(legacyKey(vaultId)));
      } finally {
        db.close();
      }
    },
  };
}

let override: SnapshotCache | null = null;
let memoryFallback = memorySnapshotCache();

export function setSnapshotCacheForTests(next: SnapshotCache | null): void {
  override = next;
  if (next === null) memoryFallback = memorySnapshotCache();
}

let desktopCache: SnapshotCache | undefined;

// Installed once by the native desktop engine. Regular browser storage stays unchanged.
export function installDesktopCache(cache: SnapshotCache): void {
  if (desktopCache || typeof indexedDB !== "undefined") throw new Error("storage already selected");
  desktopCache = cache;
}

export function snapshotCache(): SnapshotCache {
  if (desktopCache) return desktopCache;
  if (override) return override;
  if (typeof indexedDB === "undefined") return memoryFallback;
  return indexedDbSnapshotCache();
}

/** Typed desktop transport failure. Only the three actual local transport codes. */
export type SidecarOfflineCode = "offline_network" | "offline_timeout" | "offline_io";

export class OfflineTransportError extends Error {
  readonly code: SidecarOfflineCode;

  constructor(code: SidecarOfflineCode) {
    super("desktop sidecar transport unavailable");
    this.name = "OfflineTransportError";
    this.code = code;
  }
}

/** Network failed before an HTTP status existed. 4xx/5xx are not offline. */
export function isOfflineError(error: unknown): boolean {
  return error instanceof OfflineTransportError || error instanceof TypeError;
}


type TrashReceipt = { vaultId: string; ticket: string; expiresAt: number };

// Store a local time under a one-way lookup key. No vault ID, ticket, URL or
// content is persisted here. The server must supply the original ticket.
function digest(value: string): string {
  return bytesToHex(sha256(new TextEncoder().encode(value)));
}

function receiptPrefix(scope: string): string {
  return "4allpass.cache.trash." + digest(scope) + ".";
}

function receiptKey(scope: string, vaultId: string, ticket: string): string {
  return receiptPrefix(scope) + digest(JSON.stringify([scope, vaultId, ticket]));
}

function dueKeys(scope: string, now: number): Set<string> {
  const prefix = receiptPrefix(scope);
  const storage = localStorage as Storage & { trashKeys?: () => string[] };
  const keys = storage.trashKeys?.() ?? Array.from({length: storage.length}, (_, i) => storage.key(i));
  const result = new Set<string>();
  for (const key of keys) {
    if (!key?.startsWith(prefix)) continue;
    const due = Number(storage.getItem(key));
    if (Number.isSafeInteger(due) && due > 0 && due <= now) result.add(key);
  }
  return result;
}

export function forgetTrashReceipt(scope: string, vaultId: string, ticket: string): void {
  localStorage.removeItem(receiptKey(scope, vaultId, ticket));
}

export function rememberTrashReceipt(scope: string, row: TrashReceipt, now = Date.now()): void {
  const due = Math.max(row.expiresAt, now + 14 * 86400000);
  if (!Number.isSafeInteger(due)) throw new Error("Unconfirmed deadline");
  localStorage.setItem(receiptKey(scope, row.vaultId, row.ticket), String(due));
}

export async function finishVaultRemoval(
  scope: string, row: Pick<TrashReceipt, "vaultId" | "ticket">, cache: SnapshotCache,
): Promise<void> {
  await cache.remove(row.vaultId);
  if (await cache.load(row.vaultId) || await cache.loadLegacyBackup(row.vaultId)) {
    throw new Error("local cleanup unconfirmed");
  }
  forgetTrashReceipt(scope, row.vaultId, row.ticket);
}

/** A remote list alone must never authorize local eviction. Match the user's
 * earlier move in this account and origin, the deadline and the server ticket. */
export async function reconcileTrash(
  scope: string, active: string[], load: () => Promise<{vaultId:string; ticket:string}[]>,
  cache: SnapshotCache, now = Date.now(), checkSession = () => {},
): Promise<boolean> {
  const due = dueKeys(scope, now);
  if (!due.size) return true;
  const removed = await load();
  const live = new Set(active);
  for (const row of removed) {
    checkSession();
    const key = receiptKey(scope, row.vaultId, row.ticket);
    if (!due.has(key) || live.has(row.vaultId)) continue;
    const current = Number(localStorage.getItem(key));
    if (!Number.isSafeInteger(current) || current <= 0 || current > now) continue;
    await finishVaultRemoval(scope, row, cache);
    due.delete(key);
  }
  return due.size === 0;
}
