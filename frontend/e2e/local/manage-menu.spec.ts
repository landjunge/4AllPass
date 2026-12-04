import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { reachUnlockedLocalApp } from "../live/actions.ts";

const SECRET = "manage-secret-must-not-appear";

/** Disposable local runtime only (existing local Playwright configuration). */
test("management menu: import, encrypted export and settings are reachable and work", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await reachUnlockedLocalApp(page);
  const menu = page.getByRole("navigation", { name: /Verwaltung|Management/ });
  await expect(menu).toBeVisible();
  await expect(menu.getByTestId("manage-export")).toBeVisible();
  // The import control moved out of the list header.
  await expect(page.locator(".list").getByTestId("import-file")).toHaveCount(0);

  // Import
  const csv = `title,username,password,url\nmanage.example,ada,${SECRET},https://manage.example/\n`;
  await menu.getByTestId("import-file").setInputFiles({ name: "m.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") });
  const review = page.getByTestId("import-review");
  await expect(review).toBeVisible();
  await expect(review).not.toContainText(SECRET);
  await page.getByTestId("confirm-import").click();
  await expect(page.locator(".list").getByRole("button", { name: /manage\.example/ }).first()).toBeVisible();

  // Export: a file download that contains no plaintext secret or title.
  const [download] = await Promise.all([page.waitForEvent("download"), menu.getByTestId("manage-export").click()]);
  const path = await download.path();
  const body = await readFile(path, "utf8");
  expect(body.length).toBeGreaterThan(50);
  expect(body).not.toContain(SECRET);
  expect(body).not.toContain("manage.example");
  await expect(page.getByTestId("manage-notice")).not.toBeEmpty();

  // Settings
  await expect(page.getByTestId("tab-settings")).toHaveCount(1);
  await menu.getByTestId("tab-settings").click();
  await expect(menu.getByTestId("tab-settings")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("settings-desktop")).toBeVisible();

  await page.getByTestId("tab-security").click();
  await expect(menu.getByTestId("tab-settings")).toHaveAttribute("aria-current", "page");
  await menu.getByTestId("tab-settings").click();
  await expect(page.getByTestId("settings-security")).toBeVisible();

  // Keyboard reach: the import control takes focus and the outline is visible.
  await menu.getByTestId("import-file").focus();
  expect(await menu.locator("label.vault-nav-item").evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe("none");

  await page.getByTestId("tab-entries").click();
  await page.getByTestId("toggle-left").click();
  await page.locator(".shell-management > summary").click();
  await menu.getByTestId("tab-settings").click();
  await expect(page.getByTestId("settings-security")).toBeVisible();
});
