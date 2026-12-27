import { test } from "node:test";
import assert from "node:assert/strict";
import { appendOpenCodeRouter as add } from "./opencode-router.ts";
test("preserves distinct entries, suppresses exact repeats and never resurrects trash", () => {
  const first = add([], "sk-or-synthetic-fixture-first")!;
  assert.equal(first[0]?.provider, "OpenRouter");
  assert.equal(add(first, "sk-or-synthetic-fixture-first"), null);
  const second = add(first,"sk-or-synthetic-fixture-second")!;
  assert.equal(second.length, 2);
  assert.notEqual(second[0]?.title,second[1]?.title);
  assert.equal(second[0],first[0]);
  assert.equal(add([{...first[0]!, deletedAt:new Date().toISOString()}],"sk-or-synthetic-fixture-first"), null);
  assert.throws(() => add(first,"wrong-provider"));
});
