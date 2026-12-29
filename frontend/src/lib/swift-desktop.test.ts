import assert from "node:assert/strict";
import test from "node:test";
import { supportsSwiftPresentation } from "./swift-desktop.ts";

test("development retains web navigation and lock", () => {
  assert.equal(supportsSwiftPresentation(new URL("http://127.0.0.1:8788")), false);
  assert.equal(supportsSwiftPresentation(new URL("tauri://other")), false);
  assert.equal(supportsSwiftPresentation(new URL("tauri://localhost")), true);
});
