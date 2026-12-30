import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";

// Two reproducible builds can both be missing the entire offline app shell.
// Read the emitted Workbox manifest without executing the service worker.
export async function checkPwaShell(dir) {
  const html = await readFile(join(dir, "index.html"), "utf8");
  const sw = await readFile(join(dir, "sw.js"), "utf8");
  const manifest = sw.match(/\.precacheAndRoute\(\[([^\]]*)\]/)?.[1];
  assert.ok(manifest, "Missing Workbox precache manifest");
  const urls = new Set(Array.from(manifest.matchAll(/\burl:"([^"]+)"/g), m => m[1]));
  const origin = "https://fixture.invalid";
  for (const url of urls) {
    const target = new URL(url, origin);
    assert.equal(target.origin, origin, "Non-local precache URL");
    assert.doesNotMatch(target.pathname, /^\/api(?:\/|$)/, "API in precache");
  }
  assert.ok(sw.includes(String.raw`denylist:[/^\/api\//]`), "Missing API navigation exclusion");

  const required = new Set(["index.html"]);
  for (const [, ref] of html.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)=["']([^"']+)["']/gi)) {
    const target = new URL(ref, origin);
    if (target.origin === origin && /\.(?:js|css)$/.test(target.pathname)) {
      required.add(target.pathname.slice(1));
    }
  }
  for (const ext of [".js", ".css"]) {
    assert.ok([...required].some(name => name.endsWith(ext)), "Missing startup reference " + ext);
  }
  for (const file of required) {
    assert.ok(urls.has(file), "Missing precache entry " + file);
    assert.ok((await stat(join(dir, file))).isFile(), "Missing file " + file);
  }
  console.log("Verified PWA startup files", [...required].join(", "));
}
