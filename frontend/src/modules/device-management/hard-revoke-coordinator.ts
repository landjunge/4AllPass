import type { Journal, revocationJournal } from "./revocation-journal.ts";
import { api, type DeviceSummary } from "../../lib/api.ts";
import { deviceId } from "../devices/index.ts";
import { hardRevokeDevice, lock, type UnlockedVault } from "../../lib/vault-session.ts";
import type { CommittedHardRevoke } from "../../lib/hard-revoke-result.ts";
import { feedbackError, type NoticeCode } from "../feedback/index.ts";

export type RevokePhase = "revoke_pending" | "refresh_pending";
export interface RevokeProgress { phase: RevokePhase; busy: boolean; restoredTarget?: string; checkpointFailed?: boolean }

interface Callbacks {
  currentVault(): UnlockedVault | null;
  getActiveVaultId(): string | null;
  getAccountEmail(): string | null;
  replaceUnlockedVault(next: UnlockedVault | null): void;
  setDeviceUnlockAvailable(available: boolean): void;
  setDevices(devices: DeviceSummary[]): void;
  showNotice(code: NoticeCode): void;
  progress(progress: RevokeProgress | null): void;
}

// These are the productive dependencies; injection exercises the same caller
// ordering without substituting a second state machine in tests.
const defaults = { commit: hardRevokeDevice, revoke: api.revokeDevice, list: api.listDevices };

export function createHardRevokeCoordinator(
  callbacks: () => Callbacks,
  dependencies = defaults,
  journalFor?: typeof revocationJournal,
) {
  let generation = 0;
  let rotation: object | null = null;
  type Pending = {
    vaultId: string;
    targetDeviceId: string;
    phase: RevokePhase;
    journal?: Journal;
    restored?: boolean;
    failed?: boolean;
    attempted?: boolean;
    account: string | null;
  };
  let pending: Pending | null = null;
  let reconciling = false;

  function clear(): void {
    generation++;
    rotation = null;
    pending = null;
    reconciling = false;
    callbacks().progress(null);
  }

  function progress(task: Pending, busy: boolean) {
    callbacks().progress({
      phase: task.phase, busy,
      ...(task.restored ? { restoredTarget: task.targetDeviceId } : {}),
      ...(task.failed ? { checkpointFailed: true } : {}),
    });
  }

  function checkpoint(task: Pending) {
    try { task.journal?.save(task); }
    catch { task.failed = true; }
  }

  async function restore() {
    const vaultId = callbacks().getActiveVaultId();
    const account = callbacks().getAccountEmail();
    if (pending?.restored && (pending.vaultId !== vaultId || pending.account !== account)) clear();
    if (!journalFor || !vaultId || !account || pending || rotation) return;
    const ticket = generation;
    const valid = () => ticket === generation && !pending && !rotation &&
      callbacks().getActiveVaultId() === vaultId && callbacks().getAccountEmail() === account;
    let journal: Journal;
    try {
      journal = await journalFor(account, vaultId);
      if (!valid() || !journal.matches()) return;
      const saved = journal.read();
      if (!saved) return;
      pending = { ...saved, vaultId, account, journal, restored: true };
    } catch {
      if (valid()) callbacks().progress({phase: "revoke_pending", busy: false, checkpointFailed: true});
      return;
    }
    progress(pending, false);
  }

  async function reconcile(): Promise<void> {
    if (!pending || reconciling) return;
    const task = pending;
    const ticket = generation;
    const valid = () => generation === ticket && pending === task &&
      callbacks().getAccountEmail() === task.account && task.journal?.matches() !== false &&
      (!task.restored || callbacks().getActiveVaultId() === task.vaultId);
    if (!valid()) return;
    reconciling = true;
    progress(task, true);
    try {
      if ((task.restored || task.attempted) && task.phase === "revoke_pending") {
        const rows = await dependencies.list(task.vaultId);
        if (!valid()) return;
        const matches = rows.filter(row => row.deviceId === task.targetDeviceId);
        if (matches.length !== 1 || matches[0]!.hasDeviceEnvelope !== false) return;
        if (matches[0]!.revokedAt) {
          task.phase = "refresh_pending";
          checkpoint(task);
        } else if (matches[0]!.revokedAt !== null) return;
      }
      if (task.phase === "revoke_pending") {
        task.attempted = Boolean(task.journal);
        await dependencies.revoke(task.vaultId, task.targetDeviceId);
        if (!valid()) return;
        // DELETE is acknowledged. A failed GET must never repeat the rotation
        // or misreport metadata revocation as still uncommitted.
        task.phase = "refresh_pending";
        checkpoint(task);
        progress(task, true);
      }
      const devices = await dependencies.list(task.vaultId);
      if (!valid()) return;
      if (task.journal) {
        const rows = devices.filter(row => row.deviceId === task.targetDeviceId);
        if (rows.length !== 1 || !rows[0]!.revokedAt) return;
        task.journal.finish(task.targetDeviceId);
      }
      if (callbacks().getActiveVaultId() === task.vaultId) callbacks().setDevices(devices);
      pending = null;
      callbacks().progress(null);
      if (!task.restored) callbacks().showNotice("vault_key_rotated");
    } catch {
      // Fixed, persistent DE/EN partial-completion text is rendered from phase.
      // Never expose server bodies or turn an acknowledged CAS into a retry.
    } finally {
      if (generation === ticket) {
        reconciling = false;
        if (pending === task) progress(task, false);
      }
    }
  }

  async function hardRevoke(targetDeviceId: string, masterPassword: string, recoveryKeyText?: string): Promise<void> {
    if (rotation || pending) throw feedbackError("hard_revoke_pending");
    const current = callbacks().currentVault();
    if (!current) throw feedbackError("vault_locked");
    const token = {};
    rotation = token;
    const ticket = generation;
    const account = callbacks().getAccountEmail();
    const valid = () => generation === ticket && callbacks().getAccountEmail() === account;
    try {
      let journal: Journal | undefined;
      if (journalFor) {
        if (!account) throw feedbackError("not_signed_in");
        journal = await journalFor(account, current.vaultId);
        if (!valid() || callbacks().currentVault() !== current || !journal.matches()) return;
        if (journal.read()) throw feedbackError("hard_revoke_pending");
        journal.available();
      }
      let committed: CommittedHardRevoke;
      try {
        committed = await dependencies.commit(current, {
          targetDeviceId, masterPassword, ...(recoveryKeyText ? { recoveryKeyText } : {}),
        });
      } catch (error) {
        if (valid()) throw error;
        return;
      }
      const task: Pending = {
        vaultId: current.vaultId, targetDeviceId: committed.targetDeviceId,
        phase: "revoke_pending", account, ...(journal ? { journal } : {}),
      };
      checkpoint(task);
      if (!valid() || journal?.matches() === false) {
        lock(committed.vault);
        return;
      }
      // Adopt (or self-lock) BEFORE the first fallible metadata request.
      // A lock/vault switch while CAS was in flight must never reopen the UI.
      if (callbacks().currentVault() === current) {
        callbacks().replaceUnlockedVault(committed.selfRevoked ? null : committed.vault);
      } else {
        lock(committed.vault);
      }
      // A user may already have pressed Lock while the CAS was in flight.
      // Keep that context locked and remove its now-absent device-unlock offer.
      if (callbacks().getActiveVaultId() === current.vaultId && (committed.selfRevoked || !committed.vault.envelopes.some(
        (env) => env.type === "device" && env.deviceId === deviceId(),
      ))) callbacks().setDeviceUnlockAvailable(false);
      pending = task;
      void reconcile();
    } finally {
      if (rotation === token) rotation = null;
    }
  }

  return { hardRevoke, reconcile, clear, restore };
}
