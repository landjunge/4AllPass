/** Run after a frontend build. No live vault, native IPC, or external network. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const dist = new URL("../frontend/dist/", import.meta.url);
const version = JSON.parse(readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url))).version;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  const page = await browser.newPage({ serviceWorkers: "block", deviceScaleFactor: Number(process.env.PIXEL_RATIO ?? 1) });
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    const asset = new URL(url.pathname === "/" ? "index.html" : "." + url.pathname, dist);
    if (url.origin !== "http://localhost" || !asset.href.startsWith(dist.href)) return route.abort();
    return route.fulfill({ path: fileURLToPath(asset) });
  });
  await page.addInitScript(version => {
    Object.defineProperty(navigator, "platform", { value: "MacIntel" });
    window.__TAURI_INTERNALS__ = {
      transformCallback: () => 1,
      invoke: async name => {
        if (name === "plugin:app|version") return version;
        if (name === "magnet_state") return true;
        if (name === "magnet_toggle") return false;
        if (name === "sidecar_http") return { status: 200, body: JSON.stringify({ profile: "test" }) };
        return 1;
      },
    };
  }, version);
  await page.goto("http://localhost/");
  const label = page.locator(".brand .family-product-version");
  await label.waitFor({ timeout: 10000 });
  assert.equal(await label.textContent(), "v" + version);
  assert(!await page.title().then(title => title.includes(version)));
  await page.locator(".np-appbar-button").first().waitFor();
  for (const width of [1440, 820, 1025]) {
    await page.setViewportSize({ width, height: 818 });
    const [brand, number, magnet, names] = await Promise.all([
      ".brand > :first-child", ".family-product-version", ".family-magnet-toggle svg", ".family-name-row",
    ].map(selector => page.locator(selector).boundingBox()));
    const center = magnet.x + magnet.width / 2;
    console.log({ width, center, brand, number, names });
    assert(center === width / 2);
    assert.equal(number.x, brand.x);
    assert(Math.abs(number.y - brand.y - brand.height - 1) < 0.1);
    assert(number.y + number.height <= names.y || number.x + number.width <= names.x);
    assert.equal(await label.evaluate(el => getComputedStyle(el).fontSize), "11px");
    if (process.env.FAMILY_HEADER_PREVIEW) {
      await page.screenshot({path: process.env.FAMILY_HEADER_PREVIEW + "-" + width + ".png",
        clip: {x: 0, y: 0, width, height: Math.ceil(names.y + names.height + 5)}});
    }
  }
  await page.locator(".family-magnet-toggle").click();
  await page.locator('.family-magnet-toggle[aria-pressed="false"]').waitFor();
} finally {
  await browser.close();
}
