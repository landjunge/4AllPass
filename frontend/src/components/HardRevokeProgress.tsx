import type { ReactNode } from "react";
import { useCopy } from "../state/copy-mode.tsx";
import type { RevokeProgress } from "../modules/device-management/index.ts";

/** Remains visible after self-revocation locks the vault. Contains no key material. */
export function HardRevokeProgress({ progress, reconcile }: {
  progress: RevokeProgress;
  reconcile(): Promise<void>;
}): ReactNode {
  const { t } = useCopy();
  return <div className="banner notice" role="status" data-testid="hard-revoke-progress">
    {progress.checkpointFailed ? <span>{t({
      de: "Der lokale Zwischenstand ist nicht verlässlich. Prüfe den Geräteentzug vor einem weiteren Schlüsselwechsel.",
      en: "The local checkpoint is unavailable. Check device revocation before rotating again.",
    })}</span> : progress.restoredTarget ? <span>{t({
      de: "Offener Geräteentzug. Prüfe das Ziel vor dem Fortsetzen. Gerät",
      en: "Pending revocation. Verify the device before continuing. Device",
    })} <code>{progress.restoredTarget}</code></span> : <span>{t(progress.phase === "revoke_pending" ? {
      de: "Tresor-Schlüssel bereits gewechselt. Der Geräteentzug beim Dienst ist noch nicht bestätigt. Alte Kopien bleiben lesbar. Nur den Geräteentzug erneut prüfen.",
      en: "Vault key already rotated. Device revocation at the service is not confirmed yet. Old copies remain readable. Retry only the device revocation check.",
    } : {
      de: "Tresor-Schlüssel gewechselt und Geräteentzug beim Dienst bestätigt. Die Geräteliste konnte noch nicht aktualisiert werden. Alte Kopien bleiben lesbar.",
      en: "Vault key rotated and device revocation at the service confirmed. The device list has not been refreshed yet. Old copies remain readable.",
    })}</span>}
    <button type="button" className="link" disabled={progress.busy}
      data-testid="reconcile-hard-revoke" onClick={() => void reconcile()}>
      {t(progress.restoredTarget && progress.phase === "revoke_pending"
        ? { de: "Gerät prüfen und Zugriff entziehen", en: "Check and revoke device access" }
        : { de: "Geräteentzug prüfen", en: "Check device revocation" })}
    </button>
  </div>;
}
