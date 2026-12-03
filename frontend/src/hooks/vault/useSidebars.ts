import { useCallback, useState } from "react";

export type SidebarState = { left: boolean; right: boolean };
const KEY = "4allpass.shell.sidebars";

function load(): SidebarState {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "null") as Partial<SidebarState> | null;
    return { left: raw?.left !== false, right: raw?.right !== false };
  } catch {
    return { left: true, right: true };
  }
}

/** Open/closed state of the two shell sides. Layout preference only; never vault data. */
export function useSidebars(): { open: SidebarState; toggle: (side: keyof SidebarState) => void } {
  const [open, setOpen] = useState<SidebarState>(load);
  const toggle = useCallback((side: keyof SidebarState) => {
    setOpen((current) => {
      const next = { ...current, [side]: !current[side] };
      try {
        globalThis.localStorage?.setItem(KEY, JSON.stringify(next));
      } catch {
        /* storage unavailable: keep the in-memory choice */
      }
      return next;
    });
  }, []);
  return { open, toggle };
}
