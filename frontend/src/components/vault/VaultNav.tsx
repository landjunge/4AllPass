import type { ReactNode } from "react";
import { useCopy } from "../../state/copy-mode.tsx";
import type { SettingsPane, VaultListFilter, VaultTab } from "../../types/vault.ts";

type Item = { id: string; de: string; en: string; count?: number | undefined; current: boolean; run: () => void };

/** Left navigation: entry groups, vault, categories, security overview and trash. */
export function VaultNav({
  tab,
  filter,
  pane,
  counts,
  onFilter,
  onPane,
}: {
  tab: VaultTab;
  filter: VaultListFilter;
  pane: SettingsPane;
  counts: { all: number; favorites: number; trash: number; byKind: Record<string, number> };
  onFilter: (filter: VaultListFilter) => void;
  onPane: (pane: SettingsPane) => void;
}): ReactNode {
  const { t } = useCopy();
  const entriesView = tab === "entries";
  const pick = (id: VaultListFilter): Item["run"] => () => onFilter(id);
  const filterItem = (id: VaultListFilter, de: string, en: string, count?: number): Item => ({
    id: `nav-${id}`,
    de,
    en,
    count,
    current: entriesView && filter === id,
    run: pick(id),
  });
  const groups: Array<{ id: string; label?: { de: string; en: string }; items: Item[] }> = [
    {
      id: "entries",
      items: [
        filterItem("all", "Alle Einträge", "All entries", counts.all),
        filterItem("favorites", "Favoriten", "Favorites", counts.favorites),
      ],
    },
    {
      id: "categories",
      label: { de: "Kategorien", en: "Categories" },
      items: [
        filterItem("web", "Logins", "Logins", counts.byKind.web ?? 0),
        filterItem("api", "API-Keys", "API keys", counts.byKind.api ?? 0),
        filterItem("sftp", "Server", "Servers", counts.byKind.sftp ?? 0),
      ],
    },
    {
      id: "system",
      items: [
        {
          id: "nav-security",
          de: "Sicherheitsübersicht",
          en: "Security overview",
          current: tab === "settings" && pane === "security",
          run: () => onPane("security"),
        },
        {
          id: "nav-trash",
          de: "Papierkorb",
          en: "Trash",
          count: counts.trash,
          current: tab === "settings" && pane === "trash",
          run: () => onPane("trash"),
        },
      ],
    },
  ];
  return (
    <nav className="vault-nav" aria-label={t({ de: "Tresor-Navigation", en: "Vault navigation" })}>
      {groups.slice(0, 1).map(renderGroup)}
      <section className="vault-nav-group" aria-labelledby="nav-vaults-title">
        <h3 id="nav-vaults-title">{t({ de: "Tresore", en: "Vaults" })}</h3>
        <ul>
          <li>
            <span className="vault-nav-item" aria-current="true" data-testid="nav-vault-current">
              {t({ de: "Dieser Tresor", en: "This vault" })}
            </span>
          </li>
        </ul>
      </section>
      {groups.slice(1).map(renderGroup)}
    </nav>
  );

  function renderGroup(group: (typeof groups)[number]): ReactNode {
    const titleId = `nav-${group.id}-title`;
    return (
      <section
        key={group.id}
        className="vault-nav-group"
        aria-labelledby={group.label ? titleId : undefined}
      >
        {group.label ? <h3 id={titleId}>{t(group.label)}</h3> : null}
        <ul>
          {group.items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="vault-nav-item"
                aria-current={item.current ? "page" : undefined}
                data-testid={item.id}
                onClick={item.run}
              >
                <span>{t({ de: item.de, en: item.en })}</span>
                {item.count !== undefined ? <span className="vault-nav-count">{item.count}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  }
}
