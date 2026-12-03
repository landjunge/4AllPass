import { expect, test } from "@playwright/test";
import { reachUnlockedLocalApp } from "../live/actions.ts";

/** Disposable local runtime only (existing local Playwright configuration). */
test("left navigation selects lists, categories, security overview and trash", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await reachUnlockedLocalApp(page);
  const nav = page.getByRole("navigation", { name: /Tresor-Navigation|Vault navigation/ });
  await expect(nav).toBeVisible();
  await expect(page.getByTestId("nav-all")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("nav-vault-current")).toHaveAttribute("aria-current", "true");

  await page.getByTestId("nav-favorites").click();
  await expect(page.getByTestId("nav-favorites")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("nav-all")).not.toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("searchbox")).toBeVisible();

  await page.getByTestId("nav-web").click();
  await expect(page.getByTestId("nav-web")).toHaveAttribute("aria-current", "page");
  await page.getByTestId("nav-api").click();
  await expect(page.getByTestId("nav-api")).toHaveAttribute("aria-current", "page");
  await page.getByTestId("nav-sftp").click();
  await expect(page.getByTestId("nav-sftp")).toHaveAttribute("aria-current", "page");

  await page.getByTestId("nav-security").click();
  await expect(page.getByTestId("nav-security")).toHaveAttribute("aria-current", "page");
  await page.getByTestId("nav-trash").click();
  await expect(page.getByTestId("nav-trash")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("nav-security")).not.toHaveAttribute("aria-current", "page");

  await page.getByTestId("nav-all").click();
  await expect(page.getByTestId("nav-all")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("new-entry")).toBeVisible();
});
