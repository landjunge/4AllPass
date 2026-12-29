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
    for (const section of ["program","films","help","news","extras","story"]) {
      const item = page.locator("#family-" + side + " [data-sf-tab=" + section + "]");
      await item.click();
      await expect(item).toHaveAttribute("aria-selected","true");
    }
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
  await expect(page.getByTestId("notice-banner")).toHaveCount(0);
  await page.getByTestId("language-de").click();
  await expect.poll(async () => (await state()).english).toBe(false);
  await action("tab-settings");
  for (const section of ["devices","security","trash"]) {
    const item = page.getByTestId("tab-" + section);
    await item.click();
    await expect(item).toHaveClass(/active/);
  }
  await action("tab-entries");
  await page.getByTestId("new-entry").click();
  const title = page.getByTestId("entry-title");
  await expect(title).toBeInViewport();
  for (const kind of ["api","sftp","web"]) {
    await page.getByTestId("kind-" + kind).click();
    await expect(title).toBeInViewport();
  }
  await title.fill("test.example");
  for (const width of [1550,820,1256]) {
    await page.setViewportSize({width,height:600});
    await expect(title).toHaveValue("test.example");
    await expect(title).toBeInViewport();
    await expect(page.getByTestId("save-entry")).toBeInViewport();
    expect(await page.locator("main").evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
  await page.locator(".desk-cancel").click();
  await expect(page.getByTestId("new-entry")).toBeVisible();
  await page.getByTestId("new-entry").click();
  await title.fill("Mouse fixture");
  await page.getByPlaceholder("https://", {exact:true}).fill("https://fixture.example");
  await page.getByTestId("entry-username").fill("demo");
  const password = page.getByTestId("entry-password");
  await expect(password).toHaveAttribute("type", "password");
  await page.getByTestId("reveal-password").click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByTestId("reveal-password").click();
  await page.getByTestId("save-entry").click();
  await expect(page.getByTestId("share-entry")).toBeVisible();
  await page.locator(".desk-cancel").click();
  const row = page.locator(".row-main").filter({hasText:"Mouse fixture"});
  await expect(row).toBeVisible();
  const query = page.locator(".search-field input");
  await query.fill("not a match");
  await expect(row).toHaveCount(0);
  await query.fill("Mouse");
  await page.locator(".fav-star").first().click();
  await expect(page.locator(".fav-star").first()).toHaveAttribute("aria-pressed","true");
  await row.click();
  await page.locator(".detail button.danger").click();
  await expect(row).toHaveCount(0);
  await action("tab-settings");
  await page.getByTestId("tab-trash").click();
  await page.locator('[data-testid^="trash-restore-"]').click();
  await expect(page.getByTestId("trash-empty")).toBeVisible();
  await action("tab-entries");
  await expect(row).toBeVisible();
  expect(Object.keys(await state()).sort()).toEqual(
    ["busy","english","failed","left","local","magnet","modal","right","tab"]);
  await action("lock");
  await expect(page.getByTestId("lock-state")).toHaveText("LOCKED");
  await expect.poll(async () => (await state()).tab).toBeNull();
});
