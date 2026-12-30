import "./test-storage-shim.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { VaultImportReview } from "../components/vault/VaultImportReview.tsx";
import { CopyModeProvider } from "../state/copy-mode.tsx";
import { saveLang } from "./copy-mode.ts";
import { browserLoginsToPending } from "../services/vault/importFile.ts";

test("browser review distinguishes exact, unknown and partial counts without showing credentials", () => {
  // The standalone Node runner uses the classic JSX runtime in this test process.
  Object.assign(globalThis, {React});
  const marker = "fixture-hidden-value";
  const pending = browserLoginsToPending([{url:"https://example.invalid", title:"Test",
    username:"fixture", password:marker, source:"fixture"}]);
  assert.ok(pending);
  const noop = () => {};
  function render(skipped: number, incomplete: boolean) {
    const children = createElement(VaultImportReview, {pending:{...pending!,skipped,incomplete},
      busy:false,onToggle:noop,onPickAll:noop,onPickNone:noop,onConfirm:noop,onCancel:noop});
    const html = renderToStaticMarkup(createElement(CopyModeProvider, {children}));
    assert.ok(!html.includes(marker));
    return html;
  }
  saveLang("de");
  assert.match(render(4,false), /Übersprungene Zeilen · 4/);
  assert.match(render(4,true), /mindestens · 4/);
  assert.doesNotMatch(render(0,true), /· 0/);
  saveLang("en");
  assert.match(render(0,true), /Firefox does not report/);
  assert.match(render(1,true), /Minimum skipped rows · 1/);
  assert.doesNotMatch(render(0,false), /Skipped rows/);
});
