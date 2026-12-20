import { createPortal } from "react-dom";
import { useEffect, useState, type ReactNode } from "react";
import { useCopy } from "../state/copy-mode.tsx";
import { VaultShowbox } from "./vault/VaultShowbox.tsx";

export type PanelSide = "links" | "rechts";
const sides: PanelSide[] = ["links", "rechts"];

function saved(side: PanelSide) {
  try { return localStorage.getItem("4allpass.sidebar." + side) !== "false"; }
  catch { return true; }
}

/** Mirrors FamilyLayout.sidePanelWidth + divider and FamilyLayout.mainMin. */
export function FamilyPanels({ desktop, host, children }: { desktop: boolean; host: HTMLDivElement | null; children: ReactNode }): ReactNode {
  const { t } = useCopy();
  const [width, setWidth] = useState(window.innerWidth);
  const [wanted, setWanted] = useState(() => ({ links: saved("links"), rechts: saved("rechts") }));
  useEffect(() => {
    if (!desktop) return;
    const resize = () => setWidth(window.innerWidth);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [desktop]);
  if (!desktop) return children;

  const left = wanted.links && width >= 963;
  const right = wanted.rechts && width >= (left ? 1256 : 963);
  const visible = { links: left, rechts: right };
  const labels = {
    links: t({de: "Showbox links", en: "Left Showbox"}),
    rechts: t({de: "Showbox rechts", en: "Right Showbox"}),
  };
  function toggle(side: PanelSide) {
    const next = { ...wanted, [side]: !visible[side] };
    if (next[side] && width < 1256) next[side === "links" ? "rechts" : "links"] = false;
    setWanted(next);
    try { for (const key of sides) localStorage.setItem("4allpass.sidebar." + key, String(next[key])); }
    catch { /* The preference remains usable in this window. */ }
  }
  function panel(side: PanelSide) {
    return <aside id={"family-" + side} className="family-side" aria-label={labels[side]} hidden={!visible[side]}>
      {visible[side] ? <VaultShowbox side={side} /> : null}
    </aside>;
  }
  return (
    <div className="family-split">
      {panel("links")}
      <div className="family-center">
        {host ? createPortal(<div className="family-panel-buttons" data-tauri-drag-region>
          {sides.map(side => (
            <button type="button" className="secondary" key={side}
              disabled={width < 963} aria-expanded={visible[side]} aria-controls={"family-" + side}
              title={width < 963 ? t({de: "Fenster für eine Seitenleiste verbreitern", en: "Widen the window for a sidebar"}) : labels[side]}
              onClick={() => toggle(side)}>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor">
                <rect x="1.5" y="2.5" width="13" height="11" rx="2" />
                <path d={side === "links" ? "M6 3v10" : "M10 3v10"} />
              </svg>
              {labels[side]}
            </button>
          ))}
        </div>, host) : null}
        {children}
      </div>
      {panel("rechts")}
    </div>
  );
}
