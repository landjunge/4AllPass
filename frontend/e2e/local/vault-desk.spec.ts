import { expect, test } from "@playwright/test";
import { clickAndType, reachUnlockedLocalApp, unlockWithVaultPassword } from "../live/actions.ts";

const SECRET = "desk-secret-must-not-appear";

test("vault family marks survive reload and stay hidden while locked", async ({ page }) => {
  await page.goto("/");
  await reachUnlockedLocalApp(page);
  const marks = page.getByRole("group", { name: /KiraBridge-Markierungen|KiraBridge markers/ });
  const k1 = marks.getByRole("button", { name: /K1/ });
  const k2 = marks.getByRole("button", { name: /K2/ });
  await expect(k1).toHaveAttribute("aria-pressed", "false");
  await k1.click();
  await k2.focus();
  await page.keyboard.press("Space");
  await expect(k1).toHaveAttribute("aria-pressed", "true");
  await expect(k2).toHaveAttribute("aria-pressed", "true");

  await page.getByTestId("lock").click();
  await expect(marks).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("unlock-submit")).toBeVisible();
  await expect(marks).toHaveCount(0);
  await unlockWithVaultPassword(page);
  await expect(k1).toHaveAttribute("aria-pressed", "true");
  await expect(k2).toHaveAttribute("aria-pressed", "true");
  await k1.click();
  await expect(k1).toHaveAttribute("aria-pressed", "false");
  await expect(k2).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("tab-access").click();
  await expect(page.getByTestId("access-security-status")).toBeVisible();
  await expect(marks).toHaveCount(0);
});

test("vault desk: empty CTA, add login, row has no password, star favorites", async ({ page }) => {
  await page.goto("/");
  await reachUnlockedLocalApp(page);

  const empty = page.getByTestId("vault-empty");
  if (await empty.isVisible().catch(() => false)) {
    await expect(empty).toBeVisible();
  }
  await page.getByTestId("new-entry").click();
  await clickAndType(page, page.getByTestId("entry-title"), "desk.example");
  await clickAndType(page, page.getByTestId("entry-username"), "ada");
  await clickAndType(page, page.getByTestId("entry-password"), SECRET);
  await page.getByTestId("save-entry").click();

  const row = page.getByRole("button", { name: /desk\.example/ });
  await expect(row).toBeVisible();
  await expect(page.getByTestId("entry-title")).toHaveValue("desk.example");
  await expect(page.getByTestId("entry-username")).toHaveValue("ada");
  await expect(row.locator("..")).toHaveClass(/\bactive\b/);
  await expect(row).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("body")).not.toContainText(SECRET);

  const star = page.getByRole("button", { name: /Favorit|Favorite/ }).first();
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: /Favoriten|Favorites/ })).toBeVisible();

  await page.setViewportSize({ width: 800, height: 720 });
  await row.focus();
  await page.keyboard.press("Enter");
  const detail = page.getByRole("region", { name: /Zugangsdetails|Entry details/ });
  await expect(detail).toBeFocused();
  await detail.getByRole("button", { name: /^(Abbrechen|Cancel)$/ }).click();
  await expect(row).toBeFocused();
});

test("cleanup preview survives language changes and refreshes after a synthetic edit", async ({ page }) => {
  await page.goto("/");
  await reachUnlockedLocalApp(page);
  for (const title of ["Cleanup fixture north", "Cleanup fixture south"]) {
    await page.getByTestId("new-entry").click();
    await page.getByTestId("entry-title").fill(title);
    await page.getByPlaceholder("https://", { exact: true }).fill("https://cleanup-fixture.example.test");
    await page.getByTestId("entry-username").fill("example-user");
    await page.getByTestId("entry-password").fill(SECRET);
    await page.getByTestId("save-entry").click();
    await expect(page.getByRole("button", { name: new RegExp(title) })).toBeVisible();
  }

  const openCleanup = async () => {
    await page.getByTestId("tab-settings").click();
    await page.getByTestId("tab-security").click();
    await page.getByTestId("cleanup-run").click();
  };
  await page.getByTestId("language-en").click();
  await openCleanup();
  const similar = page.getByTestId("cleanup-similar");
  await expect(similar).toContainText("Cleanup fixture north");
  await expect(similar).toContainText("Cleanup fixture south");
  await page.getByTestId("language-de").click();
  await expect(page.getByRole("heading", { name: "Ähnliche Einträge" })).toBeVisible();
  await expect(similar).toContainText("Cleanup fixture north");
  await expect(similar.getByRole("checkbox")).toBeChecked();

  await page.getByTestId("tab-entries").click();
  await page.getByRole("button", { name: /Cleanup fixture south/ }).click();
  await page.getByPlaceholder("https://", { exact: true }).fill("https://new-service.example.test");
  await page.getByTestId("save-entry").click();
  await expect(page.getByRole("button", { name: /Cleanup fixture south.*new-service/ })).toBeVisible();
  await openCleanup();
  await expect(page.getByTestId("cleanup-empty")).toBeVisible();
  await expect(similar).toHaveCount(0);
});
