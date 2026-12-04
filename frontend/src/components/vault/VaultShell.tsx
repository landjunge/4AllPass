import { useRef, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useCopy } from "../../state/copy-mode.tsx";
import { SIDEBAR_SIZE, type Sidebar, type useSidebars } from "../../hooks/vault/useSidebars.ts";

export function VaultShell({
  toolbarHost,
  tabs,
  nav,
  detail,
  children,
  layout,
}: {
  toolbarHost: HTMLDivElement | null;
  tabs: ReactNode;
  nav: ReactNode;
  detail?: ReactNode;
  children: ReactNode;
  layout: ReturnType<typeof useSidebars>;
}): ReactNode {
  const { t } = useCopy();
  const toolbar = (
    <div className="desk-toolbar">
      <button
        type="button"
        className="shell-toggle"
        aria-expanded={layout.left}
        aria-controls="shell-left"
        data-testid="toggle-left"
        onClick={() => layout.toggle("left")}
        aria-label={layout.left
          ? t({ de: "Navigation ausblenden", en: "Hide navigation" })
          : t({ de: "Navigation einblenden", en: "Show navigation" })}
        title={t({ de: "Navigation", en: "Navigation" })}
      >
        <span className="shell-panel-icon" aria-hidden="true" />
      </button>
      {tabs}
      {detail != null ? (
        <button
          type="button"
          className="shell-toggle"
          aria-expanded={layout.right}
          aria-controls="shell-right"
          data-testid="toggle-right"
          onClick={() => layout.toggle("right")}
          aria-label={layout.right
            ? t({ de: "Details ausblenden", en: "Hide details" })
            : t({ de: "Details einblenden", en: "Show details" })}
          title={t({ de: "Details", en: "Details" })}
        >
          <span className="shell-panel-icon shell-panel-icon-right" aria-hidden="true" />
        </button>
      ) : <span aria-hidden="true" />}
    </div>
  );
  const splitRight = layout.right && !layout.rightInline;
  const styles = {
    "--shell-left-width": `${layout.leftWidth}px`,
    "--shell-right-width": `${layout.rightWidth}px`,
  } as CSSProperties;

  return (
    <>
      {toolbarHost ? createPortal(toolbar, toolbarHost) : toolbar}
      <div
        className={detail != null ? "vault-shell vault-desk" : "vault-shell"}
        data-left={layout.left ? "open" : "closed"}
        data-right={splitRight ? "open" : layout.rightInline ? "inline" : detail != null ? "closed" : "none"}
        style={styles}
      >
        <aside id="shell-left" className="shell-side shell-left" hidden={!layout.left}>
          {nav}
        </aside>
        {layout.left && !layout.compact ? (
          <SidebarDivider side="left" width={layout.leftWidth} max={layout.leftMax} resize={layout.resize} />
        ) : null}
        <div className="shell-center">{children}</div>
        {splitRight ? (
          <SidebarDivider side="right" width={layout.rightWidth} max={layout.rightMax} resize={layout.resize} />
        ) : null}
        {detail != null ? (
          <div id="shell-right" className="shell-side shell-right" hidden={!layout.right}>
            {detail}
          </div>
        ) : null}
      </div>
    </>
  );
}

function SidebarDivider({ side, width, max, resize }: {
  side: Sidebar;
  width: number;
  max: number;
  resize: (side: Sidebar, width: number) => void;
}): ReactNode {
  const { t } = useCopy();
  const drag = useRef<{ start: number; width: number } | null>(null);
  const { min } = SIDEBAR_SIZE[side];
  const direction = side === "left" ? 1 : -1;
  return (
    <div
      className={`shell-divider shell-divider-${side}`}
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={side === "left"
        ? t({ de: "Breite der Navigation", en: "Navigation width" })
        : t({ de: "Breite der Details", en: "Details width" })}
      aria-controls={`shell-${side}`}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      data-testid={`resize-${side}`}
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        drag.current = { start: event.clientX, width };
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (drag.current && event.currentTarget.hasPointerCapture(event.pointerId)) {
          resize(side, drag.current.width + (event.clientX - drag.current.start) * direction);
        }
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onKeyDown={(event) => {
        const options: Record<string, number> = {
          ArrowLeft: width - 10 * direction,
          ArrowRight: width + 10 * direction,
          Home: min,
          End: max,
        };
        const next = options[event.key];
        if (next === undefined) return;
        event.preventDefault();
        resize(side, next);
      }}
    />
  );
}
