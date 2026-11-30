import { expect, test } from "@playwright/test";
import { reachUnlockedLocalApp } from "../live/actions.ts";

/** Disposable local runtime only (existing local Playwright configuration). */
test("shared roles preserve AP4, narrow human vault and blocked machine access", async ({ page, browserName }) => {
  await page.goto("/");
  await reachUnlockedLocalApp(page);
  await expect(page.locator(".brand img")).toHaveAttribute("src", "/wordmark-dark.svg");
  await expect(page.locator(".app")).toHaveClass(/np-ui/);
  expect(await page.locator(".app").evaluate(el => getComputedStyle(el).fontSize)).toBe("14px");
  await page.getByTestId("language-en").click();
  const access = page.getByTestId("tab-access");
  await access.click();
  await expect(access).toHaveAttribute("aria-current", "page");
  const accessStatus = page.getByTestId("access-security-status").getByRole("status");
  await expect(accessStatus).toContainText("Machine access is blocked");
  await expect(page.getByTestId("access-allow")).toHaveCount(0);
  await page.getByTestId("language-de").click();
  await expect(accessStatus).toContainText("Maschinenzugriff ist gesperrt");
  await page.setViewportSize({ width: 640, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(644);
  await page.getByTestId("tab-entries").click();
  expect((await page.locator(".vault-desk").evaluate(el => getComputedStyle(el).gridTemplateColumns)).split(" ")).toHaveLength(1);
  await page.setViewportSize({ width: 1440, height: 900 });
  const nav = page.getByRole("navigation", { name: "Hauptbereiche" });
  await expect(nav).toHaveCSS("flex-direction", "column");
  await expect(page.getByTestId("tab-entries")).toHaveAttribute("aria-current", "page");
  const create = page.getByTestId("new-entry");
  const tabKey = browserName === "webkit" ? "Alt+Tab" : "Tab";
  await create.focus();
  await page.keyboard.press(tabKey);
  await page.keyboard.press(`Shift+${tabKey}`);
  await expect(create).toBeFocused();
  expect(await create.evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe("none");
  expect(await create.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(40);
});
