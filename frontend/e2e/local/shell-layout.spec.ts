import { expect, test } from "@playwright/test";
import { reachUnlockedLocalApp } from "../live/actions.ts";

/** Disposable local runtime only (existing local Playwright configuration). */
test("shell: two collapsible sides, center keeps priority, search stays reachable", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await reachUnlockedLocalApp(page);
  const cols = async () =>
    (await page.locator(".vault-shell").evaluate(el => getComputedStyle(el).gridTemplateColumns)).split(" ").map(parseFloat);
  const [left, center, right] = await cols();
  expect(left).toBeGreaterThanOrEqual(176);
  expect(left).toBeLessThanOrEqual(220);
  expect(right).toBeGreaterThanOrEqual(292);
  expect(right).toBeLessThanOrEqual(370);
  expect(center).toBeGreaterThanOrEqual(670);
  await expect(page.getByRole("searchbox")).toBeVisible();

  await page.getByTestId("toggle-left").click();
  await expect(page.getByTestId("tab-entries")).toBeHidden();
  await expect(page.getByTestId("toggle-left")).toHaveAttribute("aria-expanded", "false");
  expect((await cols()).length).toBe(2);
  await page.getByTestId("toggle-right").click();
  expect((await cols()).length).toBe(1);
  await expect(page.getByRole("searchbox")).toBeVisible();
  await page.getByTestId("toggle-left").click();
  await page.getByTestId("toggle-right").click();
  await expect(page.getByTestId("tab-entries")).toBeVisible();
  expect((await cols()).length).toBe(3);

  await page.getByTestId("tab-settings").click();
  await expect(page.getByTestId("toggle-right")).toHaveCount(0);
});
