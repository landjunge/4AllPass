import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { clickAndType, expectLocked, reachUnlockedLocalApp, unlockWithVaultPassword } from "../live/actions.ts";

const ENTRIES = [
  { title: "alpha.acc", user: "zoe", pw: "acc-secret-alpha-1" },
  { title: "beta.acc", user: "amy", pw: "acc-secret-beta-22" },
  { title: "gamma.acc", user: "amy", pw: "acc-secret-gamma-333" },
];
const IMPORTED = { title: "delta.acc", user: "dan", pw: "acc-secret-delta-4444" };
const ALL_SECRETS = [...ENTRIES, IMPORTED].map((e) => e.pw);

const row = (page: Page, title: string) => page.locator(".list").getByRole("button", { name: new RegExp(title.replace(/\./g, "\\.")) }).first();

async function add(page: Page, e: { title: string; user: string; pw: string }): Promise<void> {
  await page.getByTestId("new-entry").click();
  await clickAndType(page, page.getByTestId("entry-title"), e.title);
  await clickAndType(page, page.getByTestId("entry-username"), e.user);
  await clickAndType(page, page.getByTestId("entry-password"), e.pw);
  await page.getByTestId("save-entry").click();
  await expect(row(page, e.title)).toBeVisible();
  await expect(page.locator(".row.active")).toBeVisible();
}

/**
 * Plan point 11: one documented end-to-end acceptance run over operation, security,
 * data integrity and integration. Disposable local runtime only (existing local
 * Playwright configuration). Scope: the local one-process app; browser extension,
 * native desktop shell and screen reader are not part of it.
 */
test("acceptance: operation, security, data integrity and integration end to end", async ({ page, context }) => {
  test.setTimeout(900_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await reachUnlockedLocalApp(page);

  const countOf = async (id: string): Promise<number> =>
    Number(((await page.getByTestId(id).innerText()).match(/(\d+)\s*$/) ?? [])[1] ?? 0);
  const all0 = await countOf("nav-all");
  await page.getByTestId("nav-favorites").click();
  const fav0 = await page.locator(".list .row-main strong").count();
  await page.getByTestId("nav-all").click();

  // --- Operation: create, search, filter, sort, favorite, edit, copy, import ---------
  for (const e of ENTRIES) await add(page, e);
  const titles = page.locator(".list .row-main strong");
  await page.getByRole("searchbox").fill("amy");
  await expect(titles.filter({ hasText: /\.acc$/ })).toHaveCount(2);
  await page.getByRole("searchbox").fill("");
  await page.getByTestId("list-sort").selectOption("name");
  const sorted = (await titles.allTextContents()).filter((t) => /\.acc$/.test(t));
  expect(sorted).toEqual([...sorted].sort((a, b) => a.localeCompare(b)));
  await page.getByTestId("list-sort").selectOption("recent");

  await page.getByTestId("nav-all").click();
  await row(page, "beta.acc").locator("xpath=ancestor::div[contains(@class,'row')]").getByRole("button", { name: /Favorit|Favorite/ }).click();
  await page.getByTestId("nav-favorites").click();
  await expect(titles).toHaveCount(fav0 + 1);
  await expect(page.locator(".list")).toContainText("beta.acc");
  await page.getByTestId("nav-all").click();

  await row(page, "gamma.acc").click();
  await clickAndType(page, page.getByTestId("entry-title"), "gamma2.acc");
  await page.getByTestId("save-entry").click();
  await expect(row(page, "gamma2.acc")).toBeVisible();
  ENTRIES[2]!.title = "gamma2.acc";
  await page.getByTestId("copy-password").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(ENTRIES[2]!.pw);

  const csv = `title,username,password,url\n${IMPORTED.title},${IMPORTED.user},${IMPORTED.pw},https://delta.acc/\n`;
  await page.getByTestId("import-file").setInputFiles({ name: "d.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") });
  await expect(page.getByTestId("import-review")).not.toContainText(IMPORTED.pw);
  await page.getByTestId("confirm-import").click();
  await expect(row(page, IMPORTED.title)).toBeVisible();

  // delete -> trash -> restore
  await row(page, "alpha.acc").click();
  await page.getByRole("button", { name: /^(Löschen|Delete)$/ }).click();
  await expect(page.locator(".list").getByRole("button", { name: /alpha\.acc/ })).toHaveCount(0);
  await page.getByTestId("nav-trash").click();
  await expect(page.getByTestId("trash-list")).toContainText("alpha.acc");
  await page.locator("[data-testid^=trash-restore-]").first().click();
  await page.getByTestId("nav-all").click();
  await expect(row(page, "alpha.acc")).toBeVisible();

  // --- Security: secrets never in the list, export is ciphertext, lock wipes ----------
  const listHtml = await page.locator(".list").innerHTML();
  for (const s of ALL_SECRETS) expect(listHtml).not.toContain(s);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("manage-export").click()]);
  const exported = await readFile(await download.path(), "utf8");
  for (const s of ALL_SECRETS) expect(exported).not.toContain(s);
  for (const e of [...ENTRIES, IMPORTED]) expect(exported).not.toContain(e.title);

  await page.getByTestId("lock").click();
  await expectLocked(page);
  const lockedHtml = await page.content();
  for (const s of ALL_SECRETS) expect(lockedHtml).not.toContain(s);
  await unlockWithVaultPassword(page);

  // --- Data integrity: reload, unlock, every value is identical ------------------------
  await page.reload();
  await unlockWithVaultPassword(page);
  for (const e of [...ENTRIES, IMPORTED]) {
    await row(page, e.title).click();
    await expect(page.getByTestId("entry-title")).toHaveValue(e.title);
    await expect(page.getByTestId("entry-username")).toHaveValue(e.user);
    await expect(page.getByTestId("entry-password")).toHaveValue(e.pw);
    await expect(page.getByTestId("entry-password")).toHaveAttribute("type", "password");
  }
  await page.getByTestId("nav-favorites").click();
  await expect(titles).toHaveCount(fav0 + 1);
  await expect(page.locator(".list")).toContainText("beta.acc");
  await page.getByTestId("nav-all").click();
  expect(await countOf("nav-all")).toBe(all0 + 4);

  // --- Integration: settings, machine access stays blocked, language keeps data --------
  await page.getByTestId("manage-settings").click();
  await expect(page.getByTestId("settings-desktop")).toBeVisible();
  await page.getByTestId("language-en").click();
  await page.getByTestId("tab-access").click();
  await expect(page.locator("p[role=status]")).toContainText("Machine access is blocked");
  await page.getByTestId("language-de").click();
  await page.getByTestId("tab-entries").click();
  await expect(row(page, "beta.acc")).toBeVisible();
  for (const s of ALL_SECRETS) await expect(page.locator("body")).not.toContainText(s);
});
