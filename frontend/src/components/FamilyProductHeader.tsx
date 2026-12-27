import { useEffect, useRef, useState, type ReactNode } from "react";
import { useApp } from "../state/app-state.tsx";
import { useCopy } from "../state/copy-mode.tsx";
import { mountFamilyHeader, type ProductHeaderApi } from "../lib/family-header.ts";
import { familySwitch, magnetState, magnetToggle } from "../modules/desktop-adapter/index.ts";
import { isTauriShell } from "../lib/webauthnCapabilities.ts";
import { FAMILY_NAMES } from "../lib/family-names.ts";

/**
 * Centered five-product appbar for the desktop header. Purely presentational:
 * mount the shared renderer; status is the vault lock state, and opening a
 * product goes through the native family_switch command (catalog id only).
 */
export function FamilyProductHeader(): ReactNode {
  const { lockState } = useApp();
  const { lang } = useCopy();
  const ref = useRef<HTMLDivElement>(null);
  const apiRef = useRef<ProductHeaderApi | null>(null);
  const lockRef = useRef(lockState);
  lockRef.current = lockState;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let cancelled = false;
    void mountFamilyHeader(element, { locale: lang, lockState: () => lockRef.current }).then(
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

  // Magnet mode: null = not the packaged app, so no toggle is shown at all.
  const [magnet, setMagnet] = useState<boolean | null>(null);
  useEffect(() => {
    void magnetState().then(setMagnet);
  }, []);
  const magnetLabel = lang === "en"
    ? (magnet ? "Magnet on: family windows move together" : "Magnet off: this window moves alone")
    : (magnet ? "Magnet an: Fenster der Familie bewegen sich gemeinsam" : "Magnet aus: dieses Fenster bewegt sich allein");
  const [notice, setNotice] = useState("");
  const open = (id: string) => {
    if (id === "4allpass") return;
    if (!isTauriShell()) {
      setNotice(lang === "en" ? "No product target configured. Open the independent app using its launcher."
        : "Kein Produktziel eingerichtet. Öffne die eigenständige App über ihren Starter.");
      return;
    }
    setNotice("");
    void familySwitch(id);
  };
  return (
    <div className="family-header-block">
      <div className="family-icons">
        <div className="family-product-header" ref={ref} aria-label="Family products" />
        <button type="button" className="family-kiros-icon" aria-label="KirOS" onClick={() => open("kiros")}>
          <img src="/kiros-product-icon.svg" alt="" width="32" height="32" />
        </button>
      </div>
      <nav className="family-name-row" aria-label={lang === "en" ? "Family products" : "Produkte der Familie"}>
        {FAMILY_NAMES.map(({ id, name, color }) => (
          <button key={id} type="button" data-family-id={id} aria-current={id === "4allpass" ? "page" : undefined}
            style={{ "--tool-accent": color } as React.CSSProperties} onClick={() => open(id)}>{name}</button>
        ))}
      </nav>
      {magnet === null ? null : (
        <button type="button" className="family-magnet-toggle" aria-pressed={magnet} title={magnetLabel}
          aria-label={magnetLabel} onClick={() => void magnetToggle().then((next) => next !== null && setMagnet(next))}>
          <svg viewBox="-0.5 -0.5 18 18" width="18" height="18" aria-hidden="true">
            <path d="M4 10.5V6.5C4 .5 13 .5 13 6.5V10.5M4 13.1V15M13 13.1V15" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      )}
      <p className="sr-only" role="status">{notice}</p>
      {notice ? <p className="family-notice small muted">{notice}</p> : null}
    </div>
  );
}
