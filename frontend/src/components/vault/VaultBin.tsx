import { useRef, useState } from "react";
import { api, type TrashedVault } from "../../lib/api.ts";
import { useApp } from "../../state/app-state.tsx";
import { useCopy } from "../../state/copy-mode.tsx";

export function VaultBin() {
  const { t } = useCopy();
  const { email, vaults } = useApp();
  const [rows, setRows] = useState<TrashedVault[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const password = useRef<HTMLInputElement>(null);

  async function run(task: (confirmation: string) => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await task(password.current?.value ?? "");
    } catch {
      setFailed(true);
    } finally {
      if (password.current) password.current.value = "";
      setBusy(false);
    }
  }

  function decide(action: "move" | "restore" | "purge", id: string, ticket: string, revision: number) {
    const prompt = action === "move"
      ? t({ de: "Ganzen Tresor für 14 Tage in den Papierkorb legen?", en: "Move entire vault to trash for 14 days?" })
      : action === "purge"
      ? t({ de: "Tresor samt Verlauf sofort aus der Datenbank entfernen? Das ist nicht umkehrbar.",
        en: "Remove vault and history from the database now? This cannot be undone." })
      : t({ de: "Tresor wiederherstellen?", en: "Restore vault?" });
    if (!window.confirm(prompt + "\n" + id)) return;
    void run(async confirmation => {
      if (action === "move") await api.trashVault(id, revision, confirmation);
      else await api.decideVault(id, ticket, action, confirmation);
      window.location.reload();
    });
  }

  return <details onToggle={event => {
    if (!event.currentTarget.open && password.current) password.current.value = "";
  }}>
    <summary>{t({ de: "Tresore verwalten und wiederherstellen", en: "Manage and restore vaults" })}</summary>
    {api.cleanupUnconfirmed() && <p role="alert">{t({ de: "Lokale Bereinigung unbestätigt. Beim erneuten Laden wird sie wieder geprüft.",
      en: "Local cleanup unconfirmed. It will be checked again when reloading." })}</p>}
    <p>{t({ de: "14 Tage wiederherstellbar. Danach wird der Datenbankbestand samt Verlauf entfernt. Kopien und Backups sind nicht geprüft.",
      en: "Restorable for 14 days. Database records and history are then removed. Copies and backups are unverified." })}</p>
    <button disabled={busy} onClick={() => void run(async () => setRows(await api.listTrashedVaults()))}>
      {t({ de: "Tresor-Papierkorb laden", en: "Load vault trash" })}
    </button>
    {rows && <>
      {email !== "local@127.0.0.1" && <label>{t({ de: "Kontopasswort zur Bestätigung", en: "Account password for confirmation" })}
        <input ref={password} type="password" autoComplete="off" disabled={busy} />
      </label>}
      {vaults.map(v => <p key={v.vaultId}>{v.vaultId}{" "}
        <button disabled={busy || !v.activeRevision} onClick={() => decide("move", v.vaultId, "", v.activeRevision ?? 0)}>
          {t({ de: "In den Papierkorb", en: "Move to trash" })}</button></p>)}
      {!rows.length && <p>{t({ de: "Papierkorb leer", en: "Trash is empty" })}</p>}
      {rows.length > 0 && <button disabled={busy} onClick={() => {
        if (!window.confirm(t({ de: "Alle angezeigten Tresore samt Verlauf unwiderruflich aus der Datenbank entfernen?",
          en: "Remove all listed vaults and their history from the database? This cannot be undone." }) + "\n" +
            rows.map(v => v.vaultId).join("\n"))) return;
        void run(async password => {
          await api.emptyVaultTrash(rows, password);
          window.location.reload();
        });
      }}>{t({ de: "Tresor-Papierkorb leeren", en: "Empty vault trash" })}</button>}
      {rows.map(v => <p key={v.ticket}>{v.vaultId} · {new Date(v.expiresAt).toLocaleString()}{" "}
        <button disabled={busy || Date.now() >= v.expiresAt} onClick={() => decide("restore", v.vaultId, v.ticket, 0)}>
          {t({ de: "Wiederherstellen", en: "Restore" })}</button>
        <button disabled={busy} onClick={() => decide("purge", v.vaultId, v.ticket, 0)}>
          {t({ de: "Jetzt entfernen", en: "Remove now" })}</button></p>)}
    </>}
    {failed && <p role="alert">{t({ de: "Ergebnis unklar. Bestand neu laden und prüfen.",
      en: "Outcome unclear. Reload and verify the vault list." })}</p>}
  </details>;
}
