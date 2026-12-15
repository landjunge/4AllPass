import type { ReactNode } from "react";
import { useCopy } from "../../state/copy-mode.tsx";
import type { VaultTab } from "../../types/vault.ts";

const LABELS: Record<VaultTab, { de: string; en: string }> = {
  entries: { de: "Tresor", en: "Vault" },
  browser: { de: "Browser", en: "Browser" },
  access: { de: "Zugriff", en: "Access" },
  settings: { de: "Einstellungen", en: "Settings" },
};
const TABS: VaultTab[] = ["entries", "browser", "access", "settings"];

export function vaultTabLabel(tab: VaultTab) {
  return LABELS[tab];
}

export function VaultTabs({
  tab,
  revision,
  vaultKeyVersion,
  onChange,
}: {
  tab: VaultTab;
  revision: number;
  vaultKeyVersion: number;
  onChange: (tab: VaultTab) => void;
}): ReactNode {
  const { t } = useCopy();
  return (
    <nav className="tabs vault-primary-nav" aria-label={t({ de: "Hauptbereiche", en: "Main" })}>
      {TABS.map((id) => (
        <button
          key={id}
          type="button"
          id={`fourallpass-section-${id}`}
          aria-label={`4AllPass · ${t(vaultTabLabel(id))}`}
          className={tab === id ? "active" : ""}
          aria-current={tab === id ? "page" : undefined}
          onClick={() => onChange(id)}
          data-testid={`tab-${id}`}
          title={t(vaultTabLabel(id))}
        >
          {t(vaultTabLabel(id))}
        </button>
      ))}
      <span className="sr-only" data-testid="revision">
        revision {revision} · vault key v{vaultKeyVersion}
      </span>
    </nav>
  );
}
