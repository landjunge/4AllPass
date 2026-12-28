import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";
import { reachUnlockedLocalApp } from "../live/actions.ts";
import { ABLAEUFE } from "../../src/showbox/showbox-ablaeufe.mjs";

test("the access film says that machine access is blocked", () => {
  const film = ABLAEUFE.find((entry: { id: string }) => entry.id === "ap-zugriff");
  expect(film.ende).toBe("stop");
  expect(`${film.titel} ${film.text}`).toMatch(/gesperrt.*Auch nach „Erlauben“ .*abgewiesen/);
});

test("the unlocked desk shows independent campaigns and clears them on lock", async ({ page }) => {
  const credentials: Array<string | null> = [];
  await page.route("**/api/showbox/v1/4allpass/**", async route => {
    if (route.request().url().includes("/story/")) {
      expect(await route.request().headerValue("authorization")).toBeNull();
      return route.fulfill({ status: 404 });
    }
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
  await page.clock.install();
  await page.goto("/");
  await expect(page.getByRole("tab", { name: /Showbox/ })).toHaveCount(0);
  await reachUnlockedLocalApp(page);
  const root = page.locator(".vault-desk");
  // Earlier import tests may already have populated this local vault.
  // Entries take priority in that case, but the paired story is still available.
  const entries = root.locator("#vault-showbox-links-normal-tab");
  if (await entries.getAttribute("aria-selected") === "true") {
    await expect(root.locator(".row-main").first()).toBeVisible();
    await root.locator("#vault-showbox-links-media-tab").click();
  }
  await expect(root.locator(".fs-story:visible")).toHaveCount(2);
  await page.clock.fastForward(31_000);
  expect(credentials).toEqual([]); // closed Showboxes request nothing
  for (const [side, name] of [["links", /Showbox links|Showbox left/], ["rechts", /Showbox rechts|Showbox right/]] as const) {
    const tab = root.getByRole("tab", { name });
    await tab.click();
    await root.locator(`#vault-showbox-${side}-media [data-sf-tab=program]`).click();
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
  const film = family.locator(".sf-stage + h3");
  const first = await film.textContent();
  expect(first).not.toMatch(/^(KiraBridge|ThreadDesk|TollGate|Agent Authority|KirOS):/);
  await page.waitForLoadState("networkidle");
  await root.getByRole("tab", { name: /^(Einträge|Entries)$/ }).click();
  const requests = credentials.length;
  await page.clock.fastForward(50_000);
  await expect(film).toHaveText(first!);
  await page.clock.fastForward(15_000);
  await expect(film).not.toHaveText(first!);
  expect(credentials).toHaveLength(requests); // no campaign polling outside the program
  await family.getByRole("tab", { name: /Hilfe|Help/ }).click();
  await expect(family.locator(".sf-list button")).toHaveCount(30);
  await family.locator(".sf-list button", { hasText: "Geschützter Programmzugriff" }).click();
  await expect(family.locator(".sf-card")).toContainText("gesperrt");
  await expect(family.locator(".sf-list")).not.toContainText(/n8n|Broker/);
  await family.getByRole("tab", { name: "News" }).click();
  await expect(family.locator(".sf-news a").first()).toBeVisible();
  await family.getByRole("tab", { name: /Programm|Program/ }).click();
  await root.locator(".list .vault-showbox-preferences summary").click();
  const leftToggle = root.locator(".list .vault-showbox-toggle input");
  await leftToggle.uncheck();
  await expect(root.getByRole("tab", { name: /Showbox links|Showbox left/ })).toHaveCount(0);
  await expect(root.locator("[data-showbox-seite=rechts]")).toBeVisible();

  // Starting an edit brings the details in front of the open right Showbox, every time.
  const details = root.locator(".detail").getByRole("tab", { name: "Details" });
  const rightShowbox = root.getByRole("tab", { name: /Showbox rechts|Showbox right/ });
  const title = root.getByTestId("entry-title");
  await rightShowbox.click();
  await expect(title).toBeHidden();
  await root.getByTestId("new-entry").click();
  await expect(details).toHaveAttribute("aria-selected", "true");
  await expect(title).toBeVisible();
  await title.fill("desk.example");
  await root.getByTestId("entry-username").fill("alex");
  await root.getByTestId("entry-password").fill("only-for-this-test-7");
  await root.getByTestId("save-entry").click();
  const row = root.locator(".list .row-main").first();
  for (let round = 0; round < 2; round += 1) {
    await rightShowbox.click();
    await expect(title).toBeHidden();
    await row.click();
    await expect(details).toHaveAttribute("aria-selected", "true");
    await expect(title).toHaveValue("desk.example");
    await expect(title).toBeVisible();
  }
  await rightShowbox.click();
  expect(credentials.length).toBeGreaterThanOrEqual(4);
  expect(credentials.every(token => token === null)).toBe(true);
  await page.getByTestId("lock").click();
  await expect(page.locator(".showbox")).toHaveCount(0);
});
