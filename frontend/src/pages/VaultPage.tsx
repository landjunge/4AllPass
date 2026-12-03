import type { ReactNode } from "react";
import { useApp } from "../state/app-state.tsx";
import { RecoveryMasterDialog } from "../components/RecoveryMasterDialog.tsx";
import { AccessBrokerHost } from "../components/AccessBrokerHost.tsx";
import { AccessPanel } from "../components/AccessPanel.tsx";
import { BrowserCards } from "../components/BrowserCards.tsx";
import { OnboardingWizard } from "../components/OnboardingWizard.tsx";
import {
  VaultDetailEmpty,
  VaultEntryForm,
  VaultHeader,
  VaultImportReview,
  VaultList,
  VaultNav,
  VaultSearchAndFilters,
  VaultSettings,
  VaultShell,
  VaultShareDialog,
  VaultShareImportDialog,
  VaultManageMenu,
  VaultTabs,
} from "../components/vault/index.ts";
import { useVaultHealth, useVaultSearch, useVaultState } from "../hooks/vault/index.ts";

export function VaultPage(): ReactNode {
  const app = useApp();
  const vault = useVaultState();
  const search = useVaultSearch(vault.entries);
  const health = useVaultHealth(vault.entries);

  if (!vault.vault) return null;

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
      <VaultShell
        nav={
          <>
            <VaultTabs
              tab={vault.tab}
              revision={vault.vault.revision}
              vaultKeyVersion={vault.vault.vaultKeyVersion}
              onChange={vault.setTab}
            />
            <VaultNav
              tab={vault.tab}
              filter={search.kind}
              pane={vault.settingsPane}
              counts={{
                all: vault.entries.length,
                favorites: vault.entries.filter((entry) => entry.favorite).length,
                trash: vault.trashEntries.length,
                byKind: vault.entries.reduce<Record<string, number>>((acc, entry) => {
                  acc[entry.kind] = (acc[entry.kind] ?? 0) + 1;
                  return acc;
                }, {}),
              }}
              onFilter={(filter) => {
                vault.setTab("entries");
                search.setKind(filter);
              }}
              onPane={(pane) => {
                vault.setTab("settings");
                vault.setSettingsPane(pane);
              }}
            />
            <VaultManageMenu
              settingsOpen={vault.tab === "settings" && vault.settingsPane === "general"}
              onImportFile={(file) => void vault.onImportFile(file)}
              onOpenSettings={() => {
                vault.setTab("settings");
                vault.setSettingsPane("general");
              }}
            />
          </>
        }
        detail={
          vault.tab === "entries" && !vault.onboarding ? (
            <section className="card detail">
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
                  onCancel={vault.cancelEdit}
                  onShare={vault.startShare}
                  onRemove={() => vault.selected && void vault.remove(vault.selected)}
                  onGeneratePassword={vault.generateDraftPassword}
                  keyCreateCapture={vault.keyCreateCapture}
                  keyRotateCapture={vault.keyRotateCapture}
                  rotationNotice={vault.rotationNotice}
                />
              ) : (
                <VaultDetailEmpty onAdd={vault.startNew} />
              )}
            </section>

          ) : undefined
        }
      >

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
              <section className="card list">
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
                  sort={search.sort}
                  onQueryChange={search.setQuery}
                  onKindChange={search.setKind}
                  onSortChange={search.setSort}
                  onAdd={vault.startNew}
                />
                <VaultList
                  entries={vault.entries}
                  filtered={search.filtered}
                  health={health.health}
                  selectedId={vault.selectedId}
                  query={search.query}
                  sort={search.sort}
                  duplicates={search.duplicates}
                  onSelect={vault.startEdit}
                  onAdd={() => vault.startNew("web")}
                  onToggleFavorite={(entry) => void vault.toggleFavorite(entry)}
                />
              </section>
          ) : null}
        </>
      )}
      </VaultShell>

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
