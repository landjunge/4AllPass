import assert from "node:assert/strict";
import { test } from "node:test";

import { emptyDraft, newEntryId, type VaultEntry } from "../../lib/entries.ts";
import { duplicateEntryIds, sortVaultEntries } from "./list-order.ts";

function entry(partial: Partial<VaultEntry>): VaultEntry {
  return { id: newEntryId(), ...emptyDraft("web"), updatedAt: "2026-01-01T00:00:00.000Z", ...partial };
}

test("sort by name is case-insensitive and numeric-aware, empty last", () => {
  const b = entry({ title: "beta" });
  const a = entry({ title: "Alpha" });
  const n10 = entry({ title: "site 10" });
  const n2 = entry({ title: "site 2" });
  const empty = entry({ title: "" });
  assert.deepEqual(
    sortVaultEntries([empty, n10, b, n2, a], "name").map((e) => e.title),
    ["Alpha", "beta", "site 2", "site 10", ""],
  );
});

test("sort by username falls back to account, empty last, input untouched", () => {
  const ada = entry({ title: "x", username: "ada" });
  const acct = entry({ kind: "api", title: "y", account: "bob" });
  const none = entry({ title: "z" });
  const input = [none, acct, ada];
  assert.deepEqual(sortVaultEntries(input, "username"), [ada, acct, none]);
  assert.deepEqual(input, [none, acct, ada]);
  assert.deepEqual(sortVaultEntries(input, "recent"), input);
});

test("duplicates: same host and account only; passwords never decide", () => {
  const one = entry({ title: "GH", url: "https://github.com/login", username: "ada", password: "aaa" });
  const two = entry({ title: "GitHub", url: "https://github.com", username: "ada", password: "bbb" });
  const otherUser = entry({ title: "GH2", url: "https://github.com", username: "bob", password: "aaa" });
  const otherHost = entry({ title: "GL", url: "https://gitlab.com", username: "ada", password: "aaa" });
  const noHost = entry({ title: "no", username: "ada" });
  const dup = duplicateEntryIds([one, two, otherUser, otherHost, noHost]);
  assert.deepEqual([...dup].sort(), [one.id, two.id].sort());
});
