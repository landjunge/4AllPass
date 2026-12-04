import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

function project(side: "links" | "rechts", campaign: string, version: string) {
  return {
    app: "4allpass", seite: side, kampagne: campaign, version, format: 1,
    dauer_ms: 6000, medien: {}, ebenen: [{ typ: "text", text: campaign }, null, null],
  };
}

function zippedProject(side: "links" | "rechts", campaign: string): Buffer {
  return execFileSync("python3", ["-c", [
    "import io, sys, zipfile",
    "output = io.BytesIO()",
    "with zipfile.ZipFile(output, 'w', compression=zipfile.ZIP_STORED) as archive:",
    "    archive.writestr('projekt.json', sys.stdin.buffer.read())",
    "sys.stdout.buffer.write(output.getvalue())",
  ].join("\n")], { input: JSON.stringify(project(side, campaign, "1")) });
}

test("the existing unlocked vault hosts independent Showboxes", async ({ page }) => {
  const requestAuth: Array<[string | null, string | null]> = [];
  const masterPassword = "fixture-master-password-example";
  const email = `showbox_${randomUUID()}@example.com`;
  await page.route("**/api/showbox/v1/4allpass/**", async route => {
    const { authorization, cookie } = await route.request().allHeaders();
    requestAuth.push([authorization ?? null, cookie ?? null]);
    const side = route.request().url().includes("/links/") ? "links" : "rechts";
    const manifest = JSON.stringify(project(side, `hilfe-${side}`, "1"));
    const pointer = {
      app: "4allpass", seite: side, kampagne: `hilfe-${side}`, version: "1", veroeffentlichung: 1,
      paket: `pakete/hilfe-${side}/1/`, sha256: createHash("sha256").update(manifest).digest("hex"),
    };
    if (route.request().url().endsWith("current.json")) await route.fulfill({ json: pointer });
    else await route.fulfill({ body: manifest, contentType: "application/json" });
  });

  await page.goto("/");
  await expect(page.getByRole("tab", { name: /Showbox/ })).toHaveCount(0);
  expect(requestAuth).toHaveLength(0);
  await page.getByRole("button", { name: "Need an account?" }).click();
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Account password").fill("fixture-account-password-example");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByTestId("account-email")).toHaveText(email);
  await page.getByLabel("Master password").fill(masterPassword);
  await page.getByLabel("Repeat").fill(masterPassword);
  await page.getByLabel("Argon2id profile").selectOption("mobile_safe");
  await page.getByRole("button", { name: "Create vault" }).click();
  await page.getByRole("checkbox", { name: "I stored this offline." }).check();
  await page.getByTestId("dismiss-kit").click();
  await expect(page.getByTestId("lock-state")).toHaveText("UNLOCKED");
  await page.getByTestId("new-entry").click();
  await page.getByTestId("entry-title").fill("Fixture vault entry");
  await page.getByTestId("entry-password").fill("fixture-entry-value");
  await page.getByTestId("save-entry").click();
  await expect(page.getByTestId("revision")).toContainText("revision 2");

  for (const [side, name] of [["links", /Showbox links|Showbox left/], ["rechts", /Showbox rechts|Showbox right/]] as const) {
    const tab = page.getByRole("tab", { name });
    await tab.click();
    const player = page.locator(`[data-showbox-seite=${side}]`);
    await expect(player).toHaveAttribute("data-showbox-campaign", `hilfe-${side}`);
    await expect(player.getByRole("button")).toHaveCount(4);
    expect(await player.locator(".showbox-icon").first().evaluate(icon => {
      const { width, height } = icon.getBoundingClientRect();
      return [width, height];
    })).toEqual([5, 5]);
  }

  const left = page.locator(".columns .list");
  const leftPlayer = page.locator("[data-showbox-seite=links]");
  const rightPlayer = page.locator("[data-showbox-seite=rechts]");
  await left.locator(".vault-showbox-preferences summary").click();
  await left.locator('input[type="file"]').setInputFiles({
    name: "help.zip", mimeType: "application/zip", buffer: zippedProject("links", "fixture-zip"),
  });
  await expect(leftPlayer).toHaveAttribute("data-showbox-campaign", "fixture-zip");
  await expect(rightPlayer).toHaveAttribute("data-showbox-campaign", "hilfe-rechts");
  await left.getByRole("combobox").selectOption("");
  await expect(leftPlayer).toHaveAttribute("data-showbox-campaign", "hilfe-links");
  await left.locator(".vault-showbox-toggle input").uncheck();
  await expect(leftPlayer).toHaveCount(0);
  await expect(rightPlayer).toBeVisible();
  await expect(page.getByRole("button", { name: "Fixture vault entry" })).toBeVisible();
  expect(requestAuth.length).toBeGreaterThanOrEqual(4);
  expect(requestAuth.every(([authorization, cookie]) => !authorization && !cookie)).toBe(true);
  await page.getByTestId("lock").click();
  await expect(page.getByTestId("lock-state")).toHaveText("LOCKED");
  await expect(page.locator(".showbox")).toHaveCount(0);
});
