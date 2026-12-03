import type { VaultEntry } from "../../types/vault.ts";
import { serviceBoundaryOf } from "./cleanup.ts";

/** "recent" keeps the grouped default view (favorites, attention, recent). */
export type VaultSort = "recent" | "name" | "username";

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

function nameOf(entry: VaultEntry): string {
  return entry.title.trim();
}

function userOf(entry: VaultEntry): string {
  return (entry.username || entry.account).trim();
}

/** Empty values sort last; ties break on title, then id, so the order is stable. */
function byField(field: (entry: VaultEntry) => string) {
  return (a: VaultEntry, b: VaultEntry): number => {
    const left = field(a);
    const right = field(b);
    if (!left !== !right) return left ? -1 : 1;
    return (
      collator.compare(left, right) ||
      collator.compare(nameOf(a), nameOf(b)) ||
      a.id.localeCompare(b.id)
    );
  };
}

export function sortVaultEntries(entries: readonly VaultEntry[], sort: VaultSort): VaultEntry[] {
  const copy = [...entries];
  if (sort === "name") return copy.sort(byField(nameOf));
  if (sort === "username") return copy.sort(byField(userOf));
  return copy;
}

/**
 * Ids of entries that describe the same service and account (same kind, protocol,
 * port, host and identity as in `serviceBoundaryOf`). Only boundaries are compared,
 * never passwords, and no secret is part of the result. Entries without a
 * determinable boundary are never marked.
 */
export function duplicateEntryIds(entries: readonly VaultEntry[]): Set<string> {
  const buckets = new Map<string, string[]>();
  for (const entry of entries) {
    const boundary = serviceBoundaryOf(entry);
    if (!boundary) continue;
    const key = [boundary.kind, boundary.protocol, boundary.port, boundary.host, boundary.identity].join("\u0000");
    const bucket = buckets.get(key);
    if (bucket) bucket.push(entry.id);
    else buckets.set(key, [entry.id]);
  }
  const result = new Set<string>();
  for (const ids of buckets.values()) if (ids.length > 1) for (const id of ids) result.add(id);
  return result;
}
