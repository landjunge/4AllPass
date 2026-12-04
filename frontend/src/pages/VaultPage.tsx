import { useLayoutEffect, useRef, type ReactNode } from "react";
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
  VaultSearchField,
  VaultSettings,
  VaultShell,
  VaultShareDialog,
  VaultShareImportDialog,
  VaultManageMenu,
  VaultTabs,
} from "../components/vault/index.ts";
import { useSidebars } from "../hooks/vault/useSidebars.ts";
import { useVaultHealth, useVaultSearch, useVaultState } from "../hooks/vault/index.ts";

export function VaultPage({ toolbarHost }: { toolbarHost: HTMLDivElement | null }): ReactNode {
  const app = useApp();
  const vault = useVaultState();
  const search = useVaultSearch(vault.entries);
  const health = useVaultHealth(vault.entries);

  const isDesk = vault.tab === "entries" && !vault.onboarding;
  const layout = useSidebars(isDesk);
  const detailRef = useRef<HTMLElement>(null);
  const detailTrigger = useRef<HTMLElement | null>(null);
  const focusDetail = useRef(false);
  const { setRevealPassword } = vault;

  useLayoutEffect(() => {
    if (focusDetail.current && layout.right && vault.draft && detailRef.current) {
      focusDetail.current = false;
      detailRef.current.focus();
    }
  });

  useLayoutEffect(() => {
    if (!layout.right) setRevealPassword(false);
  }, [layout.right, setRevealPassword]);

  if (!vault.vault) return null;

  function openDetail(trigger?: HTMLElement): void {
    const moveFocus = layout.compact || layout.rightInline || !layout.right || !trigger;
    focusDetail.current = moveFocus;
    detailTrigger.current = moveFocus ? trigger ?? null : null;
    setRevealPassword(false);
    layout.setDetailRequested(true);
  }

  const startNew: typeof vault.startNew = (kind) => {
    const active = document.activeElement;
    openDetail(active instanceof HTMLElement && !detailRef.current?.contains(active) ? active : undefined);
    vault.startNew(kind);
  };
  const searchField = isDesk ? (
    <VaultSearchField query={search.query} onQueryChange={search.setQuery} />
  ) : null;
  const management = (
    <VaultManageMenu
      settingsOpen={vault.tab === "settings"}
      onImportFile={(file) => void vault.onImportFile(file)}
      onOpenSettings={() => vault.setTab("settings")}
    />
  );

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
        layout={layout}
        toolbarHost={toolbarHost}
        tabs={(
          <VaultTabs
            tab={vault.tab}
            revision={vault.vault.revision}
            vaultKeyVersion={vault.vault.vaultKeyVersion}
            onChange={vault.setTab}
          />
        )}
        nav={
          <>
            {layout.left ? searchField : null}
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
            {layout.left ? management : null}
          </>
        }
        detail={
          isDesk ? (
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
                    layout.setDetailRequested(false);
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
          ) : undefined
        }
      >
        {!layout.left ? (
          <details className="shell-management">
            <summary>{vault.t({ de: "Verwaltung", en: "Management" })}</summary>
            {management}
          </details>
        ) : null}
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
              openDetail();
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
            {isDesk ? (
              <section className="card list">
                <VaultHeader
                  count={vault.entries.length}
                  score={health.score}
                  health={health.health}
                  entries={vault.entries}
                  onShowWeak={() => search.setKind("weak")}
                />
                <VaultSearchAndFilters
                  searchField={layout.left ? undefined : searchField}
                  showCategoryFilters={!layout.left}
                  kind={search.kind}
                  sort={search.sort}
                  onKindChange={search.setKind}
                  onSortChange={search.setSort}
                  onAdd={startNew}
                />
                <VaultList
                  entries={vault.entries}
                  filtered={search.filtered}
                  health={health.health}
                  selectedId={vault.selectedId}
                  query={search.query}
                  sort={search.sort}
                  duplicates={search.duplicates}
                  onSelect={(entry, control) => {
                    openDetail(control);
                    vault.startEdit(entry);
                  }}
                  onAdd={() => startNew("web")}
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
