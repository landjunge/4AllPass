import { expect, test } from "@playwright/test";
import { clickAndType, reachUnlockedLocalApp } from "../live/actions.ts";

const SECRETS = ["order-secret-aaa-must-not-appear", "order-secret-bbb-must-not-appear"];

async function addLogin(page: import("@playwright/test").Page, title: string, url: string, user: string, secret: string) {
  await page.getByTestId("new-entry").click();
  await clickAndType(page, page.getByTestId("entry-title"), title);
  await clickAndType(page, page.getByTestId("entry-username"), user);
  await clickAndType(page, page.getByTestId("entry-password"), secret);
  await clickAndType(page, page.locator("label", { hasText: /^URL/ }).locator("input").first(), url);
  await page.getByTestId("save-entry").click();
  await expect(page.locator(".list").getByRole("button", { name: new RegExp(title) }).first()).toBeVisible();
}

/** Disposable local runtime only (existing local Playwright configuration). */
test("list: search, filter, sort and duplicate marking without open passwords", async ({ page }) => {
  test.setTimeout(420_000); // three saves, each re-encrypts the vault; slower as the shared vault grows
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await reachUnlockedLocalApp(page);
  await addLogin(page, "zeta.example", "https://zeta.example", "carl", SECRETS[0]!);
  await addLogin(page, "alpha.example", "https://alpha.example", "zoe", SECRETS[1]!);
  await addLogin(page, "alpha-two.example", "https://alpha.example", "zoe", SECRETS[0]!);

  const rows = page.locator(".list .row-main strong");
  await page.getByTestId("list-sort").selectOption("name");
  const names = (await rows.allTextContents()).filter((n) => /\.example$/.test(n));
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));

  await page.getByTestId("list-sort").selectOption("username");
  const order = await rows.allTextContents();
  expect(order.indexOf("zeta.example")).toBeLessThan(order.indexOf("alpha.example"));

  await expect(page.locator("[data-testid^=dup-]")).toHaveCount(2);

  await page.getByRole("searchbox").fill("carl");
  await expect(rows).toHaveText(["zeta.example"]);
  await expect(page.locator("[data-testid^=dup-]")).toHaveCount(0);
  await page.getByRole("searchbox").fill("");

  for (const secret of SECRETS) await expect(page.locator("body")).not.toContainText(secret);
  const html = await page.locator(".list").innerHTML();
  for (const secret of SECRETS) expect(html).not.toContain(secret);
});

