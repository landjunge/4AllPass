import { useMemo, useState } from "react";
import type { VaultEntry, VaultListFilter } from "../../types/vault.ts";
import { duplicateEntryIds, sortVaultEntries, type VaultSort } from "../../utils/vault/list-order.ts";
import { filterVaultEntries } from "../../utils/vault/search.ts";
import { countWeakSecrets } from "../../utils/vault/strength.ts";

export function useVaultSearch(entries: VaultEntry[]): {
  query: string;
  setQuery: (query: string) => void;
  kind: VaultListFilter;
  setKind: (kind: VaultListFilter) => void;
  sort: VaultSort;
  setSort: (sort: VaultSort) => void;
  filtered: VaultEntry[];
  duplicates: ReadonlySet<string>;
  weakCount: number;
} {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<VaultListFilter>("all");
  const [sort, setSort] = useState<VaultSort>("recent");
  const filtered = useMemo(
    () => sortVaultEntries(filterVaultEntries(entries, query, kind), sort),
    [entries, query, kind, sort],
  );
  const duplicates = useMemo(() => duplicateEntryIds(entries), [entries]);
  const weakCount = useMemo(
    () => countWeakSecrets(entries.map((entry) => entry.password)),
    [entries],
  );
  return { query, setQuery, kind, setKind, sort, setSort, filtered, duplicates, weakCount };
}
