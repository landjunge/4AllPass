import assert from "node:assert/strict";
import { test } from "node:test";

import { FAMILY_NAMES } from "./family-names.ts";

test("six products in the fixed family order with unique catalog ids", () => {
  assert.deepEqual(FAMILY_NAMES.map((p) => p.name), ["KiraBridge", "ThreadDesk", "4AllPass", "TollGate", "Agent Authority", "KirOS"]);
  assert.equal(new Set(FAMILY_NAMES.map((p) => p.id)).size, 6);
  assert.ok(FAMILY_NAMES.every((p) => /^#[0-9a-f]{6}$/i.test(p.color)));
});
