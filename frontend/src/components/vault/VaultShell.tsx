import type { ReactNode } from "react";
import { useCopy } from "../../state/copy-mode.tsx";
import { useSidebars } from "../../hooks/vault/useSidebars.ts";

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
  const leftOpen = open.left;
  const rightOpen = open.right && detail != null;
  return (
    <div className="vault-shell-wrap">
      <div className="shell-toolbar">
        <button
          type="button"
          className="shell-toggle"
          aria-expanded={leftOpen}
          aria-controls="shell-left"
          data-testid="toggle-left"
          onClick={() => toggle("left")}
        >
          {leftOpen
            ? t({ de: "Navigation ausblenden", en: "Hide navigation" })
            : t({ de: "Navigation einblenden", en: "Show navigation" })}
        </button>
        {detail != null ? (
          <button
            type="button"
            className="shell-toggle"
            aria-expanded={rightOpen}
            aria-controls="shell-right"
            data-testid="toggle-right"
            onClick={() => toggle("right")}
          >
            {rightOpen
              ? t({ de: "Details ausblenden", en: "Hide details" })
              : t({ de: "Details einblenden", en: "Show details" })}
          </button>
        ) : null}
      </div>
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
