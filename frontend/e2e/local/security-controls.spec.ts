import { expect, test } from "@playwright/test";
import { clickAndType, expectLocked, reachUnlockedLocalApp, unlockWithVaultPassword } from "../live/actions.ts";

const SECRET = "secure-secret-must-not-linger";

async function addEntry(page: import("@playwright/test").Page): Promise<void> {
  await page.getByTestId("new-entry").click();
  await clickAndType(page, page.getByTestId("entry-title"), "secure.example");
  await clickAndType(page, page.getByTestId("entry-username"), "ada");
  await clickAndType(page, page.getByTestId("entry-password"), SECRET);
  await page.getByTestId("save-entry").click();
  await expect(page.locator(".row.active")).toBeVisible();
}

/** Disposable local runtime only (existing local Playwright configuration). */
test("lock hides the vault, clears the copied secret and unlock shows secrets hidden again", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await reachUnlockedLocalApp(page);
  await addEntry(page);

  await page.getByTestId("reveal-password").click();
  await expect(page.getByTestId("entry-password")).toHaveAttribute("type", "text");
  await page.getByTestId("copy-password").click();
  await expect(page.getByTestId("copied-note")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(SECRET);

  await page.getByTestId("lock").click();
  await expectLocked(page);
  await expect(page.locator("body")).not.toContainText(SECRET);
  await expect(page.locator("body")).not.toContainText("secure.example");
  expect(await page.evaluate(() => document.documentElement.innerHTML.includes("secure-secret"))).toBe(false);
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("");

  await unlockWithVaultPassword(page);
  await page.locator(".list").getByRole("button", { name: /secure\.example/ }).first().click();
  await expect(page.getByTestId("entry-password")).toHaveAttribute("type", "password");
});

test("the copied secret is overwritten after the timer and a replaced clipboard is left alone", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await reachUnlockedLocalApp(page);
  await addEntry(page);

  await page.clock.install();
  await page.getByTestId("copy-password").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(SECRET);
  await page.clock.fastForward(31_000);
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("");

  await page.getByTestId("copy-password").click();
  await page.evaluate(() => navigator.clipboard.writeText("user copied this"));
  await page.clock.fastForward(31_000);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("user copied this");
});
