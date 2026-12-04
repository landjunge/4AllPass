import type { ReactNode } from "react";
import { useCopy } from "../../state/copy-mode.tsx";
import type { EntryKind, VaultListFilter } from "../../types/vault.ts";
import type { VaultSort } from "../../utils/vault/list-order.ts";

const FILTERS: Array<{ id: VaultListFilter; de: string; en: string }> = [
  { id: "all", de: "Alle", en: "All" },
  { id: "favorites", de: "Favoriten", en: "Favorites" },
  { id: "web", de: "Logins", en: "Logins" },
  { id: "api", de: "API-Keys", en: "API keys" },
  { id: "sftp", de: "Server", en: "Servers" },
  { id: "weak", de: "Kurz", en: "Short" },
];

export function VaultSearchAndFilters({
  searchField,
  showCategoryFilters,
  kind,
  sort,
  onKindChange,
  onSortChange,
  onAdd,
}: {
  searchField?: ReactNode;
  showCategoryFilters: boolean;
  kind: VaultListFilter;
  sort: VaultSort;
  onKindChange: (kind: VaultListFilter) => void;
  onSortChange: (sort: VaultSort) => void;
  onAdd: (kind?: EntryKind) => void;
}): ReactNode {
  const { t } = useCopy();
  const addTip = t({
    de: "Neuen Website-Login anlegen. Weitere Arten über +.",
    en: "Create a new website login. More types via +.",
  });
  const filters = showCategoryFilters
    ? FILTERS
    : FILTERS.filter(({ id }) => id === "weak");
  return (
    <div className="list-sticky">
      <div className="list-header">
        {searchField}
        <div className="add-split">
          <button
            type="button"
            className="primary"
            onClick={() => onAdd("web")}
            data-testid="new-entry"
            title={addTip}
          >
            {t({ de: "+ Login hinzufügen", en: "+ Add login" })}
          </button>
          <details className="add-more">
            <summary
              aria-label={t({ de: "Weitere Arten", en: "More types" })}
              title={t({
                de: "API-Key oder Server-Zugang statt Website-Login",
                en: "API key or server login instead of a website login",
              })}
            >
              +
            </summary>
            <button type="button" onClick={() => onAdd("api")} title={t({ de: "Token oder API-Key", en: "Token or API key" })}>
              API-Key
            </button>
            <button
              type="button"
              onClick={() => onAdd("sftp")}
              title={t({ de: "SSH, SFTP oder FTP-Zugang", en: "SSH, SFTP, or FTP login" })}
            >
              {t({ de: "Server-Zugang", en: "Server login" })}
            </button>
          </details>
        </div>
      </div>
      <div className="kind-filters" role="group" aria-label={t({ de: "Filter", en: "Filters" })}>
        {filters.map((item) => (
          <button
            key={item.id}
            type="button"
            className={kind === item.id ? "chip active" : "chip"}
            aria-pressed={kind === item.id}
            onClick={() => onKindChange(item.id === "weak" && kind === "weak" ? "all" : item.id)}
          >
            {t({ de: item.de, en: item.en })}
          </button>
        ))}
        <label className="sort-field">
          <span className="sr-only">{t({ de: "Sortierung", en: "Sort by" })}</span>
          <select
            value={sort}
            data-testid="list-sort"
            aria-label={t({ de: "Sortierung", en: "Sort by" })}
            onChange={(event) => onSortChange(event.target.value as VaultSort)}
          >
            <option value="recent">{t({ de: "Zuletzt geändert", en: "Last changed" })}</option>
            <option value="name">{t({ de: "Name A–Z", en: "Name A–Z" })}</option>
            <option value="username">{t({ de: "Benutzername A–Z", en: "Username A–Z" })}</option>
          </select>
        </label>
      </div>
    </div>
  );
}

export function VaultSearchField({ query, onQueryChange }: {
  query: string;
  onQueryChange: (query: string) => void;
}): ReactNode {
  const { t } = useCopy();
  return (
    <label className="search-field">
      <span className="sr-only">{t({ de: "Suchen", en: "Search" })}</span>
      <input
        type="search"
        placeholder={t({ de: "Tresor durchsuchen", en: "Search vault" })}
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        title={t({
          de: "Suche in Name, Benutzername, URL, Anbieter und Host.",
          en: "Search name, username, URL, provider, and host.",
        })}
      />
    </label>
  );
}
