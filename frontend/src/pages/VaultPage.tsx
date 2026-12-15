import { useRef, type ReactNode } from "react";
import { useApp } from "../state/app-state.tsx";
import { RecoveryMasterDialog } from "../components/RecoveryMasterDialog.tsx";
import { AccessBrokerHost } from "../components/AccessBrokerHost.tsx";
import { AccessPanel } from "../components/AccessPanel.tsx";
import { VaultFamilyMarks } from "../components/vault/VaultFamilyMarks.tsx";
import { BrowserCards } from "../components/BrowserCards.tsx";
import { OnboardingWizard } from "../components/OnboardingWizard.tsx";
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
import { vaultStorageAuthority } from "../lib/api.ts";

export function VaultPage(): ReactNode {
  const app = useApp();
  const vault = useVaultState();
  const search = useVaultSearch(vault.entries);
  const health = useVaultHealth(vault.entries);
  const detailRef = useRef<HTMLElement>(null);
  const detailTrigger = useRef<HTMLButtonElement | null>(null);

  if (!vault.vault) return null;
  const currentVaultId = vault.vault.vaultId;
  const markOwner = app.email
    && app.lockState === "UNLOCKED"
    && app.activeVaultId === currentVaultId
    && app.vaults.some((summary) => summary.vaultId === currentVaultId)
    ? app.email
    : null;
  const markAuthority = markOwner ? vaultStorageAuthority() : null;

  const startNew: typeof vault.startNew = (kind) => {
    detailTrigger.current = null;
    vault.startNew(kind);
  };

  return (
    <div className="vault">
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

        <div className="vault-workspace-content">
          {vault.tab === "settings" ? (
            <VaultSettings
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
                    <VaultHeader
                      count={vault.entries.length}
                      score={health.score}
                      health={health.health}
                      entries={vault.entries}
                      onShowWeak={() => search.setKind("weak")}
                    />
                    {markOwner && markAuthority ? (
                      <VaultFamilyMarks
                        key={JSON.stringify([markAuthority, markOwner, currentVaultId])}
                        authority={markAuthority}
                        account={markOwner}
                        vaultId={currentVaultId}
                      />
                    ) : null}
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
                        detailTrigger.current = null;
                        if (window.matchMedia("(max-width: 820px)").matches) {
                          detailTrigger.current = control;
                          detailRef.current?.focus();
                        }
                      }}
                      onAdd={() => startNew("web")}
                      onToggleFavorite={(entry) => void vault.toggleFavorite(entry)}
                    />
                  </section>
                  <section
                    className="card detail"
                    ref={detailRef}
                    tabIndex={-1}
                    aria-label={vault.t({ de: "Zugangsdetails", en: "Entry details" })}
                  >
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
    </div>
  );
}
