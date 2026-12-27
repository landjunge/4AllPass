import { personalPreview, type CleanupScope } from "../utils/vault/family-cleanup.ts";
import type { CleanupRun } from "../utils/vault/cleanup.ts";
import { api } from "../lib/api.ts";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ReviewHost } from "../components/vault/KirOSReview.tsx";
import { useApp } from "../state/app-state.tsx";
import { useCopy } from "../state/copy-mode.tsx";
import { vaultTabLabel } from "../components/vault/VaultTabs.tsx";
import { RecoveryMasterDialog } from "../components/RecoveryMasterDialog.tsx";
import { AccessBrokerHost } from "../components/AccessBrokerHost.tsx";
import { AccessPanel } from "../components/AccessPanel.tsx";
import { BrowserCards } from "../components/BrowserCards.tsx";
import { OnboardingWizard } from "../components/OnboardingWizard.tsx";
import { VaultShowbox } from "../components/vault/VaultShowbox.tsx";
import {
  VaultDetailEmpty,
  VaultEntryForm,
  VaultHeader,
  VaultImportReview,
  VaultList,
  VaultSearchAndFilters,
  VaultSettings,
  VaultShareDialog,
  VaultShareImportDialog,
  VaultTabs,
} from "../components/vault/index.ts";
import { useVaultHealth, useVaultSearch, useVaultState } from "../hooks/vault/index.ts";

export function VaultPage(): ReactNode {
  const app = useApp();
  const { t } = useCopy();
  const vault = useVaultState();
  const search = useVaultSearch(vault.entries);
  const health = useVaultHealth(vault.entries);
  const detailRef = useRef<HTMLElement>(null);
  const detailTrigger = useRef<HTMLButtonElement | null>(null);
  const [detailReveal, setDetailReveal] = useState(0);
  const revealDetail = () => setDetailReveal((count) => count + 1);

  const [familyRun, setFamilyRun] = useState<CleanupRun | null>(null);
  useEffect(() => {
    setFamilyRun(null);
    const opened = app.vault;
    if (!opened || app.lockState !== "UNLOCKED" || !("__TAURI_INTERNALS__" in window)) return;
    let valid = true;
    const current = () => valid && app.currentVault() === opened;
    void personalPreview(opened, vault.entries, current, async () => {
      const { invoke } = await import("@tauri-apps/api/core");
      return invoke<CleanupScope | null>("family_cleanup_scope");
    }, async () => (await api.me()).id).then(run => {
      if (current()) setFamilyRun(run);
    }).catch(() => { /* Normal manual cleanup stays available offline. */ });
    return () => { valid = false; };
  }, [app.vault, app.lockState, app.currentVault, vault.entries]);

  if (!vault.vault) return null;

  const startNew: typeof vault.startNew = (kind) => {
    detailTrigger.current = null;
    vault.startNew(kind);
    revealDetail();
  };

  return (
    <ReviewHost><div className="vault">
      {app.recoveryMasterOffer?.vaultId === vault.vault.vaultId ? <RecoveryMasterDialog
        offer={app.recoveryMasterOffer} error={app.error} passwordsCollide={app.passwordsCollide}
        complete={app.completeRecoveryMasterOffer} dismiss={app.dismissRecoveryMasterOffer}
        openDevices={() => {
          app.dismissRecoveryMasterOffer();
          vault.setTab("settings"); vault.setSettingsPane("devices");
        }}
      /> : null}
      <AccessBrokerHost entries={vault.entries} />
      <div className="vault-workspace">
        <VaultTabs
          tab={vault.tab}
          revision={vault.vault.revision}
          vaultKeyVersion={vault.vault.vaultKeyVersion}
          onChange={vault.setTab}
        />

        <div className="vault-workspace-content" id="fourallpass-active-section" role="region"
             aria-label={`4AllPass · ${t({ de: "Aktiver Bereich", en: "Active section" })} · ${t(vaultTabLabel(vault.tab))}`}>
          {vault.tab === "settings" ? (
            <VaultSettings
              familyRun={app.lockState === "UNLOCKED" && familyRun?.entries === vault.entries ? familyRun : null}
              pane={vault.settingsPane}
              onPaneChange={vault.setSettingsPane}
              revision={vault.vault.revision}
              vaultKeyVersion={vault.vault.vaultKeyVersion}
              entries={vault.entries}
              health={health.health}
              leakCheckStatus={health.leakCheckStatus}
              trashEntries={vault.trashEntries}
              trashBusy={vault.busy}
              trashRetentionDays={vault.trashRetentionDays}
              onRestoreTrashEntry={(entry) => void vault.restoreTrashEntry(entry)}
              onPurgeTrashEntry={(entry) => void vault.purgeTrashEntry(entry)}
              onTrashRetentionDaysChange={vault.setTrashRetentionDays}
              onApplyCleanup={vault.applyVaultCleanup}
              onEditEntry={(entry) => {
                vault.setTab("entries");
                vault.startEdit(entry);
              }}
            />
          ) : vault.tab === "access" ? (
            <AccessPanel entries={vault.entries} onSeedDemo={() => vault.seedAccessDemo()} />
          ) : (
            <>
              {vault.tab === "browser" || (vault.tab === "entries" && vault.onboarding) ? (
                vault.tab === "entries" && vault.onboarding ? (
                  <OnboardingWizard
                    vaultId={vault.vault.vaultId}
                    onLogins={vault.ingestBrowserLogins}
                    onEnsureDemoLogin={() => vault.ensureDemoLogin()}
                    onDone={vault.finishOnboarding}
                  />
                ) : (
                  <section className="browser-area" data-testid="browser-area">
                    <BrowserCards
                      vaultId={vault.vault.vaultId}
                      onLogins={vault.ingestBrowserLogins}
                      onEnsureDemoLogin={() => vault.ensureDemoLogin()}
                    />
                  </section>
                )
              ) : null}
              {vault.tab === "entries" && !vault.onboarding ? (
                <div className="columns vault-desk">
                  <section className="card list">
                    <VaultShowbox side="links">
                    <VaultHeader
                      count={vault.entries.length}
                      score={health.score}
                      health={health.health}
                      entries={vault.entries}
                      onShowWeak={() => search.setKind("weak")}
                    />
                    <VaultSearchAndFilters
                      query={search.query}
                      kind={search.kind}
                      onQueryChange={search.setQuery}
                      onKindChange={search.setKind}
                      onAdd={startNew}
                      onImportFile={(file) => void vault.onImportFile(file)}
                    />
                    <VaultList
                      entries={vault.entries}
                      filtered={search.filtered}
                      health={health.health}
                      selectedId={vault.selectedId}
                      query={search.query}
                      onSelect={(entry, control) => {
                        vault.startEdit(entry);
                        revealDetail();
                        detailTrigger.current = null;
                        if (window.matchMedia("(max-width: 820px)").matches) {
                          detailTrigger.current = control;
                          detailRef.current?.focus();
                        }
                      }}
                      onAdd={() => startNew("web")}
                      onToggleFavorite={(entry) => void vault.toggleFavorite(entry)}
                    />
                    </VaultShowbox>
                  </section>
                  <section
                    className="card detail"
                    ref={detailRef}
                    tabIndex={-1}
                    aria-label={vault.t({ de: "Zugangsdetails", en: "Entry details" })}
                  >
                    <VaultShowbox side="rechts" reveal={detailReveal}>
                    {vault.draft ? (
                      <VaultEntryForm
                        draft={vault.draft}
                        selected={vault.selected}
                        selectedId={vault.selectedId}
                        busy={vault.busy}
                        showMore={vault.showMore}
                        revealPassword={vault.revealPassword}
                        copied={vault.copied}
                        paste={vault.paste}
                        detectedLabel={vault.detectedLabel}
                        customTemplate={vault.customTemplate}
                        clipboardClearSeconds={vault.clipboardClearSeconds}
                        onChange={vault.setDraft}
                        onShowMoreChange={vault.setShowMore}
                        onToggleReveal={() => vault.setRevealPassword((open) => !open)}
                        onCopyField={vault.copyField}
                        onPasteChange={vault.setPaste}
                        onDetectClipboard={vault.detectFromClipboard}
                        onDetectApply={() => vault.applyDetect(vault.paste)}
                        onCustomTemplateChange={vault.setCustomTemplate}
                        onApplyCustomTemplate={vault.applyCustomTemplate}
                        onApplyBuiltinTemplate={vault.applyBuiltinTemplate}
                        onSave={() => void vault.save()}
                        onCancel={() => {
                          vault.cancelEdit();
                          detailTrigger.current?.focus();
                          detailTrigger.current = null;
                        }}
                        onShare={vault.startShare}
                        onRemove={() => vault.selected && void vault.remove(vault.selected)}
                        onGeneratePassword={vault.generateDraftPassword}
                        keyCreateCapture={vault.keyCreateCapture}
                        keyRotateCapture={vault.keyRotateCapture}
                        rotationNotice={vault.rotationNotice}
                      />
                    ) : (
                      <VaultDetailEmpty onAdd={startNew} />
                    )}
                    </VaultShowbox>
                  </section>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>

      {vault.importPending ? (
        <VaultImportReview
          pending={vault.importPending}
          busy={vault.busy}
          onToggle={vault.toggleImportPick}
          onPickAll={vault.pickAllImport}
          onPickNone={vault.pickNoneImport}
          onConfirm={() => void vault.confirmImport()}
          onCancel={() => vault.setImportPending(null)}
        />
      ) : null}
      {vault.share ? (
        <VaultShareDialog
          share={vault.share}
          copied={vault.copied}
          shareKeyLabel={vault.t({ de: "Share-Schlüssel", en: "Share key" })}
          clipboardClearSeconds={vault.clipboardClearSeconds}
          onCopyKey={vault.copyShareKey}
          onDone={() => vault.setShare(null)}
        />
      ) : null}
      {vault.shareImport ? (
        <VaultShareImportDialog
          shareImport={vault.shareImport}
          onKeyChange={(key) => {
            const current = vault.shareImport;
            if (current) vault.setShareImport({ ...current, key });
          }}
          onOpen={vault.openShare}
          onCancel={() => vault.setShareImport(null)}
        />
      ) : null}
    </div></ReviewHost>
  );
}
