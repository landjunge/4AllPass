import { test, expect } from "@playwright/test";

test("account vault cards keep unlock and copy scoped to the selected source", async ({page, baseURL}) => {
  if (!baseURL?.startsWith("http://127.0.0.1:")) throw Error("Disposable local sidecar only");
  // Exercise the account UI instead of the browser's automatic local session.
  await page.route("**/health", async route => {
    const response = await route.fetch();
    await route.fulfill({response, json: {...await response.json(), profile:"test"}});
  });
  await page.goto("/");
  const id = (name:string) => page.getByTestId(name);
  await page.locator("input[type=email]").fill("cards-" + Date.now() + "@example.com");
  await page.locator("input[type=password]").fill("Test-Account-Only-2745!");
  await id("auth-submit").click();
  async function create(n:number) {
    const pass = "Test-Vault-Only-49264!" + n;
    await id("vault-password").fill(pass);
    await id("vault-password-repeat").fill(pass);
    await id("create-vault").click();
    await id("confirm-kit-stored").check();
    await id("dismiss-kit").click();
    await expect(id("lock-state")).toHaveText("UNLOCKED");
    if (await id("onboarding-skip").isVisible()) await id("onboarding-skip").click();
    await expect(id("pull-local-banner")).toHaveCount(0);
    return pass;
  }
  const first = await create(1);
  const badge = page.locator(".vault-badge");
  const name = await badge.innerText();
  await id("lock").click();
  await page.getByRole("button",{name:/Neuer Tresor|New vault/i}).click();
  await create(2);
  await expect(badge).not.toHaveText(name);
  await page.locator("#fourallpass-section-settings").click();
  await page.getByRole("button",{name:/Allgemein|General/}).click();
  await page.locator(".vault-transfer summary").click();
  await expect(page.locator(".vault-transfer option")).toHaveText(name);
  await id("pull-local-password").fill("dummy");
  await page.locator(".vault-transfer summary").click();
  await expect(id("pull-local-password")).toHaveValue("");
  await id("lock").click();
  await expect(page.locator(".vault-choice")).toHaveCount(2);
  await id("master-password").fill("dummy");
  await page.locator(".vault-choice").filter({hasText:name}).click();
  await expect(id("master-password")).toHaveValue("");
  await id("master-password").fill(first);
  await id("unlock-submit").click();
  await expect(badge).toHaveText(name);
});
