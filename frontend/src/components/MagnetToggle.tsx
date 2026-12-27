import { useEffect, useState, type ReactNode } from "react";
import { useCopy } from "../state/copy-mode.tsx";
import { magnetState, magnetToggle } from "../modules/desktop-adapter/index.ts";

/**
 * Magnet mode (shared family window frame). It sits in the header's utility group, beside the language
 * switch, never over other controls. Null state means: not the packaged app, so nothing is shown.
 * Work plan 7bb627e45ec3, design d08b73529010.
 */
export function MagnetToggle(): ReactNode {
  const { lang } = useCopy();
  const [magnet, setMagnet] = useState<boolean | null>(null);
  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    let active = true;
    let unlisten: (() => void) | undefined;
    void import("@tauri-apps/api/event").then(async ({ listen }) => {
      const stop = await listen<boolean>("magnet-state", ({ payload }) => {
        if (active) setMagnet(payload);
      });
      if (active) unlisten = stop;
      else stop();
    }).catch(() => undefined);
    void magnetState().then(value => { if (active) setMagnet(value); });
    return () => { active = false; unlisten?.(); };
  }, []);
  if (magnet === null) return null;
  const label = lang === "en"
    ? (magnet ? "Magnet on: family windows move together" : "Magnet off: this window moves alone")
    : (magnet ? "Magnet an: Fenster der Familie bewegen sich gemeinsam" : "Magnet aus: dieses Fenster bewegt sich allein");
  return (
    <button type="button" className="family-magnet-toggle" aria-pressed={magnet} title={label} aria-label={label}
      onClick={() => void magnetToggle().then((next) => next !== null && setMagnet(next))}>
      <svg viewBox="-0.5 -0.5 18 18" width="18" height="18" aria-hidden="true">
        <path d="M4 10.5V6.5C4 .5 13 .5 13 6.5V10.5M4 13.1V15M13 13.1V15" fill="none" stroke="currentColor"
          strokeWidth="2" strokeLinecap="round" />
      </svg>
    </button>
  );
}
