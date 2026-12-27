import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";

test("macOS shell offers two independent public players before sign-in", async ({ page }) => {
  await page.setViewportSize({ width: 1256, height: 780 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "platform", { value: "MacIntel" });
    Object.defineProperty(window, "__TAURI_INTERNALS__", { value: {
      transformCallback: () => 1,
      invoke: async (name: string) => {
        if (name === "magnet_state") return true;
        if (name === "magnet_toggle") return false;
        if (name === "plugin:app|version") return "test";
        if (name === "sidecar_http") return { status: 200, body: JSON.stringify({ profile: "test" }) };
        return 1;
      },
    } });
  });
  const credentials: Array<string | null> = [];
  await page.route("**/api/showbox/v1/4allpass/**", async route => {
    credentials.push(await route.request().headerValue("authorization"));
    const side = route.request().url().includes("/links/") ? "links" : "rechts";
    const project = {
      app: "4allpass", seite: side, kampagne: `hilfe-${side}`, version: "1", format: 1,
      dauer_ms: 6000, medien: {}, ebenen: [{ typ: "text", text: `Hilfe ${side}` }, null, null],
    };
    const manifest = JSON.stringify(project);
    const pointer = {
      app: project.app, seite: side, kampagne: project.kampagne, version: "1", veroeffentlichung: 1,
      paket: `pakete/${project.kampagne}/1/`, sha256: createHash("sha256").update(manifest).digest("hex"),
    };
    const headers = { "access-control-allow-origin": "*" };
    if (route.request().url().endsWith("current.json")) await route.fulfill({ json: pointer, headers });
    else await route.fulfill({ headers, body: manifest, contentType: "application/json" });
  });
  // The packaged shell loads bundled HTML with the Tauri CSP, whereas the
  // disposable Python server limits browser builds to its own random port.
  const bundle = readFileSync(new URL("../../dist/index.html", import.meta.url), "utf8");
  const config = JSON.parse(readFileSync(new URL("../../../src-tauri/tauri.conf.json", import.meta.url), "utf8"));
  await page.route("/", route => route.fulfill({
    body: bundle, contentType: "text/html",
    headers: { "content-security-policy": config.app.security.csp },
  }));
  await page.goto("/");
  const root = page.locator(".family-mac");
  await expect(root.locator(".family-name-row button")).toHaveCount(6);
  await expect(root.locator(".family-topbar")).toHaveCSS("height", "100px");
  await expect(root.locator(".family-center")).toHaveCSS("width", "670px");
  const controls = root.locator(".family-window-bar .family-panel-buttons button");
  await expect(controls).toHaveCount(2);
  await expect(root.locator(".family-center .family-panel-buttons")).toHaveCount(0);
  const left = await controls.first().boundingBox();
  const right = await controls.last().boundingBox();
  const magnet = await root.locator(".family-magnet-toggle").boundingBox();
  expect(magnet!.x + magnet!.width / 2).toEqual(628);
  expect(left!.x).toBeGreaterThan(magnet!.x + magnet!.width);
  expect(left!.x + left!.width).toBeLessThan(right!.x);
  await expect(root.locator(".brand .family-product-version")).toHaveText("vtest");
  await expect(root.locator(".family-window-bar .family-product-version")).toHaveCount(0);
  expect(right!.x).toBeGreaterThan(magnet!.x + magnet!.width);
  expect(left!.y + left!.height).toBeLessThanOrEqual(36);
  expect(right!.y).toEqual(left!.y);
  if (process.env.FAMILY_HEADER_PREVIEW) await root.locator(".family-window-bar").screenshot({path:process.env.FAMILY_HEADER_PREVIEW});
  for (const selector of [
    '.family-name-row button[aria-current="page"]',
    '.family-panel-buttons button[aria-expanded="true"]',
    '.vault-showbox-tabs button[aria-pressed="true"]',
  ]) {
    const active = root.locator(selector).first();
    await expect(active).toHaveCSS("border-top-color", "rgb(98, 214, 211)");
    await expect(active).toHaveCSS("background-color", "rgb(24, 63, 65)");
    await expect(active).toHaveCSS("font-weight", "600");
  }
  for (const side of ["links", "rechts"]) {
    const player = root.locator(`[data-showbox-seite=${side}]`);
    await expect(player).toHaveAttribute("data-showbox-campaign", `hilfe-${side}`);
    await expect(player.getByRole("button")).toHaveCount(4);
  }
  await root.locator("#family-links .vault-showbox-tabs button").nth(1).click();
  await expect(root.locator("#family-links .vault-showbox-preferences")).toBeVisible();
  await expect(root.locator("[data-showbox-seite=rechts]")).toBeVisible();
  await page.setViewportSize({width: 1000, height: 780});
  await expect(root.locator("#family-rechts")).toBeHidden();
  await root.locator(".family-panel-buttons button").nth(1).click();
  await expect(root.locator("#family-rechts")).toBeVisible();
  await expect(root.locator("#family-links")).toBeHidden();
  await page.setViewportSize({width: 820, height: 640});
  await expect(root.locator("#family-rechts")).toBeHidden();
  await root.locator(".family-magnet-toggle").click();
  await expect(root.locator(".family-magnet-toggle")).toHaveAttribute("aria-pressed", "false");
  expect(credentials.length).toBeGreaterThanOrEqual(4);
  expect(credentials.every(token => token === null)).toBe(true);
});
