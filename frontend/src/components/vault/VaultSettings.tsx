import { OpenCodeImport } from "./OpenCodeImport.tsx";
import { PullLocalVaultBanner } from "./PullLocalVaultBanner.tsx";
import type { ReactNode } from "react";
import { DevicesPanel } from "../DevicesPanel.tsx";
import { SettingsPanel } from "../SettingsPanel.tsx";
import { VaultBackupPanel } from "./VaultBackupPanel.tsx";
import { VaultCleanupPanel } from "./VaultCleanupPanel.tsx";
import { VaultHistoryPanel } from "./VaultHistoryPanel.tsx";
import { VaultKeyCheckPanel } from "./VaultKeyCheckPanel.tsx";
import { VaultSecurityReviewPanel } from "./VaultSecurityReviewPanel.tsx";
import { VaultTollgatePanel } from "./VaultTollgatePanel.tsx";
import { VaultTrashPanel } from "./VaultTrashPanel.tsx";
import { useCopy } from "../../state/copy-mode.tsx";
import type { SettingsPane, VaultEntry } from "../../types/vault.ts";
import type { CleanupApplyRejected, CleanupApplyResult, CleanupRun } from "../../utils/vault/cleanup.ts";
import type { EntryHealth } from "../../utils/vault/health.ts";
import type { LeakCheckStatus } from "../../hooks/vault/useVaultHealth.ts";

export function VaultSettings({
  familyRun,
  pane,
  onPaneChange,
  revision,
  vaultKeyVersion,
  entries,
  health,
  leakCheckStatus,
  trashEntries,
  trashBusy,
  trashRetentionDays,
  onRestoreTrashEntry,
  onPurgeTrashEntry,
  onTrashRetentionDaysChange,
  onApplyCleanup,
  onEditEntry,
}: {
  familyRun?: CleanupRun | null;
  pane: SettingsPane;
  onPaneChange: (pane: SettingsPane) => void;
  revision: number;
  vaultKeyVersion: number;
  entries: VaultEntry[];
  health: EntryHealth[];
  leakCheckStatus: LeakCheckStatus;
  trashEntries: VaultEntry[];
  trashBusy: boolean;
  trashRetentionDays: number | null;
  onRestoreTrashEntry: (entry: VaultEntry) => void;
  onPurgeTrashEntry: (entry: VaultEntry) => void;
  onTrashRetentionDaysChange: (days: number | null) => void;
  onApplyCleanup: (
    run: CleanupRun,
    selectedKeys: ReadonlySet<string>,
  ) => Promise<CleanupApplyResult | CleanupApplyRejected>;
  onEditEntry: (entry: VaultEntry) => void;
}): ReactNode {
  const { t } = useCopy();
  return (
    <div className="settings-stack">
      <nav className="tabs subtabs" aria-label={t({ de: "Einstellungen", en: "Settings sections" })}>
        <button
          type="button"
          className={pane === "general" ? "active" : ""}
          onClick={() => onPaneChange("general")}
        >
          {t({ de: "Allgemein", en: "General" })}
        </button>
        <button
          type="button"
          className={pane === "devices" ? "active" : ""}
          onClick={() => onPaneChange("devices")}
          data-testid="tab-devices"
        >
          {t({ de: "Geräte", en: "Devices" })}
        </button>
        <button
          type="button"
          className={pane === "security" ? "active" : ""}
          onClick={() => onPaneChange("security")}
          data-testid="tab-security"
        >
          {t({ de: "Sicherheit", en: "Security" })}
        </button>
        <button
          type="button"
          className={pane === "trash" ? "active" : ""}
          onClick={() => onPaneChange("trash")}
          data-testid="tab-trash"
        >
          {t({ de: "Papierkorb", en: "Trash" })}
        </button>
      </nav>
      {pane === "trash" ? (
        <VaultTrashPanel
          entries={trashEntries}
          busy={trashBusy}
          retentionDays={trashRetentionDays}
          onRestore={onRestoreTrashEntry}
          onPurge={onPurgeTrashEntry}
          onRetentionDaysChange={onTrashRetentionDaysChange}
        />
      ) : pane === "devices" ? (
        <DevicesPanel />
      ) : pane === "security" ? (
        <>
        <section className="card" data-testid="settings-security">
          <h3>{t({ de: "Kontrolle", en: "Checking" })}</h3>
          <p className="hint">
            {t({
              de: "Nur zur Kontrolle. Für den Alltag brauchst du das nicht.",
              en: "For checking. Everyday use does not need this.",
            })}
          </p>
          <dl className="tech-dl" data-testid="settings-revision">
            <div>
              <dt>AES-256-GCM</dt>
              <dd>{t({ de: "Verschlüsselung auf diesem Gerät", en: "Encryption on this device" })}</dd>
            </div>
            <div>
              <dt>{t({ de: "Tresor-Stand", en: "Vault revision" })}</dt>
              <dd>revision {revision}</dd>
            </div>
            <div>
              <dt>Vault Key</dt>
              <dd>generation {vaultKeyVersion}</dd>
            </div>
          </dl>
        </section>
        <VaultHistoryPanel />
        <VaultSecurityReviewPanel
          entries={entries}
          health={health}
          leakCheckStatus={leakCheckStatus}
          onEdit={onEditEntry}
        />
        {familyRun && familyRun.entries === entries && <p role="status">{t({
          de: "Hausmeister · Lokale Prüfung abgeschlossen. Ähnliche Gruppen und ältere Einträge",
          en: "Housekeeper · Local check complete. Similar groups and older entries",
        })} · {familyRun.preview.summary.similarGroups} / {familyRun.preview.summary.stale}</p>}
        <VaultCleanupPanel entries={entries} onApply={onApplyCleanup} />
        <OpenCodeImport key={revision} />
        <VaultKeyCheckPanel entries={entries} />
        <VaultTollgatePanel />
        <VaultBackupPanel />
        </>
      ) : (
        <>
          <PullLocalVaultBanner />
          <SettingsPanel />
        </>
      )}
    </div>
  );
}
