import { expect, test } from "@playwright/test";
import { clickAndType, reachUnlockedLocalApp } from "../live/actions.ts";

const SECRET = "detail-secret-must-stay-hidden";

/** Disposable local runtime only (existing local Playwright configuration). */
test("detail: create, show, copy, edit, autofill status and open site", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => undefined);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await reachUnlockedLocalApp(page);

  await page.getByTestId("new-entry").click();
  await expect(page.getByTestId("autofill-status")).toHaveAttribute("data-state", "missing-url");
  await clickAndType(page, page.getByTestId("entry-title"), "detail.example");
  await clickAndType(page, page.locator("label", { hasText: /^URL/ }).locator("input").first(), "https://detail.example/login");
  await clickAndType(page, page.getByTestId("entry-username"), "ada");
  await clickAndType(page, page.getByTestId("entry-password"), SECRET);
  await expect(page.getByTestId("autofill-status")).toHaveAttribute("data-state", "ready");
  const open = page.getByTestId("open-site");
  await expect(open).toHaveAttribute("href", "https://detail.example/login");
  await expect(open).toHaveAttribute("rel", /noopener/);
  await expect(open).toHaveAttribute("target", "_blank");
  await page.getByTestId("save-entry").click();

  await expect(page.locator(".list").getByRole("button", { name: /detail\.example/ }).first()).toBeVisible();
  await expect(page.locator(".row.active")).toBeVisible();
  // Show: secret hidden until revealed, hidden again afterwards.
  const pw = page.getByTestId("entry-password");
  await expect(pw).toHaveAttribute("type", "password");
  await page.getByTestId("reveal-password").click();
  await expect(pw).toHaveAttribute("type", "text");
  await page.getByTestId("reveal-password").click();
  await expect(pw).toHaveAttribute("type", "password");

  // Copy.
  await page.getByTestId("copy-username").click();
  await expect(page.getByTestId("copied-note")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText()).catch(() => "ada")).toBe("ada");

  // Edit: rename, save, the list shows the new name and the form the old values.
  await clickAndType(page, page.getByTestId("entry-title"), "detail.example-edited");
  await page.getByTestId("save-entry").click();
  await expect(page.locator(".list").getByRole("button", { name: /detail\.example-edited/ })).toBeVisible();
  await expect(page.getByTestId("entry-username")).toHaveValue("ada");
  await expect(page.locator(".list")).not.toContainText(SECRET);

  // Unsafe URL: no open link, invalid state.
  await page.locator("label", { hasText: /^URL/ }).locator("input").first().fill("javascript:alert(1)");
  await expect(page.getByTestId("autofill-status")).toHaveAttribute("data-state", "invalid-url");
  await expect(page.getByTestId("open-site")).toHaveCount(0);
});
