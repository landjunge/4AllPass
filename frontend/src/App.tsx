import { useSwiftDesktop } from "./lib/swift-desktop.ts";
import { useEffect, useState, type ReactNode } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { isTauriShell } from "./lib/webauthnCapabilities.ts";
import { useApp } from "./state/app-state.tsx";
import { useCopy } from "./state/copy-mode.tsx";
import { AuthPage } from "./pages/AuthPage.tsx";
import { CreateVaultPage } from "./pages/CreateVaultPage.tsx";
import { RestoreVaultPage } from "./pages/RestoreVaultPage.tsx";

import { VaultPage } from "./pages/VaultPage.tsx";
import { LanguageSwitch } from "./components/LanguageSwitch.tsx";
import { FamilyProductHeader } from "./components/FamilyProductHeader.tsx";
import { FamilyPanels } from "./components/FamilyPanels.tsx";
import { MagnetToggle } from "./components/MagnetToggle.tsx";
import { RecoveryKitDialog } from "./components/RecoveryKitDialog.tsx";
import { LegacyMigrationBanner } from "./components/vault/LegacyMigrationBanner.tsx";
import { VaultBin } from "./components/vault/VaultBin.tsx";
import { VaultChooser, VaultBadge } from "./components/vault/VaultChooser.tsx";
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
  const { t, lang } = useCopy();
  const [emptyMode, setEmptyMode] = useState<"create" | "restore">("create");

  const vaultOpen = lockState === "UNLOCKED";
  const vaultStatus = vaultOpen
    ? t({ de: "Tresor geöffnet", en: "Vault open" })
    : t({ de: "Gesperrt", en: "Locked" });
  const desktop = isTauriShell();
  const macTitleBar = desktop && /Mac/.test(navigator.platform);
  const native = useSwiftDesktop(macTitleBar, lang === "en");
  const [version, setVersion] = useState<string>();
  useEffect(() => {
    if (!desktop) return;
    let active = true;
    void getVersion().then(
      (value) => { if (active) setVersion(value); },
      () => undefined,
    );
    return () => { active = false; };
  }, [desktop]);

  const [panelHost, setPanelHost] = useState<HTMLDivElement | null>(null);
  const titleBar = desktop ? (
    <div className="family-window-bar" data-tauri-drag-region>
      <div ref={setPanelHost} className="family-panel-host" data-tauri-drag-region />
      <div className="family-window-title" data-tauri-drag-region>
        <MagnetToggle />
      </div>
    </div>
  ) : null;

  const sessionControls = (
    <div className={desktop ? "workspace-toolbar" : "header-utilities"} role={desktop ? "group" : undefined}
      aria-label={desktop ? t({ de: "Arbeitsbereich", en: "Workspace" }) : undefined}>
      <LanguageSwitch />
      {vaultOpen ? <VaultBadge /> : null}
      {email ? (
        <div className={desktop ? "workspace-actions" : "header-actions"}>
          {email === "local@127.0.0.1" ? null : (
            <span className={desktop ? "muted small workspace-account" : "muted small header-account"} data-testid="account-email">
              {email}
            </span>
          )}
          <span className="sr-only" data-testid="lock-state" aria-hidden="true">
            {lockState}
          </span>
          {vaults.length > 0 ? (
            <span id="fourallpass-vault-lock-status" className="lock-indicator" data-open={vaultOpen}
                  role="status" aria-label={`4AllPass · ${vaultStatus}`}>
              {vaultStatus}
            </span>
          ) : null}
          {vaultOpen ? (
            <button type="button" id="fourallpass-vault-lock-action" className="secondary"
                    onClick={lock} data-testid="lock"
                    aria-label={`4AllPass · ${t({ de: "Sperren", en: "Lock" })}`}>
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
  );

  if (!ready) {
    const loading = (
      <div className="centered">
        <p className="muted">{t({ de: "Laden…", en: "Loading…" })}</p>
      </div>
    );
    return macTitleBar ? <div className={native ? "app np-ui swift-desktop" : "app np-ui"}>{titleBar}{loading}</div> : loading;
  }

  return (
    <div className={native ? "app np-ui family-mac swift-desktop" : macTitleBar ? "app np-ui family-mac" : "app np-ui"}>
      {titleBar}
      {!native && <header className={desktop ? "family-topbar" : undefined}>
        <span className="brand">
          {macTitleBar ? <strong>4All<span>Pass</span></strong>
            : <img src="/wordmark-dark.svg" alt="4AllPass" height="22" />}
          {version && <span className="family-product-version">v{version}</span>}
        </span>
        <FamilyProductHeader />
        {!desktop ? sessionControls : null}
      </header>}

      {error ? (
        <div className="banner error" role="alert" data-testid="error-banner">
          <span>{t(error.userText)}</span>
          <button type="button" className="link" onClick={clearMessages}>
            {t({ de: "Schließen", en: "Dismiss" })}
          </button>
        </div>
      ) : null}
      {notice && (notice.code !== "vault_created" || recoveryKey) ? (
        <div className="banner notice" data-testid="notice-banner">
          <span>{t(notice.userText)}</span>
          <button type="button" className="link" onClick={clearMessages}>
            {t({ de: "Schließen", en: "Dismiss" })}
          </button>
        </div>
      ) : null}
      <LegacyMigrationBanner />
      {revokeProgress ? <HardRevokeProgress progress={revokeProgress} reconcile={reconcileHardRevoke} /> : null}

      <FamilyPanels desktop={macTitleBar} host={panelHost}>
        <main id="fourallpass-workspace" tabIndex={-1}>
          {desktop ? sessionControls : null}
          {email && lockState === "LOCKED" ? <VaultBin key={email} /> : null}
          {!email ? (
            <AuthPage />
          ) : vaults.length === 0 && emptyMode === "restore" ? (
            <RestoreVaultPage onBack={() => setEmptyMode("create")} />
          ) : vaults.length === 0 ? (
            <CreateVaultPage onRestore={() => setEmptyMode("restore")} />
          ) : lockState === "UNLOCKED" ? (
            <VaultPage />
          ) : (
            <VaultChooser key={email} />
          )}
        </main>
      </FamilyPanels>

      {recoveryKey ? <RecoveryKitDialog /> : null}
    </div>
  );
}
