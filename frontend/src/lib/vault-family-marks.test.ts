import assert from "node:assert/strict";
import { test } from "node:test";
import {
  familyVaultPreferenceKey,
  readFamilyVaultMarks,
  toggleFamilyVaultMark,
} from "./vault-family-marks.ts";
import { clearTestStorage } from "./test-storage-shim.ts";

const authority = "https://vault.example.test";
const account = "synthetic@example.test";
const vault = "48c17e69-4054-4c3b-801a-bc3972f8613a";
const secondVault = "03ecaecf-858e-46f8-bb6d-234379c0c660";

test("legacy profiles start empty and removing the last slot leaves no preference", async () => {
  clearTestStorage();
  const key = await familyVaultPreferenceKey(authority, account, vault);
  assert.ok(key);
  assert.deepEqual(readFamilyVaultMarks(key), []);
  assert.deepEqual(toggleFamilyVaultMark(key, "K3"), ["K3"]);
  assert.deepEqual(toggleFamilyVaultMark(key, "K1"), ["K1", "K3"]);
  assert.deepEqual(readFamilyVaultMarks(key), ["K1", "K3"]);
  assert.equal(localStorage.getItem(`${key}.K1`), "1");
  assert.equal(localStorage.getItem(`${key}.K3`), "1");
  assert.ok(!key.includes(account) && !key.includes(vault));
  assert.deepEqual(toggleFamilyVaultMark(key, "K3"), ["K1"]);
  assert.deepEqual(toggleFamilyVaultMark(key, "K1"), []);
  assert.equal(localStorage.length, 0);
});

test("a vault preference stays scoped to storage authority, account and vault ID", async () => {
  clearTestStorage();
  const first = await familyVaultPreferenceKey(authority, account, vault);
  assert.ok(first);
  assert.deepEqual(toggleFamilyVaultMark(first, "K2"), ["K2"]);
  for (const other of [
    await familyVaultPreferenceKey("https://other.example.test", account, vault),
    await familyVaultPreferenceKey(authority, "another@example.test", vault),
    await familyVaultPreferenceKey(authority, account, secondVault),
  ]) {
    assert.ok(other);
    assert.notEqual(other, first);
    assert.deepEqual(readFamilyVaultMarks(other), []);
  }
  assert.equal(await familyVaultPreferenceKey(authority + "/", account, vault.toUpperCase()), first);
  assert.deepEqual(readFamilyVaultMarks(first), ["K2"]);
});

test("invalid identity inputs and malformed stored values give no selection", async () => {
  clearTestStorage();
  assert.equal(await familyVaultPreferenceKey(authority, account, "forged"), null);
  assert.equal(await familyVaultPreferenceKey(authority, " ", vault), null);
  assert.equal(await familyVaultPreferenceKey("not an origin", account, vault), null);
  const key = await familyVaultPreferenceKey(authority, account, vault);
  assert.ok(key);
  localStorage.setItem(`${key}.K2`, "invalid value");
  localStorage.setItem(`${key}.K4`, "1");
  assert.deepEqual(readFamilyVaultMarks(key), []);
  localStorage.setItem(`${key}.K3`, "1");
  localStorage.setItem(`${key}.K1`, "1");
  assert.deepEqual(readFamilyVaultMarks(key), ["K1", "K3"]);
});
