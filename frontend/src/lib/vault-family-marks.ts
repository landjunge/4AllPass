import { asVaultId } from "./active-vault.ts";

export const FAMILY_VAULT_SLOTS = ["K1", "K2", "K3"] as const;
export type FamilyVaultSlot = (typeof FAMILY_VAULT_SLOTS)[number];

export async function familyVaultPreferenceKey(
  authority: string,
  account: string,
  vaultId: string,
): Promise<string | null> {
  const id = asVaultId(vaultId)?.toLowerCase();
  if (!id || !account.trim()) return null;
  let origin: URL;
  try {
    origin = new URL(authority);
  } catch {
    return null;
  }
  if (!["http:", "https:"].includes(origin.protocol) || origin.username || origin.password) {
    return null;
  }
  const scope = new TextEncoder().encode(JSON.stringify([origin.origin, account, id]));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", scope));
  const scopeKey = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return "4allpass.family-vault-marks.v1." + scopeKey;
}

export function readFamilyVaultMarks(key: string): FamilyVaultSlot[] {
  return FAMILY_VAULT_SLOTS.filter((slot) => localStorage.getItem(`${key}.${slot}`) === "1");
}

export function toggleFamilyVaultMark(key: string, slot: FamilyVaultSlot): FamilyVaultSlot[] {
  const slotKey = `${key}.${slot}`;
  if (localStorage.getItem(slotKey) === "1") localStorage.removeItem(slotKey);
  else localStorage.setItem(slotKey, "1");
  return readFamilyVaultMarks(key);
}
