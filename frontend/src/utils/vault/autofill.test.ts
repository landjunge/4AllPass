import assert from "node:assert/strict";
import { test } from "node:test";

import { autofillStatus } from "./autofill.ts";

const base = { kind: "web" as const, url: "", username: "ada", password: "x" };

test("autofill status per state", () => {
  assert.equal(autofillStatus({ ...base, kind: "api" }), null);
  assert.equal(autofillStatus(base)?.state, "missing-url");
  assert.equal(autofillStatus({ ...base, url: "not a url" })?.state, "invalid-url");
  assert.equal(autofillStatus({ ...base, url: "javascript:alert(1)" })?.state, "invalid-url");
  assert.equal(autofillStatus({ ...base, url: "ftp://x.example" })?.state, "invalid-url");
  assert.deepEqual(autofillStatus({ ...base, url: "https://github.com/login" }), {
    state: "ready",
    host: "github.com",
    openUrl: "https://github.com/login",
  });
  assert.equal(autofillStatus({ ...base, url: "http://127.0.0.1:8788/x" })?.state, "ready");
  assert.equal(autofillStatus({ ...base, url: "http://intranet.example" })?.state, "insecure");
  assert.equal(autofillStatus({ ...base, url: "https://a.example", username: "", password: "" })?.state, "no-credentials");
});

test("only http(s) addresses are openable", () => {
  assert.equal(autofillStatus({ ...base, url: "javascript:alert(1)" })?.openUrl, null);
  assert.equal(autofillStatus({ ...base, url: "https://a.example" })?.openUrl, "https://a.example/");
});
