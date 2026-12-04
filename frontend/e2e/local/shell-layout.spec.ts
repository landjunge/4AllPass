import { expect, test, type Locator } from "@playwright/test";
import { addEntryWithMouse, reachUnlockedLocalApp } from "../live/actions.ts";

/** Disposable local runtime only (existing local Playwright configuration). */
test("shell: independent sidebars retain layout, selection, and search across window sizes", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await reachUnlockedLocalApp(page);

  const header = page.locator(".app > header");
  const leftToggle = header.getByTestId("toggle-left");
  const rightToggle = header.getByTestId("toggle-right");
  const left = page.locator("#shell-left");
  const right = page.locator("#shell-right");
  const center = page.locator(".vault-shell .shell-center");
  const leftResize = page.getByRole("separator").and(page.getByTestId("resize-left"));
  const rightResize = page.getByRole("separator").and(page.getByTestId("resize-right"));
  const search = page.getByRole("searchbox");

  const width = (panel: Locator) => panel.evaluate((element) => Math.round(element.getBoundingClientRect().width));
  const initialLeft = await width(left);
  const initialRight = await width(right);
  expect(initialLeft).toBeGreaterThanOrEqual(176);
  expect(initialLeft).toBeLessThanOrEqual(220);
  expect(initialRight).toBeGreaterThanOrEqual(292);
  expect(initialRight).toBeLessThanOrEqual(370);
  expect(await width(center)).toBeGreaterThanOrEqual(670);
  await expect(left.getByRole("searchbox")).toBeVisible();

  // Change each splitter independently, using a keyboard and a mouse.
  await leftResize.press(initialLeft > 198 ? "ArrowLeft" : "ArrowRight");
  await expect.poll(() => width(left)).not.toBe(initialLeft);
  const resizedLeft = await width(left);
  await expect(leftResize).toHaveAttribute("aria-valuenow", String(resizedLeft));
  expect(await width(right)).toBe(initialRight);

  const grip = await rightResize.boundingBox();
  expect(grip).not.toBeNull();
  const gripX = grip!.x + grip!.width / 2;
  const gripY = grip!.y + Math.min(grip!.height / 2, 20);
  await page.mouse.move(gripX, gripY);
  await page.mouse.down();
  await page.mouse.move(gripX + (initialRight > 331 ? 22 : -22), gripY, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => width(right)).not.toBe(initialRight);
  const resizedRight = await width(right);
  await expect(rightResize).toHaveAttribute("aria-valuenow", String(resizedRight));
  expect(await width(left)).toBe(resizedLeft);

  await addEntryWithMouse(page, {
    title: "Sidebar layout fixture",
    username: "sidebar-fixture-user",
    password: "sidebar-fixture-password",
  });
  await test.step("keep the left search in view while scrolling the editor", async () => {
    const workspace = page.getByRole("main");
    await page.getByTestId("save-entry").scrollIntoViewIfNeeded();
    expect(await workspace.evaluate((element) => element.scrollTop)).toBeGreaterThan(100);
    await expect(left.getByRole("searchbox")).toBeInViewport({ ratio: 1 });
    await workspace.evaluate((element) => { element.scrollTop = 0; });
  });

  await search.fill("Sidebar layout fixture");
  const row = center.getByRole("button", { name: /Sidebar layout fixture/ });
  await expect(row).toHaveAttribute("aria-pressed", "true");
  await expect(row).not.toContainText("sidebar-fixture-user");
  await expect(row).not.toContainText("sidebar-fixture-password");

  await page.setViewportSize({ width: 940, height: 800 });
  await expect(search).toHaveValue("Sidebar layout fixture");
  await expect(row).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(941);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(leftToggle).toHaveAttribute("aria-expanded", "true");
  await expect(rightToggle).toHaveAttribute("aria-expanded", "true");
  expect(await width(left)).toBe(resizedLeft);
  expect(await width(right)).toBe(resizedRight);

  await leftToggle.click();
  await expect(leftToggle).toHaveAttribute("aria-expanded", "false");
  await expect(left).toBeHidden();
  await expect(rightToggle).toHaveAttribute("aria-expanded", "true");
  await expect(center.getByRole("searchbox")).toHaveValue("Sidebar layout fixture");
  await expect(page.getByTestId("tab-entries")).toBeVisible();
  await rightToggle.click();
  await expect(rightToggle).toHaveAttribute("aria-expanded", "false");
  await expect(right).toBeHidden();
  await expect(left).toBeHidden();
  await rightToggle.click();
  await expect(right).toBeVisible();
  expect(await width(right)).toBe(resizedRight);

  for (const compactWidth of [853, 820, 592]) {
    await page.setViewportSize({ width: compactWidth, height: 800 });
    await expect(leftToggle).toBeEnabled();
    await expect(leftResize).toBeHidden();
    await expect(rightResize).toBeHidden();
    await expect(search).toHaveValue("Sidebar layout fixture");
    await expect(row).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(compactWidth + 1);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(leftToggle).toHaveAttribute("aria-expanded", "false");
  await expect(row).toHaveAttribute("aria-pressed", "true");
  expect(await width(right)).toBe(resizedRight);

  await page.reload();
  await reachUnlockedLocalApp(page);
  await expect(leftToggle).toHaveAttribute("aria-expanded", "false");
  await expect(rightToggle).toHaveAttribute("aria-expanded", "true");
  expect(await width(right)).toBe(resizedRight);
  await leftToggle.click();
  expect(await width(left)).toBe(resizedLeft);
  await expect(left.getByRole("searchbox")).toBeVisible();

  await page.getByTestId("tab-settings").click();
  await expect(rightToggle).toBeHidden();
});
