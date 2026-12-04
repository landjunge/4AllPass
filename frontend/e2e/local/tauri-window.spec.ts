import { expect, test, type Page } from "@playwright/test";
import { reachUnlockedLocalApp } from "../live/actions.ts";

/** Disposable local runtime only. Simulates the Tauri macOS shell by flag; the native window itself is not driven here. */
async function simulateTauriMac(page: Page): Promise<void> {
  await page.addInitScript(() => {
    // Not __TAURI_INTERNALS__: that would also move the API transport to the desktop sidecar origin.
    (window as unknown as Record<string, unknown>).__FOURALLPASS_WINDOW_CHROME__ = "tauri-mac";
  });
}

type Box = { x: number; y: number; width: number; height: number };

async function boxes(page: Page, selector: string): Promise<Box[]> {
  return page.locator(selector).evaluateAll((els) =>
    els
      .filter((el) => (el as HTMLElement).offsetParent !== null)
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      }),
  );
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;
}

test("tauri macOS flag: family height and icons, draggable background and non-overlapping controls", async ({ page }) => {
  await simulateTauriMac(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await reachUnlockedLocalApp(page);

  const header = page.locator("header").first();
  await expect(header).toHaveAttribute("data-window-chrome", "tauri-mac");
  await expect(header).toHaveAttribute("data-tauri-drag-region", "");
  const inset = await header.evaluate((el) => parseFloat(getComputedStyle(el).paddingLeft));
  expect(inset).toBeLessThan(40);

  // Drag attribute only on the header background and the brand, never on controls.
  expect(await page.locator("button[data-tauri-drag-region], a[data-tauri-drag-region], input[data-tauri-drag-region]").count()).toBe(0);
  // Tauri drags only when the pressed element itself has the attribute: header, brand and the shared strip's
  // non-interactive containers carry it; nothing inside a control does.
  const dragTags = await page.locator("[data-tauri-drag-region]").evaluateAll((els) => els.map((e) => e.tagName));
  expect(dragTags).toContain("HEADER");
  expect(dragTags).toContain("SPAN");
  expect(await page.locator("[data-tauri-drag-region]").evaluateAll((els) => els.filter((e) => e.closest("button, a, input, select, textarea, summary, label, [role=button], [role=tab]")).length)).toBe(0);
  expect(await page.locator("header").first().evaluate((h) => Array.from(h.querySelectorAll("*")).every((e) => e.closest("button, a, input, select, textarea, summary, label, [role=button], [role=tab], [tabindex]") !== null || e.hasAttribute("data-tauri-drag-region")))).toBe(true);

  for (const width of [1440, 1120, 820]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByTestId("toggle-left")).toBeVisible();
    expect(await header.evaluate(el => el.getBoundingClientRect().height)).toBe(100);
    await expect(header.locator(".np-appbar-button")).toHaveCount(6);
    await expect(header.getByRole("button", { name: "KirOS" })).toBeVisible();
    // Toggles live in the content toolbar below the native traffic lights.
    const left = await page.getByTestId("toggle-left").boundingBox();
    expect(left!.x).toBeGreaterThanOrEqual(inset - 1);
    expect(await page.locator("header").getByTestId("toggle-left").count()).toBe(1);
    expect(await page.locator("header").getByTestId("toggle-right").count()).toBe(1);
    expect(await page.locator(".shell-toolbar").count()).toBe(0);
    const controls = [
      ...(await boxes(page, "header .toolbar-slot button")),
      ...(await boxes(page, "header .brand img")),
      ...(await boxes(page, "header .header-actions > *")),
      ...(await boxes(page, "header .np-appbar-button")),
      ...(await boxes(page, "header .toolbar-hint")),
    ];
    for (let i = 0; i < controls.length; i++) {
      for (let j = i + 1; j < controls.length; j++) {
        expect(overlaps(controls[i], controls[j]), `overlap at ${width}px: ${JSON.stringify([controls[i], controls[j]])}`).toBe(false);
      }
    }
    const scrollW = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollW).toBeLessThanOrEqual(width);
  }

  // Wide again: both sides can be toggled from the header.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByTestId("toggle-left").click();
  await expect(page.getByTestId("toggle-left")).toHaveAttribute("aria-expanded", "false");
  await page.getByTestId("toggle-left").click();
  await expect(page.getByTestId("toggle-left")).toHaveAttribute("aria-expanded", "true");
  await header.getByRole("button", { name: "KirOS" }).click();
  const dialog = page.getByRole("dialog", { name: "KirOS" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: /Close|Schließen/ }).click();
  await expect(dialog).toHaveCount(0);
});

test("tauri macOS flag: too narrow shows 'needs a wider window' and keeps the centre", async ({ page }) => {
  await simulateTauriMac(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.goto("/");
  await reachUnlockedLocalApp(page);
  // 1000 px fits navigation + centre but not the detail side.
  await expect(page.getByTestId("toolbar-narrow")).toContainText(/wider window|breiteres Fenster/);
  await expect(page.getByTestId("toggle-right")).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("toggle-right")).toHaveAttribute("aria-disabled", "true");
  const centre = await page.locator(".shell-center").boundingBox();
  expect(centre!.width).toBeGreaterThanOrEqual(670);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByTestId("toolbar-narrow")).toHaveCount(0);
  await expect(page.getByTestId("toggle-right")).toHaveAttribute("aria-expanded", "true");
});

test("without the flag the header is unchanged", async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 800 });
  await page.goto("/");
  await reachUnlockedLocalApp(page);
  await expect(page.locator("[data-tauri-drag-region]")).toHaveCount(0);
  await expect(page.locator("header[data-window-chrome]")).toHaveCount(0);
  expect(await page.locator("header").first().evaluate((el) => parseFloat(getComputedStyle(el).paddingLeft))).toBeLessThan(40);
  await expect(page.locator(".shell-toolbar").getByTestId("toggle-left")).toBeVisible();
  await expect(page.locator("header").getByTestId("toggle-left")).toHaveCount(0);
});

test("tauri macOS flag: mockups of the toolbar header (optional, MOCKUP_DIR)", async ({ page }) => {
  const dir = process.env.MOCKUP_DIR;
  test.skip(!dir, "set MOCKUP_DIR to write the mockups");
  await simulateTauriMac(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await reachUnlockedLocalApp(page);
  await page.evaluate(() => { window.scrollTo(0, 0); document.querySelectorAll("*").forEach((el) => { el.scrollTop = 0; }); });
  await page.screenshot({ path: `${dir}/tauri-mac-1280.png` });
  await page.setViewportSize({ width: 960, height: 700 });
  await page.screenshot({ path: `${dir}/tauri-mac-960.png` });
});
