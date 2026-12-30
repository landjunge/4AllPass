/** The database can apply only the exact opaque states prepared by the client.
 * A storage server is not trusted to enforce retention against its own operator.
 * No key, password for historic data or plaintext entry travels with a plan. */
import {
  buildManifest, decodeVaultSnapshot, deriveMasterKeyFromEnvelope, deriveRecoveryWrappingKey,
  encodeSealedManifest, IntegrityError, parseRecoveryKey, sealManifest, unwrapVaultKey,
  verifySnapshotManifest, zeroize, type VaultSnapshot,
} from "@4allpass/crypto";
import { api, type ExpiryStep, type HistoryRemoval } from "./api.ts";
import type { UnlockedVault } from "./vault-session.ts";
import type { VaultLiveness } from "./vault-liveness.ts";

export interface TrashIntent {
  restoreId?: string;
  trashIds?: string[];
  automatic?: boolean;
  confirmAccount?: () => Promise<string>;
  history?: (generation: number) => Promise<{method:"master"|"recovery"; secret:string}>;
}

async function oldKey(row: VaultSnapshot, intent?: TrashIntent): Promise<Uint8Array> {
  if (!intent?.history) throw new IntegrityError("previous vault credential required");
  const {method, secret} = await intent.history(row.vaultKeyVersion);
  const matches = row.envelopes.filter(e => e.type === method);
  const env = matches[0];
  if (!secret || !env || matches.length !== 1) throw new IntegrityError("previous vault credential required");
  let key: Uint8Array | undefined;
  let kit: Uint8Array | undefined;
  try {
    if (method === "master") key = deriveMasterKeyFromEnvelope(secret, env);
    else {
      kit = parseRecoveryKey(secret);
      key = deriveRecoveryWrappingKey({recoveryKey:kit, vaultId:row.vaultId});
    }
    return unwrapVaultKey(env, {wrappingKey:key, vaultId:row.vaultId,
      expectType:method, expectVaultKeyVersion:row.vaultKeyVersion});
  } finally { zeroize(kit, key); }
}

function seal(row: VaultSnapshot, key: Uint8Array) {
  return sealManifest({vaultKey:key, manifest:buildManifest({vaultId:row.vaultId, revision:row.revision,
    vaultKeyVersion:row.vaultKeyVersion, envelopes:row.envelopes, entries:row.entries})});
}

interface Change {
  ids: string[];
  replacements: HistoryRemoval["replacements"];
}

// A survivor's ciphertext, envelopes and generation remain byte-for-byte unchanged.
function rewrite(row: VaultSnapshot, key: Uint8Array, change: Change) {
  const ids = new Set(change.ids);
  const entries = row.entries.filter(e => !ids.has(e.id));
  if (entries.length === row.entries.length) return row;
  if (!row.sealedManifest) throw new IntegrityError("unverified affected revision");
  const replacement = seal({...row, entries}, key);
  change.replacements.push({revision:row.revision, original:encodeSealedManifest(row.sealedManifest),
    replacement:encodeSealedManifest(replacement)});
  return {...row, entries, sealedManifest:replacement};
}

export async function planTrash(
  vault: UnlockedVault, head: VaultSnapshot, headKey: Uint8Array, pending: string[],
  live?: VaultLiveness, removal?: HistoryRemoval, intent?: TrashIntent,
) {
  const checkSession = api.bindTrashSession();
  const check = () => {
    checkSession();
    live?.assertLive();
    if (!vault.vaultKey.some(Boolean) || !headKey.some(Boolean)) throw new IntegrityError("closed vault");
  };
  check();
  const pendingSet = new Set(pending);
  if (pendingSet.size !== pending.length) throw new IntegrityError("duplicate trash id");
  let carry = false;
  let groups: string[][] = [];
  if (pending.length) {
    const ledger = await api.trashDeadlines(vault.vaultId);
    check();
    if (ledger.vaultId !== vault.vaultId || (ledger.revision !== null && ledger.revision !== vault.revision)) {
      throw new IntegrityError("trash revision changed");
    }
    const last = ledger.batches.at(-1);
    // A restore of the last singleton cannot affect the earlier sealed transitions.
    const retain = intent?.restoreId && last?.length === 1 && last[0] === intent.restoreId
      ? ledger.batches.slice(0,-1) : ledger.batches;
    const before = retain.flat();
    carry = !removal && before.length === pending.length && new Set(before).size === before.length &&
      before.every(id => pendingSet.has(id));
    if (carry) groups = retain;
    else {
      // The order and grouping of existing deadlines comes from the server clock.
      const byDate = new Map<number,string[]>();
      const rest = new Set(pending);
      for (const {id, expiresAt} of ledger.pending) {
        if (!rest.delete(id)) continue;
        if (!Number.isSafeInteger(expiresAt)) throw new IntegrityError("invalid expiry");
        byDate.set(expiresAt, [...(byDate.get(expiresAt) ?? []), id]);
      }
      groups = [...byDate.entries()].sort(([a],[b]) => a-b).map(([,ids]) => ids);
      if (rest.size) {
        const approved = new Set(intent?.trashIds);
        if (approved.size !== rest.size || [...rest].some(id => !approved.has(id))) {
          throw new IntegrityError("new trash requires an explicit selection");
        }
        groups.push([...rest].sort());
      }
    }
  }
  const changes: Change[] = groups.map(ids => ({ids, replacements:[]}));
  const order = removal ? [removal, ...changes] : changes;
  const targets = new Set(order.flatMap(c => c.ids));
  if (!carry) {
    const keys = new Map<number,Uint8Array>();
    try {
      const rows = await api.listRevisions(vault.vaultId);
      check();
      if (rows.length !== vault.revision || new Set(rows.map(r => r.revision)).size !== rows.length) {
        throw new IntegrityError("incomplete history");
      }
      for (const summary of [...rows].sort((a,b) => b.revision-a.revision)) {
        const {revision} = summary;
        if (!Number.isSafeInteger(revision) || revision < 1 || revision > vault.revision) {
          throw new IntegrityError("unexpected revision");
        }
        const row = decodeVaultSnapshot(await api.getRevision(vault.vaultId, revision));
        check();
        if (row.vaultId !== vault.vaultId || row.revision !== revision ||
            row.vaultKeyVersion !== summary.vaultKeyVersion || row.vaultKeyVersion > vault.vaultKeyVersion) {
          throw new IntegrityError("incorrect history");
        }
        if (!row.entries.some(e => targets.has(e.id))) continue;
        if (!row.sealedManifest) throw new IntegrityError("unverified history");
        const version = row.vaultKeyVersion;
        let key = version === vault.vaultKeyVersion ? vault.vaultKey : keys.get(version);
        if (!key) {
          key = await oldKey(row, intent);
          keys.set(version,key);
          check();
        }
        const verified = verifySnapshotManifest(row.sealedManifest, row, {vaultKey:key,
          vaultId:vault.vaultId, revision, vaultKeyVersion:version});
        let current: VaultSnapshot = {...row, entries:verified.entries, envelopes:verified.envelopes};
        for (const change of order) current = rewrite(current, key, change);
      }
    } finally { for (const key of keys.values()) zeroize(key); }
  }
  if (removal && !removal.replacements.length) throw new IntegrityError("missing removal");
  const states: VaultSnapshot[] = [head];
  const steps: ExpiryStep[] = [];
  for (const change of changes) {
    for (let i=0; i<states.length; i++) states[i] = rewrite(states[i]!, headKey, change);
    const next = {...states[states.length-1]!, revision:head.revision + states.length};
    next.sealedManifest = seal(next, headKey);
    steps.push({...change, successor:encodeSealedManifest(next.sealedManifest)});
    states.push(next);
  }
  let confirmation: string | undefined;
  if (steps.length && !carry && !removal) {
    if (!intent?.confirmAccount) throw new IntegrityError("confirmation required");
    confirmation = await intent.confirmAccount();
    check();
  }
  return {steps, carry, confirmation, check};
}
