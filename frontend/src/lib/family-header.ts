/**
 * AP host wrapper for the shared five-product appbar (module 1.2.2, Franklin).
 *
 * Loads the raw ES module from the pinned public bundle (`/networkpunkt/…`) and
 * binds only the host-specific hooks:
 * - `readSelf` uses the shared observation vocabulary. Stable local lock
 *   states confirm this surface; transitions stay unknown. The header's
 *   readSelf contract carries no scoped vault proof, so it never pulses as
 *   an unlocked vault. The existing vault UI retains the actual lock status.
 * - `openTarget` forwards only the catalog id to the native `family_switch`
 *   command; in a browser/PWA it reports `missing`. No URL, pid or argv crosses
 *   this boundary from the web.
 */
import { familySwitch, type FamilySwitchOutcome, type FamilySwitchResult } from "../modules/desktop-adapter/index.ts";
import type { Line } from "./copy-mode.ts";
import { isTauriShell } from "./webauthnCapabilities.ts";

export interface ProductHeaderApi {
  bar: unknown;
  refresh(): void;
  setLocale(locale: string): void;
  destroy(): void;
}

interface ProductHeaderModule {
  mountProductHeader(
    element: HTMLElement,
    options: {
      selfId: string;
      locale?: string;
      readSelf?: (arg: { signal: AbortSignal }) => Promise<{ state: string; version?: string }>;
      openTarget?: (appId: string) => Promise<FamilySwitchOutcome>;
    },
  ): ProductHeaderApi;
}

export function mapLockState(lockState: string): "confirmed" | "unknown" {
  if (lockState === "UNLOCKED" || lockState === "LOCKED") return "confirmed";
  return "unknown";
}

async function switchProduct(id: string): Promise<FamilySwitchResult> {
  return isTauriShell() ? familySwitch(id) : "missing";
}

const notices = {
  failed: {
    de: "Der Wechsel ist fehlgeschlagen. Prüfe, ob die App verfügbar ist.",
    en: "The switch failed. Check whether the app is available.",
  },
  missing: {
    de: "Kein Produktziel eingerichtet. Öffne die App über ihren Starter.",
    en: "No product target configured. Open the app using its launcher.",
  },
  uncertain: {
    de: "Der Wechsel wurde nicht bestätigt. Prüfe das App-Fenster, ohne die App erneut zu starten.",
    en: "The switch was not confirmed. Check the app window without launching it again.",
  },
  "permission-required": {
    de: "Für den Fensterwechsel fehlen KiraBridge die macOS-Bedienungshilfen.",
    en: "KiraBridge needs macOS Accessibility permission to switch windows.",
  },
  ambiguous: {
    de: "Mehrere Instanzen dieser App laufen. Wähle das gewünschte Fenster im Dock.",
    en: "Multiple instances of this app are running. Select the intended window in the Dock.",
  },
  "bring-to-front": {
    de: "Bringe 4AllPass nach vorn und wähle das Ziel erneut.",
    en: "Bring 4AllPass to the front and select the target again.",
  },
} satisfies Record<Exclude<FamilySwitchResult, "opened" | "focused">, Line>;

function sharedOutcome(result: FamilySwitchResult): FamilySwitchOutcome {
  return result === "permission-required" || result === "bring-to-front" || result === "ambiguous" ? "failed" : result;
}

// Shared by the mounted icons, the KirOS icon and the product names.
export function createFamilyOpener(
  report: (notice: Line | null) => void,
  dispatch = switchProduct,
  focusWorkspace: () => void = () => {},
) {
  let latest = 0;
  const pending = new Map<string, Promise<FamilySwitchOutcome>>();
  return (id: string): Promise<FamilySwitchOutcome> => {
    if (id === "4allpass") {
      latest++;
      report(null);
      focusWorkspace();
      return Promise.resolve("focused");
    }
    const existing = pending.get(id);
    if (existing) return existing;
    const request = ++latest;
    report(null);
    const result = Promise.resolve().then(() => dispatch(id)).catch(() => "uncertain" as const);
    const receipt = result.then((outcome) => {
      if (request === latest && outcome !== "opened" && outcome !== "focused") report(notices[outcome]);
      return sharedOutcome(outcome);
    }).finally(() => pending.delete(id));
    pending.set(id, receipt);
    return receipt;
  };
}

export async function mountFamilyHeader(
  element: HTMLElement,
  options: { locale: string; lockState: () => string; openTarget?: (id: string) => Promise<FamilySwitchOutcome> },
): Promise<ProductHeaderApi> {
  // Raw ES module served from public/networkpunkt, intentionally not bundled.
  const specifier = new URL("/networkpunkt/networkpunkt-product-header.js", document.baseURI).href;
  const mod = (await import(/* @vite-ignore */ specifier)) as ProductHeaderModule;
  return mod.mountProductHeader(element, {
    selfId: "4allpass",
    locale: options.locale,
    readSelf: async () => ({ state: mapLockState(options.lockState()) }),
    openTarget: options.openTarget ?? (async (id) => sharedOutcome(await switchProduct(id))),
  });
}
