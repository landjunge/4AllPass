import { useEffect, useState } from "react";

/**
 * macOS Tauri window chrome (docs/ui-design-standard.md, "Desktop window").
 * Feature detection only: the overlay title bar exists only in the Tauri shell on macOS.
 * Browsers, Windows and Linux keep the plain header.
 */
export function isTauriMac(): boolean {
  if (typeof window === "undefined") return false;
  // Test hook: the window chrome can be forced without faking __TAURI_INTERNALS__, which would also
  // switch the API transport to the desktop sidecar. Cosmetic only; it grants no capability.
  if ((window as unknown as Record<string, unknown>).__FOURALLPASS_WINDOW_CHROME__ === "tauri-mac") return true;
  if (!("__TAURI_INTERNALS__" in window)) return false;
  const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform ?? "";
  return /mac/i.test(platform);
}

/** Layout budget in CSS px (family basis: left 176, centre >= 670, right 292, 12 px gaps, 2 x 24 px main padding). */
export const SHELL_NEED = { left: 176 + 670 + 12 + 48, both: 176 + 670 + 292 + 24 + 48 } as const;

export function useWindowWidth(): number {
  const [width, setWidth] = useState(() => (typeof window === "undefined" ? 1280 : window.innerWidth));
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return width;
}
