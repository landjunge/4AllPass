import { previewCleanup, type CleanupRun } from "./cleanup.ts";
import type { VaultEntry } from "../../types/vault.ts";

export interface CleanupScope { account: string; owner: string; vault: string }

// Session objects remain in the unlocked client. Neither callback accepts vault data.
export async function personalPreview(
  session: { vaultId: string }, entries: VaultEntry[], current: () => boolean,
  scope: () => Promise<CleanupScope | null>, owner: () => Promise<string>,
): Promise<CleanupRun | null> {
  if (!current()) return null;
  const permission = await scope();
  if (!current() || !permission || !permission.account || !permission.owner ||
      permission.vault !== session.vaultId) return null;
  const authenticated = await owner();
  if (!current() || authenticated !== permission.owner) return null;
  const latest = await scope();
  if (!current() || latest?.account !== permission.account ||
      latest.owner !== authenticated || latest.vault !== session.vaultId) return null;
  return { entries, preview: previewCleanup(entries) };
}
