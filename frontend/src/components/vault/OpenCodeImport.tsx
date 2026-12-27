import { useRef, useState, type ReactNode } from "react";
import { useApp } from "../../state/app-state.tsx";
import { useCopy } from "../../state/copy-mode.tsx";
import { readActiveOpenCodeRouter } from "../../modules/desktop-adapter/index.ts";
import { appendOpenCodeRouter } from "../../lib/opencode-router.ts";

export function OpenCodeImport(): ReactNode {
  const { vault, saveEntries } = useApp();
  const { t } = useCopy();
  const busy = useRef(false);
  const [notice, setNotice] = useState("");
  if (!vault || !("__TAURI_INTERNALS__" in window) || !navigator.platform.startsWith("Mac")) return null;
  async function run() {
    if (!vault || busy.current) return;
    busy.current = true;
    setNotice(t({de:"Prüfung läuft …",en:"Checking …"}));
    try {
      const next = appendOpenCodeRouter(vault.entries, await readActiveOpenCodeRouter());
      if (!next) {
        setNotice(t({de:"Bereits im Tresor oder Papierkorb.",en:"Already in vault or trash."}));
        return;
      }
      await saveEntries(next, vault);
      setNotice("");
    } catch {
      setNotice(t({de:"Übernahme unbestätigt. Bitte Tresor prüfen.",en:"Import unconfirmed. Check the vault."}));
    } finally { busy.current = false; }
  }
  return <section className="card">
    <p>{t({de:"Prüft nur den aktiven OpenRouter-Zugang von OpenCode 2 direkt bei OpenRouter. Fügt ihn bei Erfolg einmal hinzu. Bestehende Einträge bleiben erhalten.",
      en:"Checks only the active OpenCode 2 OpenRouter credential directly with OpenRouter. Adds it once on success. Existing entries are preserved."})}</p>
    <button type="button" disabled={busy.current} onClick={() => void run()}>
      {t({de:"OpenRouter aus OpenCode übernehmen",en:"Import OpenRouter from OpenCode"})}
    </button><span role="status">{notice}</span>
  </section>;
}
