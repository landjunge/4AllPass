import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";
import { reachUnlockedLocalApp } from "../live/actions.ts";

test("the unlocked desk shows independent campaigns and clears them on lock", async ({ page }) => {
  const credentials: Array<string | null> = [];
  await page.route("**/api/showbox/v1/4allpass/**", async route => {
    credentials.push(await route.request().headerValue("authorization"));
    const side = route.request().url().includes("/links/") ? "links" : "rechts";
    const project = {
      app: "4allpass", seite: side, kampagne: `hilfe-${side}`, version: "1", format: 1,
      dauer_ms: 6000, medien: {}, ebenen: [{ typ: "text", text: `Hilfe ${side}` }, null, null],
    };
    const manifest = JSON.stringify(project);
    const pointer = {
      app: project.app, seite: side, kampagne: project.kampagne, version: "1", veroeffentlichung: 1,
      paket: `pakete/${project.kampagne}/1/`, sha256: createHash("sha256").update(manifest).digest("hex"),
    };
    if (route.request().url().endsWith("current.json")) await route.fulfill({ json: pointer });
    else await route.fulfill({ body: manifest, contentType: "application/json" });
  });
  await page.goto("/");
  await expect(page.getByRole("tab", { name: /Showbox/ })).toHaveCount(0);
  await reachUnlockedLocalApp(page);
  const root = page.locator(".vault-desk");
  for (const [side, name] of [["links", /Showbox links|Showbox left/], ["rechts", /Showbox rechts|Showbox right/]] as const) {
    const tab = root.getByRole("tab", { name });
    await tab.click();
    const player = root.locator(`[data-showbox-seite=${side}]`);
    await expect(player).toHaveAttribute("data-showbox-campaign", `hilfe-${side}`);
    await expect(player.getByRole("button")).toHaveCount(4);
    expect(await player.locator(".showbox-icon").first().evaluate(node => {
      const { width, height } = node.getBoundingClientRect();
      return [width, height];
    })).toEqual([5, 5]);
  }
  const family = root.locator(".detail .showbox-family");
  await family.getByRole("tab", { name: /Filme|Films/ }).click();
  await expect(family.locator(".sf-stage canvas")).toBeVisible();
  await family.getByRole("tab", { name: /Hilfe|Help/ }).click();
  await expect(family.locator(".sf-list button")).toHaveCount(32);
  await family.getByRole("tab", { name: "News" }).click();
  await expect(family.locator(".sf-news a").first()).toBeVisible();
  await family.getByRole("tab", { name: /Programm|Program/ }).click();
  await root.locator(".list .vault-showbox-preferences summary").click();
  const leftToggle = root.locator(".list .vault-showbox-toggle input");
  await leftToggle.uncheck();
  await expect(root.getByRole("tab", { name: /Showbox links|Showbox left/ })).toHaveCount(0);
  await expect(root.locator("[data-showbox-seite=rechts]")).toBeVisible();
  expect(credentials.length).toBeGreaterThanOrEqual(4);
  expect(credentials.every(token => token === null)).toBe(true);
  await page.getByTestId("lock").click();
  await expect(page.locator(".showbox")).toHaveCount(0);
});
