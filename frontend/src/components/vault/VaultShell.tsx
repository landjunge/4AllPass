import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useCopy } from "../../state/copy-mode.tsx";
import { useSidebars } from "../../hooks/vault/useSidebars.ts";
import { SHELL_NEED, isTauriMac, useWindowWidth } from "../../lib/desktop-window.ts";

/**
 * Three-part desktop shell: collapsible left navigation, central work area, collapsible
 * right detail. The center always keeps priority; a collapsed side leaves the layout.
 */
export function VaultShell({
  nav,
  detail,
  children,
}: {
  nav: ReactNode;
  detail?: ReactNode;
  children: ReactNode;
}): ReactNode {
  const { t } = useCopy();
  const { open, toggle } = useSidebars();
  const tauriMac = isTauriMac();
  const width = useWindowWidth();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setSlot(tauriMac ? document.getElementById("toolbar-slot") : null);
  }, [tauriMac]);
  // Tauri macOS only: like the KiraBridge toolbar, a side that does not fit leaves the layout
  // (the right one first) and its toggle says so. The centre keeps priority.
  const hasDetail = detail != null;
  const rightFits = !tauriMac || width >= SHELL_NEED.both;
  const leftFits = !tauriMac || width >= SHELL_NEED.left;
  const leftOpen = open.left && leftFits;
  const rightOpen = open.right && hasDetail && rightFits;
  const leftNarrow = open.left && !leftFits;
  const rightNarrow = hasDetail && open.right && !rightFits;
  const narrowHint = (what: { de: string; en: string }) => t(what);
  const toggles = (
    <>
      <button
        type="button"
        className="shell-toggle"
        aria-expanded={leftOpen}
        aria-controls="shell-left"
        aria-disabled={leftNarrow || undefined}
        data-testid="toggle-left"
        title={leftNarrow ? narrowHint({ de: "Navigation braucht ein breiteres Fenster", en: "Navigation needs a wider window" }) : undefined}
        onClick={() => (leftNarrow ? undefined : toggle("left"))}
      >
        {leftOpen
          ? t({ de: "Navigation ausblenden", en: "Hide navigation" })
          : t({ de: "Navigation einblenden", en: "Show navigation" })}
      </button>
      {hasDetail ? (
        <button
          type="button"
          className="shell-toggle"
          aria-expanded={rightOpen}
          aria-controls="shell-right"
          aria-disabled={rightNarrow || undefined}
          data-testid="toggle-right"
          title={rightNarrow ? narrowHint({ de: "Details brauchen ein breiteres Fenster", en: "Details need a wider window" }) : undefined}
          onClick={() => (rightNarrow ? undefined : toggle("right"))}
        >
          {rightOpen
            ? t({ de: "Details ausblenden", en: "Hide details" })
            : t({ de: "Details einblenden", en: "Show details" })}
        </button>
      ) : null}
      {tauriMac && (leftNarrow || rightNarrow) ? (
        <span className="toolbar-hint muted small" role="status" data-testid="toolbar-narrow">
          {rightNarrow && !leftNarrow
            ? t({ de: "Details brauchen ein breiteres Fenster", en: "Details need a wider window" })
            : t({ de: "Navigation braucht ein breiteres Fenster", en: "Navigation needs a wider window" })}
        </span>
      ) : null}
    </>
  );
  return (
    <div className="vault-shell-wrap">
      {slot ? (
        createPortal(toggles, slot)
      ) : (
        <div className="shell-toolbar">{toggles}</div>
      )}
      <div
        className={detail != null ? "vault-shell vault-desk" : "vault-shell"}
        data-left={leftOpen ? "open" : "closed"}
        data-right={rightOpen ? "open" : detail != null ? "closed" : "none"}
      >
        <aside id="shell-left" className="shell-side shell-left" hidden={!leftOpen}>
          {nav}
        </aside>
        <div className="shell-center">{children}</div>
        {detail != null ? (
          <div id="shell-right" className="shell-right" hidden={!rightOpen}>
            {detail}
          </div>
        ) : null}
      </div>
    </div>
  );
}
