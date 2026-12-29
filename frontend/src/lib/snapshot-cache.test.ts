import assert from "node:assert/strict";
import { test } from "node:test";

import "./test-storage-shim.ts";
import { isOfflineError, memorySnapshotCache, forgetTrashReceipt, reconcileTrash, rememberTrashReceipt } from "./snapshot-cache.ts";

test("memory cache round-trips a wire snapshot", async () => {
  const cache = memorySnapshotCache();
  const snapshot = {
    vaultId: "vault-offline-1",
    revision: 3,
    vaultKeyVersion: 1,
    cryptoProtocolVersion: 1,
    envelopes: [],
    entries: [],
  };
  await cache.save("vault-offline-1", snapshot);
  const loaded = await cache.load("vault-offline-1");
  assert.deepEqual(loaded, snapshot);
  await cache.remove("vault-offline-1");
  assert.equal(await cache.load("vault-offline-1"), null);
});

test("refuses to store a snapshot under a different vault id", async () => {
  const cache = memorySnapshotCache();
  await assert.rejects(
    () =>
      cache.save("vault-a", {
        vaultId: "vault-b",
        revision: 1,
        vaultKeyVersion: 1,
        cryptoProtocolVersion: 1,
        envelopes: [],
        entries: [],
      }),
    /vaultId does not match/,
  );
});

test("TypeError is offline; ApiError-shaped HTTP failures are not", () => {
  assert.equal(isOfflineError(new TypeError("Failed to fetch")), true);
  assert.equal(isOfflineError(new Error("Failed to fetch")), false);
});

test("moving a vault clears the live head but retains its independent migration backup until removal", async () => {
  const cache = memorySnapshotCache();
  const wire = {vaultId:"fixture", revision:1, vaultKeyVersion:1, cryptoProtocolVersion:1 as const,
    entries:[], envelopes:[]};
  await cache.save("fixture",wire);
  await cache.saveLegacyBackup("fixture",wire);
  await cache.remove("fixture",true);
  assert.equal(await cache.load("fixture"),null);
  assert.deepEqual(await cache.loadLegacyBackup("fixture"),wire);
  await cache.remove("fixture");
  assert.equal(await cache.loadLegacyBackup("fixture"),null);
});

test("scheduled eviction needs a local move, matching authority, confirmed ticket and elapsed deadline", async () => {
  const cache = memorySnapshotCache();
  const wire = {vaultId:"fixture", revision:1, vaultKeyVersion:1, cryptoProtocolVersion:1 as const,
    entries:[], envelopes:[]};
  const item = {vaultId:"fixture",ticket:"original",expiresAt:1};
  const due = 14 * 86400000;
  await cache.saveLegacyBackup("fixture",wire);
  rememberTrashReceipt("sidecar", item, 0);
  for (let i=0; i<localStorage.length; i++) {
    const key = localStorage.key(i)!;
    assert.doesNotMatch(key + localStorage.getItem(key), /fixture|original|sidecar/);
  }
  await reconcileTrash("other", [], async () => [item], cache, due);
  await reconcileTrash("sidecar", [], async () => [item], cache, due-1);
  await reconcileTrash("sidecar", ["fixture"], async () => [item], cache, due);
  await reconcileTrash("sidecar", [], async () => [{...item,ticket:"different"}], cache, due);
  assert.deepEqual(await cache.loadLegacyBackup("fixture"),wire);
  await reconcileTrash("sidecar", [], async () => [item], cache, due);
  assert.equal(await cache.loadLegacyBackup("fixture"),null);
});

test("later server deadline wins, other scopes, successful cleanup and restore need no ledger call", async () => {
  const item = { vaultId: "late", ticket: "first", expiresAt: 16 * 86400000 };
  const later = { vaultId: "next", ticket: "second", expiresAt: 17 * 86400000 };
  const cache = memorySnapshotCache();
  let calls = 0;
  const load = async () => { calls++; return [item, later]; };
  rememberTrashReceipt("one", item, 0);
  rememberTrashReceipt("one", later, 0);
  await reconcileTrash("one", [], load, cache, item.expiresAt - 1);
  await reconcileTrash("two", [], load, cache, later.expiresAt);
  assert.equal(calls, 0);
  assert.equal(await reconcileTrash("one", [], load, cache, item.expiresAt), true);
  await reconcileTrash("one", [], load, cache, item.expiresAt);
  assert.equal(calls, 1);
  forgetTrashReceipt("one", later.vaultId, later.ticket);
  await reconcileTrash("one", [], load, cache, later.expiresAt);
  assert.equal(calls, 1);
});

test("incomplete cleanup or session change keeps the receipt until verified", async () => {
  const item = { vaultId: "pending", ticket: "only", expiresAt: 14 * 86400000 };
  const cache = memorySnapshotCache();
  rememberTrashReceipt("pending", item, 0);
  const load = async () => [item];
  await assert.rejects(reconcileTrash("pending", [], load, cache, item.expiresAt,
    () => { throw new Error("session changed"); }), /session changed/);
  const failed = { ...cache, remove: async () => { throw new Error("disk"); } };
  await assert.rejects(reconcileTrash("pending", [], load, failed, item.expiresAt), /disk/);
  assert.equal(await reconcileTrash("pending", [], async () => [], cache, item.expiresAt), false);
  assert.equal(await reconcileTrash("pending", [], load, cache, item.expiresAt), true);
  assert.equal(await reconcileTrash("pending", [], load, failed, item.expiresAt), true);
});
