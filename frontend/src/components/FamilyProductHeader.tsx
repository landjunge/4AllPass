import { useEffect, useRef, useState, type ReactNode } from "react";
import { useApp } from "../state/app-state.tsx";
import { useCopy } from "../state/copy-mode.tsx";
import { createFamilyOpener, mountFamilyHeader, type ProductHeaderApi } from "../lib/family-header.ts";
import type { Line } from "../lib/copy-mode.ts";
import { FAMILY_NAMES } from "../lib/family-names.ts";

/**
 * Centered five-product appbar for the desktop header. Purely presentational:
 * mount the shared renderer; status is the vault lock state, and opening a
 * product goes through the native family_switch command (catalog id only).
 */
export function FamilyProductHeader(): ReactNode {
  const { lockState } = useApp();
  const { lang } = useCopy();
  const [notice, setNotice] = useState<Line | null>(null);
  const [open] = useState(() => createFamilyOpener(setNotice, undefined, () => {
    document.getElementById("fourallpass-workspace")?.focus();
  }));
  const ref = useRef<HTMLDivElement>(null);
  const apiRef = useRef<ProductHeaderApi | null>(null);
  const lockRef = useRef(lockState);
  lockRef.current = lockState;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let cancelled = false;
    void mountFamilyHeader(element, { locale: lang, lockState: () => lockRef.current, openTarget: open }).then(
      (api) => {
        if (cancelled) api.destroy();
        else apiRef.current = api;
      },
    );
    return () => {
      cancelled = true;
      apiRef.current?.destroy();
      apiRef.current = null;
    };
    // Mount once; locale changes are applied via setLocale below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    apiRef.current?.setLocale(lang);
  }, [lang]);

  return (
    <div className="family-header-block">
      <div className="family-icons">
        <div className="family-product-header" ref={ref} aria-label={lang === "en" ? "Family products" : "Produkte der Familie"} />
        <button type="button" className="family-kiros-icon" aria-label="KirOS" onClick={() => void open("kiros")}>
          <img src="/kiros-product-icon.svg" alt="" width="32" height="32" />
        </button>
      </div>
      <nav className="family-name-row" aria-label={lang === "en" ? "Family products" : "Produkte der Familie"}>
        {FAMILY_NAMES.map(({ id, name, color }) => (
          <button key={id} type="button" data-family-id={id} aria-current={id === "4allpass" ? "page" : undefined}
            style={{ "--tool-accent": color } as React.CSSProperties} onClick={() => void open(id)}>{name}</button>
        ))}
      </nav>
      <p className={notice ? "family-notice small" : "sr-only"} role="status" title={notice?.[lang]}>{notice?.[lang]}</p>
    </div>
  );
}
