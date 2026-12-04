import { useEffect, useState, type RefObject } from "react";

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

const INTERACTIVE = "button, a, input, select, textarea, summary, label, [role=button], [role=tab], [tabindex]";

/**
 * Tauri starts a window drag only when the pressed element itself carries data-tauri-drag-region.
 * The header also holds containers made by the shared product strip, so every non-interactive
 * element in it gets the attribute; buttons and their children never do (they stay clickable).
 */
export function useDragRegions(ref: RefObject<HTMLElement | null>, enabled: boolean, rescanKey: unknown): void {
  useEffect(() => {
    const root = ref.current;
    if (!enabled || !root) return;
    const mark = (): void => {
      root.setAttribute("data-tauri-drag-region", "");
      for (const el of Array.from(root.querySelectorAll("*"))) {
        if (el.closest(INTERACTIVE)) el.removeAttribute("data-tauri-drag-region");
        else el.setAttribute("data-tauri-drag-region", "");
      }
    };
    mark();
    const observer = new MutationObserver(mark);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [ref, enabled, rescanKey]);
}
