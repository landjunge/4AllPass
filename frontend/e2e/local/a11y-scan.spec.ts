import { expect, test, type Page } from "@playwright/test";
import { clickAndType, reachUnlockedLocalApp } from "../live/actions.ts";

/** In-page scans (no extra dependency): accessible names, contrast, landmarks. */
async function scan(page: Page) {
  return page.evaluate(() => {
    const visible = (el: Element) => {
      const r = (el as HTMLElement).getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
    };
    const nameOf = (el: Element): string => {
      const h = el as HTMLElement;
      const labelled = h.getAttribute("aria-labelledby");
      if (labelled) return labelled.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ").trim();
      const al = h.getAttribute("aria-label");
      if (al?.trim()) return al.trim();
      const labels = (h as HTMLInputElement).labels;
      if (labels && labels.length) return Array.from(labels).map((l) => l.textContent ?? "").join(" ").trim();
      if (h.tagName === "IMG") return h.getAttribute("alt") ?? "";
      return ((h.textContent ?? "").trim() || h.getAttribute("title") || "").trim();
    };
    const sel = "button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [tabindex]:not([tabindex='-1'])";
    const unnamed = Array.from(document.querySelectorAll(sel))
      .filter((el) => visible(el) || (el as HTMLElement).classList.contains("sr-only"))
      .filter((el) => !nameOf(el))
      .map((el) => el.outerHTML.slice(0, 120));
    const parse = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number) as [number, number, number, number?];
    const lum = ([r, g, b]: number[]) => {
      const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
    };
    const bgOf = (el: Element): number[] => {
      let cur: Element | null = el;
      while (cur) {
        const c = parse(getComputedStyle(cur).backgroundColor);
        if ((c[3] ?? 1) >= 0.95 && c.length >= 3) return c;
        cur = cur.parentElement;
      }
      return parse(getComputedStyle(document.body).backgroundColor);
    };
    const low: string[] = [];
    const seen = new Set<Element>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || seen.has(el) || !(n.textContent ?? "").trim() || !visible(el)) continue;
      if (el.classList.contains("sr-only") || (el as HTMLButtonElement).disabled) continue;
      seen.add(el);
      const cs = getComputedStyle(el);
      const fg = parse(cs.color);
      const bg = bgOf(el);
      const a = fg[3] ?? 1;
      const mix = [0, 1, 2].map((i) => fg[i]! * a + bg[i]! * (1 - a));
      const [hi, lo] = [lum(mix), lum(bg)].sort((x, y) => y - x) as [number, number];
      const ratio = (hi + 0.05) / (lo + 0.05);
      const size = parseFloat(cs.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
      if (ratio < (large ? 3 : 4.5)) low.push(`${ratio.toFixed(2)} ${el.tagName.toLowerCase()}.${el.className} "${(n.textContent ?? "").trim().slice(0, 30)}"`);
    }
    const landmarks = {
      lang: document.documentElement.lang,
      banner: document.querySelectorAll("header, [role=banner]").length,
      main: document.querySelectorAll("main, [role=main]").length,
      navs: Array.from(document.querySelectorAll("nav")).filter(visible).map((n) => n.getAttribute("aria-label") ?? ""),
      h1: document.querySelectorAll("h1").length,
    };
    return { unnamed, low, landmarks };
  });
}

async function expectClean(page: Page, label: string): Promise<void> {
  const r = await scan(page);
  expect(r.unnamed, `${label}: controls without accessible name`).toEqual([]);
  expect(r.low, `${label}: text below WCAG AA contrast`).toEqual([]);
  expect(r.landmarks.lang, `${label}: html lang`).toMatch(/^(de|en)/);
  expect(r.landmarks.main, `${label}: one main landmark`).toBe(1);
  expect(r.landmarks.h1, `${label}: one h1`).toBe(1);
  expect(r.landmarks.navs.every((n) => n.length > 0), `${label}: every nav is named`).toBe(true);
}

async function focusVisible(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return true;
    const cs = getComputedStyle(el);
    const outline = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0;
    const shadow = cs.boxShadow !== "none";
    const inner = el.closest("label, summary");
    const wrap = inner ? getComputedStyle(inner) : null;
    return outline || shadow || (wrap !== null && wrap.outlineStyle !== "none");
  });
}

/** Disposable local runtime only (existing local Playwright configuration). */
test("accessibility: names, contrast and landmarks in every main view", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await reachUnlockedLocalApp(page);
  await page.getByTestId("new-entry").click();
  await clickAndType(page, page.getByTestId("entry-title"), "a11y.example");
  await clickAndType(page, page.getByTestId("entry-username"), "ada");
  await page.getByTestId("save-entry").click();
  await expect(page.locator(".row.active")).toBeVisible();
  await expectClean(page, "vault list and detail");
  await page.getByTestId("nav-security").click();
  await expectClean(page, "security overview");
  await page.getByTestId("nav-trash").click();
  await expectClean(page, "trash");
  await page.getByTestId("tab-settings").click();
  await page.getByRole("button", { name: /^(Allgemein|General)$/ }).click();
  await expectClean(page, "settings");
  await page.getByTestId("tab-access").click();
  await expectClean(page, "access");
  await page.getByTestId("tab-browser").click();
  await expectClean(page, "browser");
});

test("accessibility: keyboard path, visible focus, no trap, sidebars and form by keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await reachUnlockedLocalApp(page);
  await page.getByTestId("tab-entries").click();

  const reached = new Set<string>();
  const invisible: string[] = [];
  let first = "";
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < 90; i++) {
    await page.keyboard.press("Tab");
    const id = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (el instanceof HTMLInputElement && el.type === "search") return "searchbox";
      return el && el !== document.body ? (el.dataset.testid ?? el.getAttribute("aria-label") ?? el.tagName) : "";
    });
    if (!id) continue; // focus is on the browser chrome or body for a step
    if (reached.size > 3 && id === first) break; // the order wrapped: no trap
    first ||= id;
    reached.add(id);
    if (!(await focusVisible(page))) invisible.push(id);
  }
  expect(invisible, "controls without a visible focus indicator").toEqual([]);
  for (const need of ["tab-entries", "nav-all", "searchbox", "new-entry", "list-sort", "manage-export", "lock", "toggle-left", "toggle-right", "resize-left", "resize-right"]) {
    expect(reached.has(need), `reachable by Tab: ${need}`).toBe(true);
  }

  // Sidebar toggle by keyboard keeps focus on the control and updates aria-expanded.
  const left = page.getByTestId("toggle-left");
  await left.focus();
  const before = await left.getAttribute("aria-expanded");
  await page.keyboard.press("Enter");
  await expect(left).not.toHaveAttribute("aria-expanded", before ?? "");
  expect(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.testid)).toBe("toggle-left");
  await page.keyboard.press("Space");
  await expect(left).toHaveAttribute("aria-expanded", before ?? "");

  // Navigation and form by keyboard only.
  await page.getByTestId("nav-favorites").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("nav-favorites")).toHaveAttribute("aria-current", "page");
  await page.getByTestId("new-entry").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("entry-title")).toBeVisible();
  await page.getByTestId("entry-title").focus();
  let hitSave = false;
  for (let i = 0; i < 60 && !hitSave; i++) {
    await page.keyboard.press("Tab");
    hitSave = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.testid === "save-entry");
  }
  expect(hitSave, "save-entry reachable from the first field by Tab").toBe(true);
});

test("accessibility: compact header keeps language switch and lock inside the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 900 });
  await page.goto("/");
  await reachUnlockedLocalApp(page);
  const boxes = await page.evaluate(() => {
    const vw = window.innerWidth;
    return Array.from(document.querySelectorAll("header .lang-switch button, header [data-testid=lock]")).map((el) => {
      const r = el.getBoundingClientRect();
      return { name: el.textContent, left: r.left, right: r.right, vw };
    });
  });
  expect(boxes.length).toBeGreaterThanOrEqual(3);
  for (const b of boxes) {
    expect(b.left, `${b.name} left edge`).toBeGreaterThanOrEqual(0);
    expect(b.right, `${b.name} right edge`).toBeLessThanOrEqual(b.vw);
  }
  const covered = await page.evaluate(() =>
    Array.from(document.querySelectorAll("header .lang-switch button, header [data-testid=lock]")).filter((el) => {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !(top && (top === el || el.contains(top)));
    }).map((el) => el.textContent),
  );
  expect(covered, "header controls covered by other elements").toEqual([]);
});
