import { useState, useSyncExternalStore } from "react";

export type Sidebar = "left" | "right";
type SidebarState = { left: boolean; right: boolean; leftWidth: number; rightWidth: number };
const KEY = "4allpass.shell.sidebars";
const CENTER_MIN = 670;
const DIVIDER = 8;
export const SIDEBAR_SIZE = {
  left: { min: 176, max: 220, initial: 180, width: "leftWidth" },
  right: { min: 292, max: 370, initial: 300, width: "rightWidth" },
} as const;

function load(): SidebarState {
  let raw: Partial<SidebarState> | null = null;
  try {
    raw = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "null");
  } catch {
    // Use defaults when local storage is unavailable or malformed.
  }
  return {
    left: raw?.left !== false,
    right: raw?.right !== false,
    leftWidth: readWidth("left", raw?.leftWidth),
    rightWidth: readWidth("right", raw?.rightWidth),
  };
}

function readWidth(side: Sidebar, width: number | undefined): number {
  const { min, max, initial } = SIDEBAR_SIZE[side];
  return typeof width === "number" && Number.isFinite(width) && width >= min && width <= max
    ? Math.round(width)
    : initial;
}

function subscribeToWidth(callback: () => void): () => void {
  window.addEventListener("resize", callback);
  return () => window.removeEventListener("resize", callback);
}

function viewportWidth(): number {
  return document.documentElement.clientWidth;
}

/** Keeps intentional panel preferences independent from the current window size. */
export function useSidebars(hasDetail: boolean) {
  const [preferences, setPreferences] = useState(load);
  const [detailRequested, setDetailRequested] = useState(false);
  const width = useSyncExternalStore(subscribeToWidth, viewportWidth);
  const compact = width < CENTER_MIN + SIDEBAR_SIZE.left.min + DIVIDER;
  const room = width - CENTER_MIN;
  const left = preferences.left;
  const rightFits = room >= SIDEBAR_SIZE.right.min + DIVIDER + (left ? SIDEBAR_SIZE.left.min + DIVIDER : 0);
  const right = hasDetail && (detailRequested || (preferences.right && (rightFits || compact)));
  const rightInline = right && (!rightFits || compact);
  const leftRoom = room - DIVIDER - (right && !rightInline ? SIDEBAR_SIZE.right.min + DIVIDER : 0);
  const leftWidth = compact ? preferences.leftWidth : Math.min(preferences.leftWidth, leftRoom);
  const rightRoom = room - DIVIDER - (left ? leftWidth + DIVIDER : 0);
  const rightMax = rightInline || !right ? SIDEBAR_SIZE.right.max : Math.min(SIDEBAR_SIZE.right.max, rightRoom);
  const rightWidth = Math.min(preferences.rightWidth, rightMax);
  const leftResizeRoom = room - DIVIDER - (right && !rightInline ? rightWidth + DIVIDER : 0);
  const leftMax = compact ? SIDEBAR_SIZE.left.max : Math.min(SIDEBAR_SIZE.left.max, leftResizeRoom);

  function update(patch: Partial<SidebarState>): void {
    const next = { ...preferences, ...patch };
    setPreferences(next);
    try {
      globalThis.localStorage?.setItem(KEY, JSON.stringify(next));
    } catch {
      // The in-memory choice still applies.
    }
  }

  function toggle(side: Sidebar): void {
    if (side === "left") {
      update({ left: !left });
    } else {
      update({ right: !right });
      setDetailRequested(!right);
    }
  }

  function resize(side: Sidebar, next: number): void {
    const max = side === "left" ? leftMax : rightMax;
    const { min, width: key } = SIDEBAR_SIZE[side];
    update({ [key]: Math.round(Math.max(min, Math.min(next, max))) });
  }

  return {
    compact, left, right, rightInline, leftWidth, rightWidth, leftMax, rightMax,
    toggle, resize, setDetailRequested,
  };
}
