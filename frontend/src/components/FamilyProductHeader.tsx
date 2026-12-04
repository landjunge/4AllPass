import { useEffect, useRef, useState, type ReactNode } from "react";
import { useApp } from "../state/app-state.tsx";
import { useCopy } from "../state/copy-mode.tsx";
import { mountFamilyHeader, type ProductHeaderApi } from "../lib/family-header.ts";
import { isTauriShell } from "../lib/webauthnCapabilities.ts";
import { familySwitch, type FamilySwitchOutcome } from "../modules/desktop-adapter/index.ts";

/**
 * The existing product renderer and KirOS use the same local family switch.
 */
export function FamilyProductHeader(): ReactNode {
  const { lockState } = useApp();
  const { lang, t } = useCopy();
  const ref = useRef<HTMLDivElement>(null);
  const apiRef = useRef<ProductHeaderApi | null>(null);
  const lockRef = useRef(lockState);
  const dialog = useRef<HTMLDialogElement>(null);
  const [outcome, setOutcome] = useState<FamilySwitchOutcome | "pending">("missing");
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

  async function openKirOS(): Promise<void> {
    setOutcome("pending");
    const result = isTauriShell() ? await familySwitch("kiros") : "missing";
    setOutcome(result);
    if (result !== "focused" && result !== "opened") dialog.current?.showModal();
  }

  return (
    <div className="family-product-header" aria-label={t({ de: "Familien-Tools", en: "Family tools" })}>
      <div ref={ref} />
      <button type="button" className="np-appbar-button family-kiros" data-app-id="kiros"
        aria-label="KirOS" title="KirOS" disabled={outcome === "pending"} onClick={() => void openKirOS()}>
        <img src="/kiros-product-icon.svg" alt="" width={32} height={32} />
      </button>
      <dialog className="np-appbar-dialog" aria-labelledby="family-kiros-title" ref={dialog}>
        <h2 id="family-kiros-title">KirOS</h2>
        <p>{outcome === "missing"
          ? t({ de: "Öffne KirOS über die KiraBridge-Mac-App.", en: "Open KirOS from the KiraBridge Mac app." })
          : t({ de: "KirOS konnte nicht in den Vordergrund gebracht werden.", en: "KirOS could not be brought to the front." })}</p>
        <form method="dialog"><button type="submit">{t({ de: "Schließen", en: "Close" })}</button></form>
      </dialog>
    </div>
  );
}
