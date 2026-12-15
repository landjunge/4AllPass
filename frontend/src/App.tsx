import { useEffect, useState, type ReactNode } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { isTauri } from "@tauri-apps/api/core";
import { useApp } from "./state/app-state.tsx";
import { useCopy } from "./state/copy-mode.tsx";
import { AuthPage } from "./pages/AuthPage.tsx";
import { CreateVaultPage } from "./pages/CreateVaultPage.tsx";
import { RestoreVaultPage } from "./pages/RestoreVaultPage.tsx";
import { UnlockPage } from "./pages/UnlockPage.tsx";
import { VaultPage } from "./pages/VaultPage.tsx";
import { LanguageSwitch } from "./components/LanguageSwitch.tsx";
import { FamilyProductHeader } from "./components/FamilyProductHeader.tsx";
import { MagnetToggle } from "./components/MagnetToggle.tsx";
import { RecoveryKitDialog } from "./components/RecoveryKitDialog.tsx";
import { LegacyMigrationBanner } from "./components/vault/LegacyMigrationBanner.tsx";
import { PullLocalVaultBanner } from "./components/vault/PullLocalVaultBanner.tsx";
import { HardRevokeProgress } from "./components/HardRevokeProgress.tsx";

export function App(): ReactNode {
  const {
    ready,
    email,
    vaults,
    lockState,
    error,
    notice,
    revokeProgress,
    reconcileHardRevoke,
    recoveryKey,
    clearMessages,
    lock,
    signOut,
  } = useApp();
  const { t } = useCopy();
  const [emptyMode, setEmptyMode] = useState<"create" | "restore">("create");

  const macTitleBar = isTauri() && /Mac/.test(navigator.platform);
  const [version, setVersion] = useState<string>();
  useEffect(() => {
    if (!macTitleBar) return;
    let active = true;
    void getVersion().then(
      (value) => { if (active) setVersion(value); },
      () => undefined,
    );
    return () => { active = false; };
  }, [macTitleBar]);

  const titleBar = macTitleBar ? (
    <div className="family-window-bar" data-tauri-drag-region>
      <div className="family-window-title" data-tauri-drag-region>
        <MagnetToggle />
        <span className="family-window-version" data-tauri-drag-region>{version ? `v${version}` : ""}</span>
      </div>
    </div>
  ) : null;

  if (!ready) {
    return (
      <div className="app np-ui">
        {titleBar}
        <div className="centered">
          <p className="muted">{t({ de: "Laden…", en: "Loading…" })}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app np-ui">
      {titleBar}
      <header className="family-topbar">
        <span className="brand">
          {/* The app chrome is always dark (docs/ui-map.md, tokens.css); use the
              wordmark built for that surface, independent of the OS scheme. */}
          <img src="/wordmark-dark.svg" alt="4AllPass" height="22" />
        </span>
        <FamilyProductHeader />
      </header>

      {error ? (
        <div className="banner error" role="alert" data-testid="error-banner">
          <span>{t(error.userText)}</span>
          <button type="button" className="link" onClick={clearMessages}>
            {t({ de: "Schließen", en: "Dismiss" })}
          </button>
        </div>
      ) : null}
      {notice ? (
        <div className="banner notice" data-testid="notice-banner">
          <span>{t(notice.userText)}</span>
          <button type="button" className="link" onClick={clearMessages}>
            {t({ de: "Schließen", en: "Dismiss" })}
          </button>
        </div>
      ) : null}
      {email && email !== "local@127.0.0.1" ? <PullLocalVaultBanner /> : null}
      <LegacyMigrationBanner />
      {revokeProgress ? <HardRevokeProgress progress={revokeProgress} reconcile={reconcileHardRevoke} /> : null}

      <main>
        <div className="workspace-toolbar" role="group" aria-label={t({ de: "Arbeitsbereich", en: "Workspace" })}>
          {!macTitleBar ? <MagnetToggle /> : null}
          <LanguageSwitch />
          {email ? (
            <div className="workspace-actions">
              {email === "local@127.0.0.1" ? null : (
                <span className="muted small workspace-account" data-testid="account-email">
                  {email}
                </span>
              )}
              <span className="sr-only" data-testid="lock-state" aria-hidden="true">
                {lockState}
              </span>
              {vaults.length > 0 ? (
                <span className="lock-indicator" data-open={lockState === "UNLOCKED"}>
                  {lockState === "UNLOCKED"
                    ? t({ de: "Tresor geöffnet", en: "Vault open" })
                    : t({ de: "Gesperrt", en: "Locked" })}
                </span>
              ) : null}
              {lockState === "UNLOCKED" ? (
                <button type="button" className="secondary" onClick={lock} data-testid="lock">
                  {t({ de: "Sperren", en: "Lock" })}
                </button>
              ) : null}
              {email !== "local@127.0.0.1" ? (
                <button type="button" className="link" onClick={() => void signOut()}>
                  {t({ de: "Abmelden", en: "Sign out" })}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        {!email ? (
          <AuthPage />
        ) : vaults.length === 0 && emptyMode === "restore" ? (
          <RestoreVaultPage onBack={() => setEmptyMode("create")} />
        ) : vaults.length === 0 ? (
          <CreateVaultPage onRestore={() => setEmptyMode("restore")} />
        ) : lockState === "UNLOCKED" ? (
          <VaultPage />
        ) : (
          <UnlockPage />
        )}
      </main>

      {recoveryKey ? <RecoveryKitDialog /> : null}
    </div>
  );
}
