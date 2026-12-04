import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, expect, chromium } from "@playwright/test";
import { POPUP_SETTINGS_KEY, popupSettingsForStore } from "../../../extension/src/popup-settings.ts";
import { VAULT_PASSWORD, addEntryWithMouse } from "../live/actions.ts";
import { ensureLocalVault } from "./vault.ts";

const DIST = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../extension/dist/chromium",
);
const ORIGIN = new URL(`http://127.0.0.1:${Number(process.env.E2E_AUTOFILL_PORT ?? "8794")}`).origin;

type ExtensionStorage = { chrome: { storage: { local: { set(items: Record<string, unknown>): Promise<void> } } } };

async function launchExtension() {
  const context = await chromium.launchPersistentContext("", {
    headless: false,
    args: [
      `--disable-extensions-except=${DIST}`,
      `--load-extension=${DIST}`,
      "--enable-unsafe-extension-debugging",
    ],
  });
  try {
    await context.route(/^https?:\/\//, (route) =>
      new URL(route.request().url()).origin === ORIGIN ? route.continue() : route.abort());
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    // The popup reads the saved origin and checks its account status on startup.
    // Seed this disposable profile before the popup can reach the desktop origin.
    await worker.evaluate(async (settings) => {
      await (globalThis as typeof globalThis & ExtensionStorage).chrome.storage.local.set(settings);
    }, { [POPUP_SETTINGS_KEY]: popupSettingsForStore(ORIGIN, "") });
    const extensionId = new URL(worker.url()).host;
    return { context, extensionId };
  } catch (error) {
    await context.close();
    throw error;
  }
}

async function unlockAndFill(
  context: Awaited<ReturnType<typeof launchExtension>>["context"],
  extensionId: string,
  loginUrl: string,
  field: { user: string; pass: string; userSel: string; passSel: string; pickTitle?: string },
) {
  const popup = await context.newPage();
  await popup.bringToFront();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  // Visible proof for a human watching: this must read "Gesperrt/Locked"
  // before we ever touch the vault password field.
  await expect(popup.locator("#status")).toContainText("Gesperrt", { timeout: 10_000 });
  await popup.waitForTimeout(400);
  await expect(popup.locator("#api")).toHaveValue(ORIGIN);
  await popup.locator("#vault").fill(VAULT_PASSWORD);
  await popup.locator("#unlock-btn").click();
  await expect(popup.locator("#status")).toContainText("Unlocked", { timeout: 60_000 });
  // Hold the unlocked popup on screen before the next tab covers it, so a
  // human watching can actually see the locked → unlocked transition.
  await popup.waitForTimeout(600);

  const login = await context.newPage();
  await login.goto(loginUrl);
  await expect(login.locator(field.userSel)).toBeVisible();

  await login.bringToFront();
  await popup.bringToFront();
  await popup.locator("#fill").click();
  if (field.pickTitle) {
    const pick = popup.locator("#picks button").filter({ hasText: field.pickTitle });
    await pick.click({ timeout: 8_000 }).catch(() => undefined);
  }
  await expect(login.locator(field.userSel)).toHaveValue(field.user);
  await expect(login.locator(field.passSel)).toHaveValue(field.pass);
  return login;
}

test("local vault password unlocks the extension and fills the demo login", async () => {
  const { context, extensionId } = await launchExtension();
  try {
    const page = await context.newPage();
    await ensureLocalVault(page, ORIGIN);
    await addEntryWithMouse(page, {
      title: "Demo login",
      username: "ada@example.com",
      password: "s3cret-autofill",
      url: `${ORIGIN}/test-login.html`,
    });
    const login = await unlockAndFill(context, extensionId, `${ORIGIN}/test-login.html`, {
      user: "ada@example.com",
      pass: "s3cret-autofill",
      userSel: "#username",
      passSel: "#password",
    });
    await expect(login.locator("#trap-opacity")).toHaveValue("");
    await expect(login.locator("#trap-tiny")).toHaveValue("");
    await expect(login.locator("#trap-aria")).toHaveValue("");
    await expect(login.locator("#trap-dialog-user")).toHaveValue("");
    await expect(login.locator("#trap-inert")).toHaveValue("");
    await expect(login.locator("#given")).toHaveValue("");
    await expect(login.locator("#new-pass")).toHaveValue("");
  } finally {
    await context.close();
  }
});

test("local vault fills a GitHub-shaped login in one click", async () => {
  const { context, extensionId } = await launchExtension();
  try {
    const page = await context.newPage();
    await ensureLocalVault(page, ORIGIN);
    await addEntryWithMouse(page, {
      title: "GitHub",
      username: "ada@example.com",
      password: "s3cret-github-42",
      url: `${ORIGIN}/test-login-github.html`,
    });
    const login = await unlockAndFill(context, extensionId, `${ORIGIN}/test-login-github.html`, {
      user: "ada@example.com",
      pass: "s3cret-github-42",
      userSel: "#login_field",
      passSel: "#password",
      pickTitle: "GitHub",
    });
    await expect(login.locator('input[name="required_field_test"]')).toHaveValue("");
  } finally {
    await context.close();
  }
});

test("assist fills the weak username only after an explicit click", async () => {
  const { context, extensionId } = await launchExtension();
  try {
    const page = await context.newPage();
    await ensureLocalVault(page, ORIGIN);
    await addEntryWithMouse(page, {
      title: "Assist login",
      username: "ada@example.com",
      password: "s3cret-assist",
      url: `${ORIGIN}/test-login-assist.html`,
    });

    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect(popup.locator("#api")).toHaveValue(ORIGIN);
    await popup.locator("#vault").fill(VAULT_PASSWORD);
    await popup.locator("#unlock-btn").click();
    await expect(popup.locator("#status")).toContainText("Unlocked", { timeout: 60_000 });

    const login = await context.newPage();
    await login.goto(`${ORIGIN}/test-login-assist.html`);
    await login.bringToFront();
    await popup.bringToFront();
    await popup.locator("#fill").click();
    await popup.locator("#picks button").filter({ hasText: "Assist login" }).click({ timeout: 8_000 }).catch(() => undefined);
    await expect(login.locator("#password")).toHaveValue("s3cret-assist");
    await expect(login.locator("#q")).toHaveValue("");
    await expect(popup.locator("#assist")).toBeVisible();
    await popup.locator("#assist").click();
    await expect(login.locator("#q")).toHaveValue("ada@example.com");
  } finally {
    await context.close();
  }
});
