import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { clickAndType, reachUnlockedLocalApp } from "../live/actions.ts";

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}
function luminance(rgb: string): number {
  const [r = 0, g = 0, b = 0] = (rgb.match(/[\d.]+/g) ?? []).map(Number);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Disposable local runtime only (existing local Playwright configuration). */
test("design standard: turquoise product colour, readable contrast, shared tokens, mockups", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await reachUnlockedLocalApp(page);
  await page.getByTestId("new-entry").click();
  await clickAndType(page, page.getByTestId("entry-title"), "mockup.example");
  await clickAndType(page, page.getByTestId("entry-username"), "ada");
  await clickAndType(page, page.getByTestId("entry-password"), "mockup-secret-123");
  await page.getByTestId("save-entry").click();
  await expect(page.locator(".row.active")).toBeVisible();

  const tokens = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    return {
      action: cs.getPropertyValue("--np-action").trim().toLowerCase(),
      focus: cs.getPropertyValue("--np-focus").trim().toLowerCase(),
      radius: cs.getPropertyValue("--np-radius").trim(),
      canvas: getComputedStyle(document.body).backgroundColor,
    };
  });
  expect(tokens.action).toBe("#6be4f2");
  expect(tokens.focus).toBe("#6be4f2");
  expect(tokens.radius).toBe("0");

  const primary = page.getByTestId("new-entry");
  const [bg, fg, border] = await primary.evaluate((el) => {
    const cs = getComputedStyle(el);
    return [cs.backgroundColor, cs.color, cs.borderTopColor];
  });
  expect(bg).toBe("rgb(107, 228, 242)");
  expect(contrast(bg, fg)).toBeGreaterThanOrEqual(7);
  expect(border).toBe(bg);

  // Focus ring against the dark canvas (WCAG 1.4.11: 3:1) and a sharp, squared control.
  expect(contrast("rgb(107, 228, 242)", tokens.canvas)).toBeGreaterThanOrEqual(3);
  expect(await primary.evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe("0px");

  // Muted text on the panels stays readable.
  const muted = await page.locator(".row-meta").first().evaluate((el) => {
    const cs = getComputedStyle(el);
    return [cs.color, getComputedStyle(el.closest(".card") ?? document.body).backgroundColor];
  });
  const panel = muted[1] === "rgba(0, 0, 0, 0)" ? tokens.canvas : muted[1]!;
  expect(contrast(muted[0]!, panel)).toBeGreaterThanOrEqual(4.5);

  const sizes = await page.locator(".vault-manage .vault-nav-item").evaluateAll((els) =>
    els.map((el) => getComputedStyle(el).fontSize),
  );
  expect(new Set(sizes).size).toBe(1);

  const dir = process.env.MOCKUP_DIR;
  if (dir) {
    mkdirSync(dir, { recursive: true });
    const dismiss = page.getByRole("button", { name: /Dismiss|Schließen|Ausblenden/ });
    if (await dismiss.count()) await dismiss.first().click();
    await page.evaluate(() => { window.scrollTo(0, 0); document.querySelectorAll("*").forEach((el) => { el.scrollTop = 0; }); });
    await page.screenshot({ path: `${dir}/vault-desktop.png` });
    await page.setViewportSize({ width: 640, height: 900 });
    await page.evaluate(() => { window.scrollTo(0, 0); document.querySelectorAll("*").forEach((el) => { el.scrollTop = 0; }); });
    await page.screenshot({ path: `${dir}/vault-compact.png` });
  }
});
