import { useState, type FormEvent, type ReactNode } from "react";
import { useApp } from "../../state/app-state.tsx";
import { useCopy } from "../../state/copy-mode.tsx";
import { vaultLabel } from "../../lib/vault-card.ts";

export function PullLocalVaultBanner(): ReactNode {
  const { email, localStore, vaults, activeVaultId, lockState, pullLocalIntoOpenVault } = useApp();
  const { t, lang } = useCopy();
  const [password, setPassword] = useState("");
  const [chosen, setChosen] = useState("");
  const [busy, setBusy] = useState(false);
  if (!email || email === "local@127.0.0.1" || !activeVaultId || lockState !== "UNLOCKED") return null;
  const local = localStore?.hasLocalVault;
  const sources = local ? [localStore.localVaultId] : vaults.map(v => v.vaultId);
  const ids = sources.filter((id): id is string => !!id && id !== activeVaultId);
  if (!ids.length) return null;
  const source = ids.length === 1 ? ids[0] : ids.find(id => id === chosen);
  const label = (id: string) => vaultLabel(id, lang === "de");

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!source || !password || busy) return;
    setBusy(true);
    try { await pullLocalIntoOpenVault(password, source); }
    finally { setPassword(""); setBusy(false); }
  }
  return <details className="card vault-transfer" onToggle={e => {
    if (!e.currentTarget.open) { setPassword(""); setChosen(""); }
  }}>
    <summary>{local ? t({de:"Lokalen Tresor ins Konto übernehmen", en:"Move local vault to account"})
      : t({de:"Einträge aus einem anderen Tresor kopieren", en:"Copy entries from another vault"})}</summary>
    <form data-testid="pull-local-banner" onSubmit={e => void submit(e)}>
      <p>{t({de:"Ziel", en:"Destination"})} · <strong>{label(activeVaultId)}</strong></p>
      {local ? <p>{t({
        de:"4AllPass ordnet alle lokalen Tresore auf diesem Mac deinem Konto zu, bevor es das Passwort prüft. Auch bei einem falschen Passwort bleibt die Zuordnung bestehen.",
        en:"4AllPass moves all local vaults on this Mac to your account before checking the password. They stay linked even if the password is wrong.",
      })}</p> : null}
      <label>{t({de:"Quelle", en:"Source"})}
        <select disabled={busy || ids.length === 1} value={source ?? ""} required
          onChange={e => { setPassword(""); setChosen(e.target.value); }}>
          {ids.length > 1 ? <option value="">{t({de:"Tresor auswählen", en:"Choose vault"})}</option> : null}
          {ids.map(id => <option key={id} value={id}>{label(id)}</option>)}
        </select>
      </label>
      <p>{t({de:"Mit dem Passwort der Quelle liest 4AllPass die Einträge und kopiert sie in den geöffneten Tresor. Die Quelle bleibt erhalten.",
        en:"4AllPass uses the source password to read the entries and copy them into the open vault. The source is kept."})}</p>
      <label>{t({de:"Passwort des Quelltresors", en:"Source vault password"})}
        <input type="password" autoComplete="off" disabled={!source || busy} data-testid="pull-local-password"
          value={password} onChange={e => setPassword(e.target.value)} required />
      </label>
      <button type="submit" className="primary" disabled={busy || !password || !source} data-testid="pull-local-submit">
        {local ? t({de:"Zuordnen und Einträge kopieren", en:"Link and copy entries"})
          : t({de:"Einträge kopieren", en:"Copy entries"})}
      </button>
    </form>
  </details>;
}
