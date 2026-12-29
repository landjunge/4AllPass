import { useApp } from "../../state/app-state.tsx";
import { useRef, useState, type ReactNode } from "react";
import { useCopy } from "../../state/copy-mode.tsx";
import type { VaultEntry } from "../../types/vault.ts";

/**
 * P0 #279 "Papierkorb". Trashed entries stay client-side encrypted and part
 * of the committed, sealed snapshot — this panel only shows/restores/purges
 * them; it never touches history or sync directly. One question per action:
 * restore brings the entry back, purge is the conscious, final step that
 * actually removes it (a second explicit confirm, never a single click).
 */
export function VaultTrashPanel({
  entries,
  busy,
  onRestore,
  onPurge,
}: {
  entries: VaultEntry[];
  busy: boolean;
  onRestore: (entry: VaultEntry) => void;
  onPurge: (entry: VaultEntry | null, password: string) => void;
}): ReactNode {
  const { t } = useCopy();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const untitled = t({ de: "Ohne Titel", en: "Untitled" });

  function formatWhen(iso: string): string {
    const when = new Date(iso);
    if (Number.isNaN(when.getTime())) return iso;
    return when.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  }

  const { email } = useApp();
  const password = useRef<HTMLInputElement>(null);
  function purge(entry: VaultEntry | null) {
    onPurge(entry, password.current?.value ?? "");
    if (password.current) password.current.value = "";
  }

  return (
    <section className="card" data-testid="settings-trash">
      <h3>{t({ de: "Papierkorb", en: "Trash" })}</h3>
      <p className="hint">
        {t({
          de: "14 Tage wiederherstellbar. Bereinigung benötigt einen geöffneten Tresor, bei Serverkonten zusätzlich das Kontopasswort. Externe Kopien ungeprüft.",
          en: "Restorable for 14 days. Cleanup requires an open vault and, for server accounts, the account password. External copies unverified.",
        })}
      </p>

      {entries.length === 0 ? (
        <p className="muted" data-testid="trash-empty">
          {t({ de: "Der Papierkorb ist leer.", en: "The trash is empty." })}
        </p>
      ) : (
        <ul className="history-list" data-testid="trash-list">
          {entries.map((entry) => (
            <li key={entry.id}>
              <span className="history-entry-line">
                <strong>{entry.title || untitled}</strong>
                {entry.host || entry.domain ? (
                  <span className="muted"> · {entry.host || entry.domain}</span>
                ) : null}
                {entry.deletedAt ? (
                  <span className="muted small">
                    {" · "}
                    {t({ de: "gelöscht ", en: "deleted " })}
                    {formatWhen(entry.deletedAt)}
                  </span>
                ) : null}
              </span>
              {confirmId === entry.id ? (
                <span className="device-actions">
                  <span className="muted small" data-testid={`trash-confirm-text-${entry.id}`}>
                    {t({
                      de: "Auch aus früheren Versionen entfernen? Externe Kopien ungeprüft.",
                      en: "Remove from all revisions? External copies unverified.",
                    })}
                  </span>
                  <button
                    type="button"
                    className="danger"
                    data-testid={`trash-purge-confirm-${entry.id}`}
                    disabled={busy}
                    onClick={() => {
                      purge(entry);
                      setConfirmId(null);
                    }}
                  >
                    {t({ de: "Ja, aus dem Verlauf entfernen", en: "Yes, remove from history" })}
                  </button>
                  <button
                    type="button"
                    className="link"
                    disabled={busy}
                    onClick={() => setConfirmId(null)}
                  >
                    {t({ de: "Abbrechen", en: "Cancel" })}
                  </button>
                </span>
              ) : (
                <span className="device-actions">
                  <button
                    type="button"
                    className="link"
                    data-testid={`trash-restore-${entry.id}`}
                    disabled={busy || Date.parse(entry.purgeAfter ?? "") <= Date.now()}
                    onClick={() => onRestore(entry)}
                  >
                    {t({ de: "Wiederherstellen", en: "Restore" })}
                  </button>
                  <button
                    type="button"
                    className="danger"
                    data-testid={`trash-purge-${entry.id}`}
                    disabled={busy}
                    onClick={() => setConfirmId(entry.id)}
                  >
                    {t({ de: "Aus dem Verlauf entfernen", en: "Remove from history" })}
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {entries.length > 0 && <>
        {email !== "local@127.0.0.1" && <label>
          {t({ de: "Kontopasswort für das Entfernen", en: "Account password for removal" })}
          <input type="password" autoComplete="off" ref={password} disabled={busy} />
        </label>}
        <button type="button" className="danger" disabled={busy} onClick={() => {
          if (window.confirm(t({de: "Alle Einträge im Papierkorb aus dem gesamten Verlauf entfernen?",
            en: "Remove all trashed entries from the entire history?"}))) purge(null);
        }}>{t({de: "Papierkorb leeren", en: "Empty trash"})}</button>
      </>}
    </section>
  );
}
