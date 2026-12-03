import { useState, type ReactNode } from "react";
import { buildBackupPackage, downloadBackupFile } from "../../lib/backup.ts";
import type { Line } from "../../lib/copy-mode.ts";
import { useApp } from "../../state/app-state.tsx";
import { useCopy } from "../../state/copy-mode.tsx";

/**
 * Management menu, separate from the entry navigation: import a file, export an
 * encrypted backup, open the settings. Export is the existing ciphertext-only
 * backup, never a plaintext file.
 */
export function VaultManageMenu({
  settingsOpen,
  onImportFile,
  onOpenSettings,
}: {
  settingsOpen: boolean;
  onImportFile: (file: File) => void;
  onOpenSettings: () => void;
}): ReactNode {
  const { t } = useCopy();
  const { vault } = useApp();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Line | null>(null);

  async function exportBackup(): Promise<void> {
    if (!vault) return;
    setBusy(true);
    setNotice(null);
    try {
      downloadBackupFile(await buildBackupPackage(vault));
      setNotice({
        de: "Export gestartet: verschlüsselte Sicherung, ohne Passwörter im Klartext.",
        en: "Export started: encrypted backup, no plaintext passwords.",
      });
    } catch {
      setNotice({ de: "Export fehlgeschlagen.", en: "Export failed." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <nav className="vault-nav vault-manage" aria-label={t({ de: "Verwaltung", en: "Management" })}>
      <section className="vault-nav-group">
        <h3>{t({ de: "Verwaltung", en: "Management" })}</h3>
        <ul>
          <li>
            <label
              className="vault-nav-item"
              title={t({
                de: "Bitwarden, 1Password, KeePass, CSV oder eine 4AllPass-Share-Datei. Die Datei bleibt auf diesem Gerät.",
                en: "Bitwarden, 1Password, KeePass, CSV, or a 4AllPass share file. The file stays on this device.",
              })}
            >
              <span>{t({ de: "Import", en: "Import" })}</span>
              <input
                type="file"
                className="sr-only"
                accept=".json,.csv,.xml,.1pif,application/json,text/csv,application/xml,text/xml"
                data-testid="import-file"
                aria-label={t({ de: "Datei importieren", en: "Import file" })}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) onImportFile(file);
                }}
              />
            </label>
          </li>
          <li>
            <button
              type="button"
              className="vault-nav-item"
              data-testid="manage-export"
              disabled={busy || !vault}
              onClick={() => void exportBackup()}
            >
              <span>{t({ de: "Export (verschlüsselt)", en: "Export (encrypted)" })}</span>
            </button>
          </li>
          <li>
            <button
              type="button"
              className="vault-nav-item"
              data-testid="manage-settings"
              aria-current={settingsOpen ? "page" : undefined}
              onClick={onOpenSettings}
            >
              <span>{t({ de: "Einstellungen", en: "Settings" })}</span>
            </button>
          </li>
        </ul>
        <span className="hint" data-testid="manage-notice" aria-live="polite">
          {notice ? t(notice) : ""}
        </span>
      </section>
    </nav>
  );
}
