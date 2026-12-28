import { expect, test } from "@playwright/test";
import { reachUnlockedLocalApp } from "../live/actions.ts";
import { stubDesktopShell } from "../desktop/shell.ts";

test("SwiftUI presentation contract with a disposable vault", async ({page, baseURL}) => {
  if (!baseURL || !/^http:\/\/127\.0\.0\.1:\d+$/.test(baseURL) || baseURL.endsWith(":8788"))
    throw new Error("Isolated test application required");
  await stubDesktopShell(page, baseURL);
  await page.route("http://127.0.0.1:8788/**", route => route.abort());
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "platform", { value: "MacIntel" });
    Object.defineProperty(window, "webkit", { value: { messageHandlers: { ap4Presentation: {
      postMessage(raw: string) { document.documentElement.dataset.fixture = raw; },
    }}}});
  });
  const action = (detail: string) => page.evaluate(key =>
    window.dispatchEvent(new CustomEvent("ap4-action", { detail:key })), detail);
  const state = () => page.evaluate(() => JSON.parse(document.documentElement.dataset.fixture ?? "{}"));
  await page.setViewportSize({width:1256, height:600});
  await page.goto("/");
  await expect(page.locator(".swift-desktop")).toBeVisible();
  await expect(page.locator(".family-topbar")).toHaveCount(0);
  await expect.poll(async () => (await state()).local).toBe(true);
  for (const side of ["links","rechts"]) {
    await expect(page.locator("#family-" + side)).toHaveCSS("width", "293px");
    await action(side + "-settings");
    await expect(page.locator("#vault-showbox-" + side + "-settings")).toBeVisible();
    await action(side + "-media");
    await action(side);
    await expect(page.locator("#family-" + side)).toBeHidden();
    await action(side);
  }
  await reachUnlockedLocalApp(page);
  for (const tab of ["browser","access","settings","entries"]) {
    await action("tab-" + tab);
    await expect.poll(async () => (await state()).tab).toBe(tab);
  }
  expect(Object.keys(await state()).sort()).toEqual(
    ["busy","english","failed","left","local","magnet","modal","right","tab"]);
  await action("lock");
  await expect(page.getByTestId("lock-state")).toHaveText("LOCKED");
  await expect.poll(async () => (await state()).tab).toBeNull();
});
