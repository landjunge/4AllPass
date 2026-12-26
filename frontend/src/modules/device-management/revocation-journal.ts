import { readStorageOrigin } from "../../lib/storage-origin.ts";
import { deviceId } from "../devices/index.ts";
import type { RevokePhase } from "./hard-revoke-coordinator.ts";

export interface Receipt {
  targetDeviceId: string;
  phase: RevokePhase;
}

// Partition the local hint without storing account names, sessions or vault contents.
// This is not authorization. Only an explicit user action can resume a restored hint.
export async function revocationJournal(account: string, vault: string) {
  const origin = readStorageOrigin();
  const partition = JSON.stringify([origin, account, vault, deviceId()]);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(partition));
  const key = "4allpass.revoke.v1." + Array.from(new Uint8Array(hash),
    byte => byte.toString(16).padStart(2, "0")).join("");
  const fail = (): never => { throw new Error("Revocation checkpoint unavailable"); };
  const read = (): Receipt | null => {
    const raw = localStorage.getItem(key);
    if (raw === null) return null;
    let data: Partial<Receipt>;
    try { data = JSON.parse(raw); } catch { return fail(); }
    if (typeof data?.targetDeviceId !== "string" ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(data.targetDeviceId) ||
      (data.phase !== "revoke_pending" && data.phase !== "refresh_pending")) return fail();
    return { targetDeviceId: data.targetDeviceId, phase: data.phase };
  };
  return {
    read,
    available() {
      const probe = key + ".probe";
      localStorage.setItem(probe, "0".repeat(256));
      localStorage.removeItem(probe);
    },
    save({ targetDeviceId, phase }: Receipt) {
      const raw = JSON.stringify({ targetDeviceId, phase });
      localStorage.setItem(key, raw);
      if (localStorage.getItem(key) !== raw) fail();
    },
    finish(target: string) {
      if (read()?.targetDeviceId === target) localStorage.removeItem(key);
    },
    matches: () => readStorageOrigin() === origin,
  };
}

export type Journal = Awaited<ReturnType<typeof revocationJournal>>;
