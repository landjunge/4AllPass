import { useState, type CSSProperties, type ReactNode } from "react";
import { useApp } from "../../state/app-state.tsx";
import { useCopy } from "../../state/copy-mode.tsx";
import { vaultColor, vaultLabel } from "../../lib/vault-card.ts";
import { CreateVaultPage } from "../../pages/CreateVaultPage.tsx";
import { UnlockPage } from "../../pages/UnlockPage.tsx";

function accent(id: string): CSSProperties {
  return { "--vault-color": vaultColor(id) } as CSSProperties;
}
export function VaultBadge(): ReactNode {
  const { activeVaultId } = useApp();
  const { lang, t } = useCopy();
  return activeVaultId ? <span className="vault-badge" style={accent(activeVaultId)}
    title={t({de:"Zum Wechseln den Tresor sperren", en:"Lock the vault to switch"})}>
    {vaultLabel(activeVaultId, lang === "de")}
  </span> : null;
}

export function VaultChooser(): ReactNode {
  const { email, vaults, activeVaultId, selectVault, lockState } = useApp();
  const { t, lang } = useCopy();
  const [creating, setCreating] = useState(false);
  const [switching, setSwitching] = useState(false);
  const busy = switching || lockState !== "LOCKED";
  if (creating) return <>
    <button className="secondary" disabled={busy} onClick={() => setCreating(false)}>
      {t({de:"Zurück zur Tresorauswahl", en:"Back to vaults"})}
    </button>
    <CreateVaultPage />
  </>;
  return <>
    <div className="vault-choices" role="group" aria-label={t({de:"Tresor auswählen", en:"Choose vault"})}>
      {vaults.map(({vaultId, createdAt}) => (
        <button key={vaultId} type="button" className="vault-choice" style={accent(vaultId)}
          aria-pressed={vaultId === activeVaultId} disabled={busy}
          onClick={async () => {
            if (vaultId === activeVaultId) return;
            setSwitching(true);
            try { await selectVault(vaultId); } finally { setSwitching(false); }
          }}>
          <strong>{vaultId === activeVaultId ? "✓ " : ""}{vaultLabel(vaultId, lang === "de")}</strong>
          <small>{new Date(createdAt).toLocaleDateString(lang)}</small>
        </button>
      ))}
      {email && email !== "local@127.0.0.1" ?
        <button type="button" className="secondary" disabled={busy} onClick={() => setCreating(true)}>
          {t({de:"+ Neuer Tresor", en:"+ New vault"})}
        </button> : null}
    </div>
    {!switching && activeVaultId ? <UnlockPage key={activeVaultId} /> : null}
  </>;
}
