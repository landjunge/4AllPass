/**
 * The unlock / commit engine of the web client.
 *
 * Rules this file exists to keep:
 * - The Vault Key is random and only ever appears here after a successful
 *   unwrap. The master password and the derived Master Key are zeroized as soon
 *   as the envelope is open.
 * - Every snapshot is checked for freshness against the local pin *and* for
 *   internal consistency before anything is decrypted into the UI.
 * - The last verified wire snapshot is cached on-device. Offline unlock uses
 *   that cache; the pin still refuses rollbacks. Never cache plaintext.
 * - WebAuthn only ever produces a Device Wrapping Key; the Vault Key path is
 *   DWK → Device Key → Vault Key.
 * - Master-password unlock is never disabled by anything here.
 */
import {
  ARGON2ID_PROFILES,
  assertFreshSnapshot,
  base64ToBytes,
  buildManifest,
  bytesToBase64,
  decodeDeviceKeyEnvelope,
  decodeVaultSnapshot,
  deriveMasterKey,
  deriveMasterKeyFromEnvelope,
  deriveRecoveryWrappingKey,
  equalBytes,
  encodeEncryptedEntry,
  encodeKeyEnvelope,
  encodeDeviceKeyEnvelope,
  encodeSealedManifest,
  encodeVaultSnapshot,
  encryptEntry,
  entryDigest,
  envelopeDigest,
  formatRecoveryKey,
  generateRecoveryKey,
  generateSalt,
  generateVaultKey,
  IntegrityError,
  kdfParamsFrom,
  openManifest,
  parseRecoveryKey,
  ProtocolError,
  revisionFromManifest,
  sealManifest,
  sealedManifestDigest,
  unwrapDeviceKey,
  unwrapVaultKey,
  verifySnapshot,
  verifySnapshotManifest,
  wrapRecoveryEnvelope,
  wrapVaultKey,
  zeroize,
} from "@4allpass/crypto";
import type {
  Argon2idProfileName,
  CrossCheckEnvelope,
  EncryptedEntry,
  KeyEnvelope,
  VaultSnapshot,
  VaultRevision,
  WireVaultSnapshot,
} from "@4allpass/crypto";
import {
  browserWebAuthnClient,
  enableDeviceUnlock,
  indexedDbDeviceUnlockStore,
  unlockWithDevice as unlockWithDeviceCredential,
} from "@4allpass/webauthn";
import type {
  CeremonyArtifact,
  ChallengeProvider,
  DeviceUnlockMechanism,
  DeviceUnlockStore,
} from "@4allpass/webauthn";
import { planTrash, type TrashIntent } from "./trash-plan.ts";
import { api, ApiError } from "./api.ts";
import type { CommittedHardRevoke } from "./hard-revoke-result.ts";
import { replaceMasterAfterRecovery } from "./recovery-master.ts";
import { assertMasterPassword } from "./master-password.ts";
import { describeDevice, deviceId, rpId } from "./device-identity.ts";
import {
  decodeEntryPlaintext,
  encodeEntryPlaintext,
  ENTRY_SCHEMA_VERSION,
  wipeVaultEntry,
  type VaultEntry,
} from "./entries.ts";
import { loadPin, savePin } from "./revision-pin.ts";
import {
  migrationAttemptBlocks,
  migrationAttemptStore,
  newOperationId,
  type MigrationAttempt,
} from "./migration-attempt.ts";
import { isOfflineError, snapshotCache } from "./snapshot-cache.ts";
import { VaultLockedError, type VaultLiveness } from "./vault-liveness.ts";
import { assertHistoricSelection, openHistoricSnapshot, type HistoricSelection } from "./historic-snapshot.ts";
export { HistoricRevisionUnreadable } from "./historic-snapshot.ts";

export type UnlockMethod = "master_password" | "recovery_key" | DeviceUnlockMechanism;

/** Pins produced by a commit that deferred adoption; written only when the
 * coordinator adopts the exact returned revision. Metadata only, never keys. */
const deferredPins = new Map<string, VaultRevision>();

export function persistDeferredPin(vaultId: string, revision: number): void {
  const key = `${vaultId}#${revision}`;
  const pin = deferredPins.get(key);
  if (pin) {
    deferredPins.delete(key);
    savePin(pin);
  }
}

export interface UnlockedVault {
  vaultId: string;
  revision: number;
  vaultKeyVersion: number;
  /** Zeroized by `lock`. Never leaves the client. */
  vaultKey: Uint8Array;
  envelopes: KeyEnvelope[];
  entries: VaultEntry[];
  unlockedWith: UnlockMethod;
  /** Pin produced by the accepted snapshot; applied on adoption, not commit. */
  acceptedPin?: VaultRevision;
  /** Defensive accepted legacy wire copy; ciphertext only. */
  wire?: VaultSnapshot;
  /**
   * Exact accepted legacy wire as received, including unknown fields the typed
   * codec does not model. Backed up verbatim; never re-encoded for the backup.
   */
  wireRaw?: WireVaultSnapshot;
  /** Canonical accepted-state fingerprints for the opt-in legacy migration. */
  acceptedDigests?: {
    entries: string;
    envelopes: string;
    plaintext: string;
  };
}

export class LegacyMigrationError extends Error {
  readonly code: string;
  constructor(code: string, message = "legacy manifest migration failed") {
    super(message);
    this.name = "LegacyMigrationError";
    this.code = code;
  }
}

export type LegacyMigrationOutcome =
  | { status: "migrated"; vault: UnlockedVault }
  | { status: "conflict"; vault?: UnlockedVault }
  | { status: "already"; vault: UnlockedVault }
  | { status: "declined" }
  | { status: "retry_blocked" }
  | { status: "unknown" };

export function isLegacyVault(vault: UnlockedVault | null | undefined): boolean {
  return Boolean(vault?.wire && !vault.wire.sealedManifest);
}

export class DeviceUnlockNotPossible extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "DeviceUnlockNotPossible";
  }
}

export class CommitConflict extends Error {
  readonly currentRevision: number | null;

  constructor(currentRevision: number | null) {
    super("the vault changed on the server; reload and try again");
    this.name = "CommitConflict";
    this.currentRevision = currentRevision;
  }
}

/** Test-only override so unit tests can seed a local DK without IndexedDB. */
let deviceUnlockStoreOverride: DeviceUnlockStore | null = null;

const store = () => deviceUnlockStoreOverride ?? indexedDbDeviceUnlockStore();
const client = () => browserWebAuthnClient();

/** @internal */
export function setDeviceUnlockStoreForTests(next: DeviceUnlockStore | null): void {
  deviceUnlockStoreOverride = next;
}

function arrayBufferToB64(buffer: ArrayBuffer): string {
  return bytesToBase64(new Uint8Array(buffer));
}

/** One server challenge per create/get; consume after the ceremony batch. */
function serverChallenges(vaultId: string, deviceIdValue: string): {
  provider: ChallengeProvider;
  takeCreate: () =>
    | { challengeId: string; challenge: string; artifact: CeremonyArtifact | undefined }
    | undefined;
  consumeAll: () => Promise<void>;
} {
  const issued: Array<{
    challengeId: string;
    challenge: string;
    purpose: "create" | "assert";
    artifact?: CeremonyArtifact;
  }> = [];
  return {
    provider: {
      async next(purpose) {
        const row = await api.issueWebAuthnChallenge(vaultId, { purpose, deviceId: deviceIdValue });
        issued.push({ challengeId: row.challengeId, challenge: row.challenge, purpose: row.purpose });
        return base64ToBytes(row.challenge);
      },
      report(artifact) {
        const row = [...issued].reverse().find((item) => item.purpose === artifact.purpose && !item.artifact);
        if (row) row.artifact = artifact;
      },
    },
    takeCreate() {
      const index = issued.findIndex((row) => row.purpose === "create");
      if (index < 0) return undefined;
      const [row] = issued.splice(index, 1);
      if (!row) return undefined;
      return { challengeId: row.challengeId, challenge: row.challenge, artifact: row.artifact };
    },
    async consumeAll() {
      const pending = issued.splice(0);
      await Promise.all(
        pending.map((row) => {
          const artifact = row.artifact;
          return api
            .consumeWebAuthnChallenge(vaultId, row.challengeId, {
              purpose: row.purpose,
              challenge: row.challenge,
              deviceId: deviceIdValue,
              ...(row.purpose === "assert" &&
              artifact?.signature &&
              artifact.signature.byteLength > 0 &&
              artifact.authenticatorData
                ? {
                    credentialId: bytesToBase64(artifact.credentialId),
                    clientDataJSON: arrayBufferToB64(artifact.clientDataJSON),
                    authenticatorData: arrayBufferToB64(artifact.authenticatorData),
                    signature: arrayBufferToB64(artifact.signature),
                  }
                : {}),
            })
            .catch((error: unknown) => {
              console.warn(consumeFailureNote(error));
            });
        }),
      );
    },
  };
}

/**
 * Consume is ceremony hygiene. Unlock must still succeed if it fails.
 * The note must not include challenge bytes, vault ids, or API detail.
 */
export function consumeFailureNote(error: unknown): string {
  if (error instanceof ApiError) {
    return `webauthn challenge consume failed (HTTP ${error.status})`;
  }
  if (error instanceof Error && error.name && error.name !== "Error") {
    return `webauthn challenge consume failed (${error.name})`;
  }
  return "webauthn challenge consume failed";
}

/** Generations are 1-based. Soft commits keep the version; hard revoke bumps it. */
const INITIAL_VAULT_KEY_VERSION = 1;
const INITIAL_DEVICE_KEY_VERSION = 1;

/** Next Device-Key generation for this device. First enrol is 1; replace is n+1. */
export function nextDeviceKeyVersion(
  envelopes: readonly KeyEnvelope[],
  deviceIdValue: string,
): number {
  const existing = envelopes.find(
    (envelope) => envelope.type === "device" && envelope.deviceId === deviceIdValue,
  );
  const current = existing?.deviceKeyVersion;
  return typeof current === "number" && current >= 1 ? current + 1 : INITIAL_DEVICE_KEY_VERSION;
}

function masterEnvelopeOf(snapshot: VaultSnapshot): KeyEnvelope {
  const envelope = snapshot.envelopes.find((candidate) => candidate.type === "master");
  if (!envelope) throw new Error("snapshot has no master envelope");
  return envelope;
}

function deviceEnvelopeOf(snapshot: VaultSnapshot, id: string): KeyEnvelope | null {
  return (
    snapshot.envelopes.find(
      (candidate) => candidate.type === "device" && candidate.deviceId === id,
    ) ?? null
  );
}

/** Defensive copy of the exact wire; unknown fields must survive verbatim. */
function cloneWire(wire: WireVaultSnapshot): WireVaultSnapshot {
  if (typeof structuredClone === "function") return structuredClone(wire);
  return JSON.parse(JSON.stringify(wire)) as WireVaultSnapshot;
}

/**
 * Fetch the active snapshot and refuse a rollback before touching any key.
 * The raw wire is cloned before decoding so a getter/Proxy cannot show one
 * state to the decoder and another to the durable legacy backup.
 */
async function fetchFreshSnapshotWithRaw(
  vaultId: string,
): Promise<{ snapshot: VaultSnapshot; raw: WireVaultSnapshot }> {
  let raw: WireVaultSnapshot;
  try {
    raw = cloneWire(await api.getSnapshot(vaultId));
  } catch (error) {
    if (!isOfflineError(error)) throw error;
    const cached = await snapshotCache().load(vaultId);
    if (!cached) throw error;
    raw = cloneWire(cached);
  }
  const snapshot = decodeVaultSnapshot(raw);
  if (snapshot.vaultId !== vaultId) {
    throw new Error("server returned a snapshot for a different vault");
  }
  assertFreshSnapshot(loadPin(vaultId), {
    vaultId: snapshot.vaultId,
    revision: snapshot.revision,
    vaultKeyVersion: snapshot.vaultKeyVersion,
    cryptoProtocolVersion: snapshot.cryptoProtocolVersion,
    ...(snapshot.sealedManifest
      ? { manifestDigest: sealedManifestDigest(snapshot.sealedManifest) }
      : {}),
  });
  return { snapshot, raw };
}

async function fetchFreshSnapshot(vaultId: string): Promise<VaultSnapshot> {
  return (await fetchFreshSnapshotWithRaw(vaultId)).snapshot;
}

function sealSnapshotManifest(
  vaultId: string,
  revision: number,
  vaultKeyVersion: number,
  vaultKey: Uint8Array,
  envelopes: readonly KeyEnvelope[],
  entries: readonly EncryptedEntry[],
) {
  return sealManifest({
    vaultKey,
    manifest: buildManifest({
      vaultId,
      revision,
      vaultKeyVersion,
      envelopes,
      entries,
    }),
  });
}

function openSnapshot(
  snapshot: VaultSnapshot,
  vaultKey: Uint8Array,
  unlockedWith: UnlockMethod,
  crossChecks: readonly CrossCheckEnvelope[] = [],
  rawWire?: WireVaultSnapshot,
): { vault: UnlockedVault; pin: VaultRevision } {
  // Decrypt the records verification returned, not the wire copies — a Proxy
  // or getter-backed snapshot can otherwise show honest bytes to the manifest
  // and stale bytes to decrypt (crypto-protocol.md §8.2 / F-19).
  const pin = loadPin(snapshot.vaultId);
  let revision = snapshot.revision;
  let vaultKeyVersion = snapshot.vaultKeyVersion;
  let entriesToOpen = snapshot.entries;
  let envelopesToKeep = snapshot.envelopes;
  let acceptedPin: VaultRevision;
  if (snapshot.sealedManifest) {
    const verified = verifySnapshotManifest(
      snapshot.sealedManifest,
      { entries: snapshot.entries, envelopes: snapshot.envelopes },
      {
        vaultKey,
        vaultId: snapshot.vaultId,
        revision: snapshot.revision,
        vaultKeyVersion: snapshot.vaultKeyVersion,
      },
    );
    acceptedPin = revisionFromManifest(verified);
    revision = verified.manifest.revision;
    vaultKeyVersion = verified.manifest.vaultKeyVersion;
    entriesToOpen = verified.entries;
    envelopesToKeep = verified.envelopes;
  } else {
    if (pin?.manifestDigest) {
      throw new IntegrityError(
        `revision ${pin.revision} was pinned with a verified manifest; incoming state has none`,
      );
    }
    acceptedPin = {
      vaultId: snapshot.vaultId,
      revision: snapshot.revision,
      vaultKeyVersion: snapshot.vaultKeyVersion,
      cryptoProtocolVersion: 1,
    };
  }
  const entries: VaultEntry[] = verifySnapshot({
    vaultId: snapshot.vaultId,
    vaultKey,
    vaultKeyVersion,
    entries: entriesToOpen,
    crossCheckEnvelopes: crossChecks,
  }).map((entry) => {
    try {
      return decodeEntryPlaintext(entry.id, entry.plaintext);
    } finally {
      zeroize(entry.plaintext);
    }
  });
  const sortedEntries = entries.sort((a, b) => a.title.localeCompare(b.title));
  // A failed integrity pass, plaintext decode or sort must leave the old pin intact.
  // The pin is saved by `acceptSnapshot` only after the cache await + liveness
  // check, so a late lock cannot move it into unconfirmed state.
  assertFreshSnapshot(loadPin(snapshot.vaultId), acceptedPin);
  const acceptedLegacy = snapshot.sealedManifest
    ? null
    : acceptedLegacyState(
        rawWire,
        revision,
        vaultKeyVersion,
        entriesToOpen,
        envelopesToKeep,
        sortedEntries,
      );
  return {
    vault: {
      vaultId: snapshot.vaultId,
      revision,
      vaultKeyVersion,
      vaultKey,
      envelopes: envelopesToKeep,
      entries: sortedEntries,
      unlockedWith,
      ...(acceptedLegacy ?? {}),
    },
    pin: acceptedPin,
  };
}

async function acceptSnapshot(
  snapshot: VaultSnapshot,
  vaultKey: Uint8Array,
  unlockedWith: UnlockMethod,
  crossChecks: readonly CrossCheckEnvelope[] = [],
  rawWire?: WireVaultSnapshot,
  liveness?: VaultLiveness,
  persistPin = true,
): Promise<UnlockedVault> {
  const { vault, pin } = openSnapshot(snapshot, vaultKey, unlockedWith, crossChecks, rawWire);
  vault.acceptedPin = pin;
  // A legacy head cache must be the exact accepted raw wire. Re-encoding would
  // drop unknown fields, and an offline reopen would then migrate a lossy state.
  const cacheWire = snapshot.sealedManifest
    ? encodeVaultSnapshot(snapshot)
    : rawWire
      ? cloneWire(rawWire)
      : null;
  if (!cacheWire) {
    discardOpenedVault(vault);
    throw new IntegrityError("legacy raw wire missing; refusing a lossy head cache");
  }
  if (vault.entries.some(entry => entry.deletedAt)) {
    // A client may remain offline beyond the server deadline. Never persist
    // another offline head with pending entries. Keep migration backups separate.
    try {
      const cache = snapshotCache();
      await cache.remove(snapshot.vaultId, true);
      if (await cache.load(snapshot.vaultId)) throw new IntegrityError("offline cleanup unconfirmed");
    } catch (error) {
      discardOpenedVault(vault);
      throw error;
    }
  } else {
    try {
      await snapshotCache().save(snapshot.vaultId, cacheWire);
    } catch {
      // Cache is best-effort. Unlock already succeeded.
    }
  }
  // A lock during the cache await must not save the new pin or hand back an
  // opened key. The accepted state is discarded exactly like a late lock.
  if (liveness && !liveness.isLive()) {
    discardOpenedVault(vault);
    throw new VaultLockedError();
  }
  try {
    // Another tab may have advanced the pin while this adoption awaited the
    // cache. Never return the opened vault on that error path.
    assertFreshSnapshot(loadPin(pin.vaultId), pin);
    if (persistPin) savePin(pin);
  } catch (error) {
    discardOpenedVault(vault);
    throw error;
  }
  return vault;
}

/**
 * Decrypt one superseded revision for review or restore.
 *
 * Deliberately NOT `openSnapshot`: reading history must never move the
 * freshness pin (`savePin`) or the cached snapshot, or it would become the
 * rollback that `assertFreshSnapshot` exists to refuse. It verifies the sealed
 * manifest bound to *that* revision, so an older state still cannot be
 * tampered with — it just does not become the state we trust going forward.
 *
 * The result is plaintext in memory only. Restoring is a normal forward commit
 * by the caller (`commitEntries`), never a rewind.
 */
export function openHistoricEntries(
  snapshot: VaultSnapshot,
  vault: UnlockedVault,
): VaultEntry[] {
  return openHistoricSnapshot(snapshot, vault).entries;
}

export interface HeadRecovery extends HistoricSelection {
  createdAt: string;
  entries: VaultEntry[];
  /** The unopenable head this would be committed on top of. */
  brokenRevision: number;
  accessDigest: string;
}

function recoveryContext(live?: VaultLiveness): VaultLiveness {
  const session = api.bindTrashSession();
  const assertLive = () => { session(); live?.assertLive(); };
  return {
    epoch: live?.epoch ?? 0, assertLive,
    isLive() { try { assertLive(); return true; } catch { return false; } },
  };
}

// Authenticate current access independently of damaged entry bodies.
async function currentAccess(vaultId: string, revision: number, vaultKeyVersion: number,
  password: string, live: VaultLiveness) {
  live.assertLive();
  const wire = await api.getRevision(vaultId, revision);
  live.assertLive();
  function authenticate(raw: WireVaultSnapshot) {
    const row = decodeVaultSnapshot(raw);
    if (!row.sealedManifest || row.vaultId !== vaultId || row.revision !== revision ||
        row.vaultKeyVersion !== vaultKeyVersion) throw new IntegrityError("current access unavailable");
    const wrappingKey = deriveMasterKeyFromEnvelope(password, masterEnvelopeOf(row));
    let key: Uint8Array | undefined;
    try {
      key = unwrapVaultKey(masterEnvelopeOf(row), {vaultId, wrappingKey, expectType:"master", expectVaultKeyVersion:vaultKeyVersion});
      const verified = openManifest(row.sealedManifest, {vaultId, revision, vaultKeyVersion, vaultKey:key});
      assertFreshSnapshot(loadPin(vaultId), revisionFromManifest(verified));
      if (!sameStrings(verified.manifest.envelopes.map(ref => bytesToBase64(ref.digest)).sort(),
          row.envelopes.map(env => bytesToBase64(envelopeDigest(env))).sort())) {
        throw new IntegrityError("current access changed");
      }
      return {vaultKey:key, envelopes:row.envelopes, accessDigest:bytesToBase64(verified.sealedDigest)};
    } catch (error) {
      zeroize(key);
      throw error;
    } finally { zeroize(wrappingKey); }
  }
  try {
    return authenticate(wire);
  } catch (error) {
    // Only the independently pinned current head may repair damaged envelopes.
    const pin = loadPin(vaultId);
    if (!pin?.manifestDigest || pin.revision !== revision) throw error;
    const cached = await snapshotCache().load(vaultId);
    live.assertLive();
    if (!cached || !loadPin(vaultId)?.manifestDigest) throw error;
    return authenticate(cached);
  }
}

/** Read-only preview. Never adopt a historical pin, cache or access credential. */
export async function findRecoverableRevision(
  vaultId: string, masterPassword: string, live?: VaultLiveness,
): Promise<HeadRecovery | null> {
  const context = recoveryContext(live);
  const summary = await api.getVault(vaultId);
  context.assertLive();
  const {activeRevision:brokenRevision, activeVaultKeyVersion:vaultKeyVersion} = summary;
  if (summary.vaultId !== vaultId || !brokenRevision || !vaultKeyVersion) return null;
  let access;
  try {
    access = await currentAccess(vaultId, brokenRevision, vaultKeyVersion, masterPassword, context);
  } catch {
    context.assertLive();
    return null;
  }
  const {vaultKey, accessDigest} = access;
  try {
    const revisions = await api.listRevisions(vaultId);
    context.assertLive();
    for (const row of revisions) {
      if (row.revision > brokenRevision || row.vaultKeyVersion !== vaultKeyVersion) continue;
      try {
        const snapshot = decodeVaultSnapshot(await api.getRevision(vaultId, row.revision));
        context.assertLive();
        if (snapshot.vaultId !== vaultId || snapshot.revision !== row.revision) continue;
        const opened = openHistoricSnapshot(snapshot, {vaultId, vaultKeyVersion, vaultKey});
        return { vaultId, revision:snapshot.revision, vaultKeyVersion, accessDigest,
          manifestDigest:opened.manifestDigest, createdAt:row.createdAt, entries:opened.entries, brokenRevision };
      } catch {
        context.assertLive();
      }
    }
    return null;
  } finally { zeroize(vaultKey); }
}

/** Commit content forward above the damaged head with only current access. */
export async function restoreRecoveredRevision(
  vaultId: string, masterPassword: string, recovery: HeadRecovery, live?: VaultLiveness,
): Promise<UnlockedVault> {
  const context = recoveryContext(live);
  context.assertLive();
  const snapshot = decodeVaultSnapshot(await api.getRevision(vaultId, recovery.revision));
  context.assertLive();
  assertHistoricSelection(snapshot, recovery, vaultId);
  if (!snapshot.sealedManifest) throw new IntegrityError("unverified historic revision");
  const {vaultKeyVersion} = snapshot;
  const {vaultKey,envelopes,accessDigest} = await currentAccess(
    vaultId, recovery.brokenRevision, vaultKeyVersion, masterPassword, context);
  let transferred = false;
  let entries: VaultEntry[] = [];
  try {
    context.assertLive();
    if (accessDigest !== recovery.accessDigest) throw new IntegrityError("current access changed");
    entries = openHistoricSnapshot(snapshot, {vaultId, vaultKeyVersion, vaultKey}).entries;
    const staged: UnlockedVault = {vaultId, revision: recovery.brokenRevision,
      vaultKeyVersion, vaultKey, envelopes, entries:[], unlockedWith:"master_password"};
    const updated = await commitEntries(staged, entries, context);
    transferred = true;
    return updated;
  } finally {
    entries.forEach(wipeVaultEntry);
    if (!transferred) zeroize(vaultKey);
  }
}

export interface CreatedVault {
  vault: UnlockedVault;
  /** Show once, then it only exists on the user's Emergency Kit. */
  recoveryKey: string;
}

export async function createVault(
  masterPassword: string,
  profileName: Argon2idProfileName = "standard",
): Promise<CreatedVault> {
  assertMasterPassword(masterPassword);
  const profile = ARGON2ID_PROFILES[profileName];
  const summary = await api.createVault();
  const vaultId = summary.vaultId;

  const vaultKey = generateVaultKey();
  const salt = generateSalt(16);
  const masterKey = deriveMasterKey(masterPassword, salt, profile);
  const recoveryKey = generateRecoveryKey();
  try {
    const masterEnvelope = wrapVaultKey({
      vaultKey,
      wrappingKey: masterKey,
      vaultId,
      type: "master",
      vaultKeyVersion: INITIAL_VAULT_KEY_VERSION,
      kdf: kdfParamsFrom(profile, salt),
    });
    const recoveryEnvelope = wrapRecoveryEnvelope({
      reason: "create",
      vaultKey,
      recoveryKey,
      vaultId,
      vaultKeyVersion: INITIAL_VAULT_KEY_VERSION,
    });
    const envelopes = [masterEnvelope, recoveryEnvelope];
    const sealedManifest = sealSnapshotManifest(
      vaultId,
      1,
      INITIAL_VAULT_KEY_VERSION,
      vaultKey,
      envelopes,
      [],
    );
    const committed = decodeVaultSnapshot(
      await api.commitSnapshot(vaultId, {
        revision: 1,
        vaultKeyVersion: INITIAL_VAULT_KEY_VERSION,
        cryptoProtocolVersion: 1,
        envelopes: envelopes.map(encodeKeyEnvelope),
        entries: [],
        sealedManifest: encodeSealedManifest(sealedManifest),
      }),
    );
    const vault = await acceptSnapshot(committed, vaultKey, "master_password", [
      { envelope: masterEnvelopeOf(committed), wrappingKey: masterKey },
    ]);
    return { vault, recoveryKey: formatRecoveryKey(recoveryKey) };
  } finally {
    zeroize(masterKey, recoveryKey);
  }
}

export async function unlockWithMasterPassword(
  vaultId: string,
  masterPassword: string,
  requireManifest = false,
): Promise<UnlockedVault> {
  const { snapshot, raw } = await fetchFreshSnapshotWithRaw(vaultId);
  if (requireManifest && !snapshot.sealedManifest) throw new ApiError(428, {});
  const masterEnvelope = masterEnvelopeOf(snapshot);
  const masterKey = deriveMasterKeyFromEnvelope(masterPassword, masterEnvelope);
  try {
    const vaultKey = unwrapVaultKey(masterEnvelope, {
      wrappingKey: masterKey,
      vaultId,
      expectType: "master",
      expectVaultKeyVersion: snapshot.vaultKeyVersion,
    });
    return acceptSnapshot(
      snapshot,
      vaultKey,
      "master_password",
      [{ envelope: masterEnvelope, wrappingKey: masterKey }],
      raw,
    );
  } finally {
    zeroize(masterKey);
  }
}

export async function unlockWithRecoveryKey(
  vaultId: string,
  recoveryKeyText: string,
  requireManifest = false,
): Promise<UnlockedVault> {
  const { snapshot, raw } = await fetchFreshSnapshotWithRaw(vaultId);
  if (requireManifest && !snapshot.sealedManifest) throw new ApiError(428, {});
  const envelope = snapshot.envelopes.find((candidate) => candidate.type === "recovery");
  if (!envelope) throw new Error("this vault has no recovery envelope");
  const recoveryKey = parseRecoveryKey(recoveryKeyText);
  const wrappingKey = deriveRecoveryWrappingKey({ recoveryKey, vaultId });
  try {
    const vaultKey = unwrapVaultKey(envelope, {
      wrappingKey,
      vaultId,
      expectType: "recovery",
      expectVaultKeyVersion: snapshot.vaultKeyVersion,
    });
    return acceptSnapshot(snapshot, vaultKey, "recovery_key", [{ envelope, wrappingKey }], raw);
  } finally {
    zeroize(recoveryKey, wrappingKey);
  }
}

/** Set a new master after actual recovery unlock and a fresh kit confirmation. */
export async function setMasterPasswordAfterRecovery(
  vault: UnlockedVault,
  options: { newMasterPassword: string; recoveryKeyText: string; deferPin?: boolean },
): Promise<UnlockedVault> {
  return replaceMasterAfterRecovery(vault, options, (envelopes, vaultKey, masterWrappingKey) =>
    commitSnapshot(vault, vault.entries, envelopes, { vaultKey, masterWrappingKey, deferPin: options.deferPin }));
}

export async function hasDeviceUnlock(vaultId: string): Promise<boolean> {
  try {
    return (await store().load(vaultId, deviceId())) !== null;
  } catch {
    return false;
  }
}

/**
 * Biometric unlock: assertion → PRF (or a fallback rank) → DWK → DK → VK.
 * Any failure raises `DeviceUnlockNotPossible`; the UI then offers the master
 * password, which always stays available.
 */
export async function unlockWithDevice(vaultId: string): Promise<UnlockedVault> {
  const id = deviceId();
  const record = await store().load(vaultId, id);
  if (!record) {
    throw new DeviceUnlockNotPossible("device unlock is not set up in this browser profile");
  }
  const { snapshot, raw } = await fetchFreshSnapshotWithRaw(vaultId);
  const deviceEnvelope = deviceEnvelopeOf(snapshot, id);
  if (!deviceEnvelope) {
    throw new DeviceUnlockNotPossible(
      "this device has no envelope in the current revision; it was revoked",
    );
  }

  let mirrored: Parameters<typeof unlockWithDeviceCredential>[0]["mirroredDeviceKeyEnvelope"];
  if (record.mechanism === "prf" && !record.deviceKeyEnvelope) {
    try {
      mirrored = decodeDeviceKeyEnvelope(
        await api.getDeviceKeyEnvelope(vaultId, id, record.credentialId),
      );
    } catch (error) {
      throw new DeviceUnlockNotPossible("no local and no mirrored device-key envelope", {
        cause: error,
      });
    }
  }

  try {
    const challenges = serverChallenges(vaultId, id);
    try {
      const result = await unlockWithDeviceCredential({
        client: client(),
        store: store(),
        vaultId,
        deviceId: id,
        vaultKeyVersion: snapshot.vaultKeyVersion,
        deviceEnvelope,
        challenges: challenges.provider,
        ...(mirrored ? { mirroredDeviceKeyEnvelope: mirrored } : {}),
      });
      return acceptSnapshot(snapshot, result.vaultKey, result.mechanism, [], raw);
    } finally {
      await challenges.consumeAll();
    }
  } catch (error) {
    throw new DeviceUnlockNotPossible(
      error instanceof Error ? error.message : "device unlock failed",
      { cause: error },
    );
  }
}

/** Re-seal every entry with a fresh nonce and commit revision N+1. */
export async function commitEntries(
  vault: UnlockedVault,
  entries: VaultEntry[],
  liveness?: VaultLiveness,
  purgePassword?: string,
  intent?: TrashIntent,
): Promise<UnlockedVault> {
  const restored = intent?.restoreId && vault.entries.find(e => e.id === intent.restoreId && e.deletedAt);
  const options = { ...(intent ? {intent} : {}), ...(liveness ? { liveness } : {}),
    ...(restored && restored.purgeAfter ? {restoredEntryId: restored.id} : {}) };
  if (purgePassword === undefined) {
    // An older full snapshot cannot bypass or silently discard pending trash.
    const next = new Map(entries.map(e => [e.id, e]));
    const pending = new Set(vault.entries.filter(e => e.deletedAt).map(e => e.id));
    const requested = new Set(intent?.trashIds);
    for (const entry of entries) {
      if (entry.deletedAt && !pending.has(entry.id) && !requested.has(entry.id)) {
        throw new IntegrityError("historical deletion requires a new selection");
      }
    }
    for (const before of vault.entries) {
      if (!before.deletedAt) continue;
      const after = next.get(before.id);
      if (!after) throw new IntegrityError("cannot omit pending trash");
      if (before === after) continue;
      const restoring = before === restored; // The service enforces the deadline under lock.
      const expected = restoring ? {...before, deletedAt:null, purgeAfter:undefined, updatedAt:after.updatedAt} : before;
      const a = encodeEntryPlaintext(after);
      const b = encodeEntryPlaintext(expected);
      try {
        if (!equalBytes(a, b)) throw new IntegrityError("pending trash must be resolved first");
      } finally {
        zeroize(a, b);
      }
    }
    return commitSnapshot(vault, entries, vault.envelopes, options);
  }
  if (!liveness) throw new VaultLockedError();
  const retained = new Set(entries.map(entry => entry.id));
  const targets = vault.entries.filter(entry => !retained.has(entry.id));
  if (!targets.length || targets.some(entry => !entry.deletedAt)) throw new IntegrityError("invalid removal");
  const removal: import("./api.ts").HistoryRemoval = {
    ids: targets.map(entry => entry.id), accountPassword: purgePassword, replacements: [],
  };
  if (intent?.automatic) removal.automatic = true;
  return commitSnapshot(vault, entries, vault.envelopes, { ...options, liveness, removal });
}

/** Defense in depth: a key that was zeroized by `lock` must never seal data. */
function assertUsableVaultKey(vaultKey: Uint8Array): void {
  if (vaultKey.length === 0 || vaultKey.every((byte) => byte === 0)) {
    throw new ProtocolError("vault key is zeroized; refusing to commit");
  }
}

async function commitSnapshot(
  vault: UnlockedVault,
  entries: VaultEntry[],
  envelopes: KeyEnvelope[],
  options?: {
    vaultKeyVersion?: number;
    vaultKey?: Uint8Array;
    removal?: import("./api.ts").HistoryRemoval;
    restoredEntryId?: string;
    intent?: TrashIntent;
    /** Cross-check the normalized returned master envelope before accepting. */
    masterWrappingKey?: Uint8Array;
    /** Defer the pin write until the caller adopts the returned vault. */
    deferPin?: boolean | undefined;
    liveness?: VaultLiveness;
    /**
     * Persist the exact sealed-manifest digest before the POST. Awaited: the
     * request must not leave the client until the durable reservation exists.
     */
    onPrepared?: (manifestDigest: Uint8Array) => void | Promise<void>;
  },
): Promise<UnlockedVault> {
  // Check before any entry plaintext is encrypted. There is no await between
  // this check and the CAS request, so this is the last safe abort point.
  options?.liveness?.assertLive();
  const vaultKey = options?.vaultKey ?? vault.vaultKey;
  assertUsableVaultKey(vaultKey);
  const vaultKeyVersion = options?.vaultKeyVersion ?? vault.vaultKeyVersion;
  const encrypted = entries.map((entry) => {
    const plaintext = encodeEntryPlaintext(entry);
    try {
      return encryptEntry({
        vaultKey,
        vaultId: vault.vaultId,
        entryId: entry.id,
        plaintext,
        vaultKeyVersion,
        schemaVersion: ENTRY_SCHEMA_VERSION,
      });
    } finally {
      zeroize(plaintext);
    }
  });
  const nextRevision = vault.revision + 1;
  const sealedManifest = sealSnapshotManifest(
    vault.vaultId,
    nextRevision,
    vaultKeyVersion,
    vaultKey,
    envelopes,
    encrypted,
  );
  const pending = entries.filter(e => e.deletedAt && e.purgeAfter).map(e => e.id);
  const plan = pending.length || options?.removal ? await planTrash(vault, {
    vaultId:vault.vaultId, revision:nextRevision, vaultKeyVersion, cryptoProtocolVersion:1,
    entries:encrypted, envelopes, sealedManifest,
  }, vaultKey, pending, options?.liveness, options?.removal, options?.intent) : undefined;
  await options?.onPrepared?.(sealedManifestDigest(sealedManifest));
  plan?.check();
  // A lock that landed while the reservation was persisted must abort before
  // the request is sent.
  options?.liveness?.assertLive();

  try {
    const committed = decodeVaultSnapshot(
      await api.commitSnapshot(vault.vaultId, {
        ...(pending.length && plan ? {
          trashedEntryIds: pending, expirySteps: plan.steps, carryExpiry: plan.carry,
        } : {}),
        ...(options?.restoredEntryId ? {restoredEntryId: options.restoredEntryId} : {}),
        expectedRevision: vault.revision,
        revision: nextRevision,
        vaultKeyVersion,
        cryptoProtocolVersion: 1,
        envelopes: envelopes.map(encodeKeyEnvelope),
        entries: encrypted.map(encodeEncryptedEntry),
        sealedManifest: encodeSealedManifest(sealedManifest),
      }, options?.removal, plan?.confirmation),
    );
    // A 200 must carry exactly what was written. An older head here would
    // otherwise open cleanly and report a dropped write as saved.
    if (
      committed.revision !== nextRevision ||
      !committed.sealedManifest ||
      !equalBytes(sealedManifestDigest(committed.sealedManifest), sealedManifestDigest(sealedManifest))
    ) {
      throw new IntegrityError(`server did not return the committed revision ${nextRevision}`);
    }
    // A lock that landed while the response was in flight must not create new
    // accepted state (pin/cache/open entries) in this call.
    if (options?.liveness && !options.liveness.isLive()) throw new VaultLockedError();
    const accepted = await acceptSnapshot(
      committed,
      vaultKey,
      vault.unlockedWith,
      options?.masterWrappingKey
        ? [{ envelope: masterEnvelopeOf(committed), wrappingKey: options.masterWrappingKey }]
        : [],
      undefined,
      options?.liveness,
      options?.deferPin ? false : true,
    );
    if (options?.liveness && !options.liveness.isLive()) {
      discardOpenedVault(accepted);
      throw new VaultLockedError();
    }
    if (options?.deferPin) {
      const pin = accepted.acceptedPin;
      if (pin) deferredPins.set(`${accepted.vaultId}#${pin.revision}`, pin);
      delete accepted.acceptedPin;
    }
    return accepted;
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      throw new CommitConflict(error.currentRevision);
    }
    throw error;
  }
}

function envelopeIdentity(envelope: KeyEnvelope): string {
  return `${envelope.type}:${envelope.deviceId ?? ""}`;
}

function entryFingerprint(entry: EncryptedEntry): string {
  return `${entry.id}:${bytesToBase64(entryDigest(entry))}`;
}

function envelopeFingerprint(envelope: KeyEnvelope): string {
  return `${envelopeIdentity(envelope)}:${bytesToBase64(envelopeDigest(envelope))}`;
}

function sameStrings(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

/**
 * Snapshot exactly what was accepted at open time. The wire is re-encoded and
 * decoded once (a defensive copy); the fingerprints use the protocol's own
 * entry/envelope digests plus a canonical plaintext string. This makes later
 * getter/proxy replays, same-id field changes and metadata swaps visible.
 */
function discardOpenedVault(vault: UnlockedVault): void {
  for (const entry of vault.entries) wipeVaultEntry(entry);
  zeroize(vault.vaultKey);
}

function acceptedLegacyState(
  rawWire: WireVaultSnapshot | undefined,
  revision: number,
  vaultKeyVersion: number,
  entries: EncryptedEntry[],
  envelopes: KeyEnvelope[],
  plaintext: VaultEntry[],
): Pick<UnlockedVault, "wire" | "wireRaw" | "acceptedDigests"> {
  if (!rawWire) {
    // Re-encoding would silently drop unknown fields. Refuse instead.
    throw new IntegrityError("legacy raw wire missing; refusing to reconstruct metadata");
  }
  const raw = cloneWire(rawWire);
  const wire = decodeVaultSnapshot(raw);
  if (
    wire.vaultId !== raw.vaultId ||
    wire.revision !== revision ||
    wire.vaultKeyVersion !== vaultKeyVersion
  ) {
    throw new IntegrityError("legacy raw wire metadata does not match the accepted snapshot");
  }
  return {
    wire,
    wireRaw: raw,
    acceptedDigests: {
      entries: JSON.stringify(entries.map(entryFingerprint).sort()),
      envelopes: JSON.stringify(envelopes.map(envelopeFingerprint).sort()),
      plaintext: JSON.stringify(plaintext),
    },
  };
}

/**
 * Explicit opt-in migration of a legacy manifestless snapshot.
 *
 * The legacy head is only server-asserted. The re-commit attests the set that
 * was opened under the Vault Key at this moment; the new manifest authenticates
 * that state forward. It never proves the pre-migration revision/set was
 * original. A durable ciphertext backup of the legacy wire snapshot is verified
 * before any POST. An unknown outcome is never retried: only the exact expected
 * revision plus the prepared manifest digest (or a verified head) counts as
 * success. A legacy head after a lost response proves nothing.
 */
const SNAPSHOT_KEYS = new Set([
  "vaultId", "revision", "vaultKeyVersion", "cryptoProtocolVersion",
  "envelopes", "entries", "sealedManifest",
]);
const ENTRY_KEYS = new Set([
  "id", "schemaVersion", "cryptoVersion", "vaultKeyVersion",
  "nonce", "ciphertext", "tag",
]);
const ENVELOPE_KEYS = new Set([
  "version", "type", "vaultKeyVersion", "encryption",
  "nonce", "ciphertext", "tag", "deviceId", "deviceKeyVersion", "kdf",
]);
const KDF_KEYS = new Set([
  "algorithm", "version", "memory", "iterations", "parallelism", "hashLen", "salt",
]);
const SEALED_KEYS = new Set(["version", "encryption", "nonce", "ciphertext", "tag"]);

function unknownKeys(
  value: unknown,
  allowed: ReadonlySet<string>,
  prefix: string,
): string[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  return Object.keys(value as Record<string, unknown>)
    .filter((key) => !allowed.has(key))
    .map((key) => `${prefix}.${key}`);
}

/** Wire fields this client cannot carry into a sealed commit without dropping. */
function unsupportedLegacyMetadata(wire: WireVaultSnapshot): string[] {
  const paths = unknownKeys(wire, SNAPSHOT_KEYS, "snapshot");
  wire.entries.forEach((entry, index) => {
    paths.push(...unknownKeys(entry, ENTRY_KEYS, `entries[${index}]`));
  });
  wire.envelopes.forEach((envelope, index) => {
    paths.push(...unknownKeys(envelope, ENVELOPE_KEYS, `envelopes[${index}]`));
    if (envelope.kdf) {
      paths.push(...unknownKeys(envelope.kdf, KDF_KEYS, `envelopes[${index}].kdf`));
    }
  });
  if (wire.sealedManifest) {
    paths.push(...unknownKeys(wire.sealedManifest, SEALED_KEYS, "sealedManifest"));
  }
  return paths;
}

/** Key-order-insensitive JSON identity, including unknown nested fields. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function cloneEnvelope(envelope: KeyEnvelope): KeyEnvelope {
  return {
    ...envelope,
    nonce: envelope.nonce.slice(),
    ciphertext: envelope.ciphertext.slice(),
    tag: envelope.tag.slice(),
    ...(envelope.kdf
      ? { kdf: { ...envelope.kdf, salt: envelope.kdf.salt.slice() } }
      : {}),
  };
}

const legacyMigrationInFlight = new Set<string>();

export async function migrateLegacySnapshot(
  vault: UnlockedVault,
  options: { confirmed?: boolean; liveness?: VaultLiveness } = {},
): Promise<LegacyMigrationOutcome> {
  if (options.confirmed !== true) return { status: "declined" };
  const vaultId = vault.vaultId;
  if (legacyMigrationInFlight.has(vaultId)) return { status: "retry_blocked" };
  legacyMigrationInFlight.add(vaultId);
  try {
    return await migrateLegacySnapshotUnlocked(vault, options);
  } finally {
    legacyMigrationInFlight.delete(vaultId);
  }
}

async function migrateLegacySnapshotUnlocked(
  vault: UnlockedVault,
  options: { confirmed?: boolean; liveness?: VaultLiveness },
): Promise<LegacyMigrationOutcome> {
  if (options.confirmed !== true) return { status: "declined" };
  const wire = vault.wire;
  const rawWire = vault.wireRaw;
  const accepted = vault.acceptedDigests;
  if (!wire) throw new LegacyMigrationError("legacy_wire_missing");
  if (wire.sealedManifest) return { status: "already", vault };
  if (!accepted) throw new LegacyMigrationError("legacy_accepted_state_missing");
  if (!rawWire) throw new LegacyMigrationError("legacy_wire_raw_missing");
  if (
    wire.vaultId !== vault.vaultId ||
    wire.revision !== vault.revision ||
    wire.vaultKeyVersion !== vault.vaultKeyVersion
  ) {
    throw new LegacyMigrationError("legacy_wire_mismatch");
  }

  // Atomic cross-tab claim happens before the backup await: two independent
  // pages cannot both pass an empty-state read and later POST.
  const reservation = migrationAttemptStore();
  if (migrationAttemptBlocks(await reservation.load(vault.vaultId), vault)) {
    return { status: "retry_blocked" };
  }

  const assertAccepted = (
    entries: readonly VaultEntry[],
    envelopes: readonly KeyEnvelope[],
    phase: string,
  ) => {
    const wireEntries = JSON.stringify(wire.entries.map(entryFingerprint).sort());
    const wireEnvelopes = JSON.stringify(wire.envelopes.map(envelopeFingerprint).sort());
    const commitEnvelopes = JSON.stringify(envelopes.map(envelopeFingerprint).sort());
    if (
      wireEntries !== accepted.entries ||
      wireEnvelopes !== accepted.envelopes ||
      commitEnvelopes !== accepted.envelopes ||
      JSON.stringify(entries) !== accepted.plaintext
    ) {
      throw new LegacyMigrationError(
        "legacy_accepted_state_changed",
        `legacy accepted state changed (${phase})`,
      );
    }
    if (
      !sameStrings(
        wire.entries.map((entry) => entry.id).sort(),
        entries.map((entry) => entry.id).sort(),
      )
    ) {
      throw new LegacyMigrationError("legacy_entry_set_mismatch");
    }
  };

  assertAccepted(vault.entries, vault.envelopes, "before backup");

  // Defensive immutable commit state: a mutation of the live vault during the
  // backup await cannot change what is encrypted and posted.
  const commitEntries = vault.entries.map((entry) => ({ ...entry }));
  const commitEnvelopes = vault.envelopes.map(cloneEnvelope);
  assertAccepted(commitEntries, commitEnvelopes, "copied state");

  let attempt: MigrationAttempt = {
    schema: 1,
    vaultId: vault.vaultId,
    vaultKeyVersion: vault.vaultKeyVersion,
    baseRevision: vault.revision,
    operationID: newOperationId(),
    preparedManifestDigest: "",
    state: "reserved",
    createdAt: new Date().toISOString(),
  };
  const claimed = await reservation.claim(attempt);
  if (!claimed.ok) return { status: "retry_blocked" };

  const finish = async (state: "resolved" | "unknown" | "rejected") => {
    try {
      await reservation.transition({ ...attempt, state });
    } catch {
      // Local metadata failure must not hide the server outcome; the durable
      // prepared record still blocks a blind retry.
    }
  };

  try {
    // Durable ciphertext backup: the exact accepted raw wire, unknown fields
    // included. Verify data fidelity through the same cache slot.
    const backup = cloneWire(rawWire);
    try {
      const cache = snapshotCache();
      await cache.saveLegacyBackup(vault.vaultId, backup);
      const readback = await cache.loadLegacyBackup(vault.vaultId);
      if (!readback || canonicalJson(readback) !== canonicalJson(backup)) {
        throw new LegacyMigrationError("legacy_backup_unverified");
      }
      const readbackDecoded = decodeVaultSnapshot(readback);
      if (
        JSON.stringify(readbackDecoded.entries.map(entryFingerprint).sort()) !== accepted.entries ||
        JSON.stringify(readbackDecoded.envelopes.map(envelopeFingerprint).sort()) !== accepted.envelopes
      ) {
        throw new LegacyMigrationError("legacy_backup_digest_mismatch");
      }
    } catch (error) {
      if (error instanceof LegacyMigrationError) throw error;
      throw new LegacyMigrationError("legacy_backup_failed");
    }

    // Re-check after every await before anything is encrypted or sent. The
    // copied state is what gets posted; a live mutation still aborts here.
    if (vault.wire !== wire || vault.wireRaw !== rawWire) {
      throw new LegacyMigrationError("legacy_accepted_state_changed", "legacy wire replaced");
    }
    if (
      vault.revision !== attempt.baseRevision ||
      vault.vaultKeyVersion !== attempt.vaultKeyVersion
    ) {
      throw new LegacyMigrationError("legacy_accepted_state_changed", "legacy revision changed");
    }
    // A real lock also wipes the entries, so check liveness before the state
    // comparison: the correct outcome is VaultLockedError, not a content diff.
    if (options.liveness && !options.liveness.isLive()) throw new VaultLockedError();
    assertAccepted(vault.entries, vault.envelopes, "after backup");

    // The current commit schema can carry the known fields only. Rather than
    // silently dropping unknown metadata, preserve the backup and fail closed.
    const unsupported = unsupportedLegacyMetadata(backup);
    if (unsupported.length > 0) {
      throw new LegacyMigrationError(
        "legacy_wire_unsupported_metadata",
        `legacy wire has metadata this version cannot preserve: ${unsupported.join(", ")}`,
      );
    }
  } catch (error) {
    await finish("rejected");
    throw error;
  }

  let preparedDigest: Uint8Array | null = null;
  try {
    const committed = await commitSnapshot(vault, commitEntries, commitEnvelopes, {
      ...(options.liveness ? { liveness: options.liveness } : {}),
      onPrepared: async (digest) => {
        attempt = {
          ...attempt,
          preparedManifestDigest: bytesToBase64(digest),
          state: "prepared",
        };
        let stored: boolean;
        try {
          stored = await reservation.transition(attempt);
        } catch {
          throw new LegacyMigrationError("legacy_attempt_not_recorded");
        }
        if (!stored) throw new LegacyMigrationError("legacy_attempt_not_recorded");
        preparedDigest = digest;
      },
    });
    await finish("resolved");
    return { status: "migrated", vault: committed };
  } catch (error) {
    if (error instanceof CommitConflict) {
      let head: VaultSnapshot;
      try {
        head = await fetchFreshSnapshot(vault.vaultId);
      } catch {
        await finish("rejected");
        return { status: "conflict" };
      }
      if (!head.sealedManifest) {
        await finish("rejected");
        return { status: "conflict" };
      }
      if (options.liveness && !options.liveness.isLive()) throw new VaultLockedError();
      let acceptedWinner: UnlockedVault;
      try {
        acceptedWinner = await acceptSnapshot(
          head,
          vault.vaultKey,
          vault.unlockedWith,
          [],
          undefined,
          options.liveness,
        );
      } catch {
        await finish("unknown");
        return { status: "unknown" };
      }
      if (options.liveness && !options.liveness.isLive()) {
        discardOpenedVault(acceptedWinner);
        throw new VaultLockedError();
      }
      await finish("resolved");
      return { status: "conflict", vault: acceptedWinner };
    }
    if (error instanceof VaultLockedError || error instanceof LegacyMigrationError) throw error;
    if (error instanceof ApiError && error.status !== 409 && error.status < 500) {
      await finish("rejected");
      throw new LegacyMigrationError("legacy_migration_rejected");
    }
    const prepared = preparedDigest;
    if (!prepared) throw error;
    // UNKNOWN: a read cannot prove non-acceptance (inflight/stale read). Only
    // the exact prepared revision + manifest digest is success; a legacy head
    // is not evidence either way and must not trigger another POST.
    try {
      const head = await fetchFreshSnapshot(vault.vaultId);
      if (
        head.revision === vault.revision + 1 &&
        head.sealedManifest &&
        equalBytes(sealedManifestDigest(head.sealedManifest), prepared)
      ) {
        verifySnapshotManifest(
          head.sealedManifest,
          { entries: head.entries, envelopes: head.envelopes },
          {
            vaultKey: vault.vaultKey,
            vaultId: head.vaultId,
            revision: head.revision,
            vaultKeyVersion: head.vaultKeyVersion,
          },
        );
        if (options.liveness && !options.liveness.isLive()) throw new VaultLockedError();
        const acceptedHead = await acceptSnapshot(
          head,
          vault.vaultKey,
          vault.unlockedWith,
          [],
          undefined,
          options.liveness,
        );
        if (options.liveness && !options.liveness.isLive()) {
          discardOpenedVault(acceptedHead);
          throw new VaultLockedError();
        }
        await finish("resolved");
        return { status: "migrated", vault: acceptedHead };
      }
    } catch (headError) {
      if (headError instanceof VaultLockedError) throw headError;
    }
    await finish("unknown");
    return { status: "unknown" };
  }
}

/**
 * Recover this device's Device Key only when it is already on disk — no
 * WebAuthn ceremony. That means a local wrapping key plus a stored device-key
 * envelope (typically `uv_gated_local`). PRF / largeBlob need an authenticator
 * `get` and are skipped; the caller omits the device envelope and re-enrols.
 */
async function tryLocalDeviceKey(
  vaultId: string,
  currentDeviceId: string,
): Promise<{ deviceKey: Uint8Array; deviceKeyVersion: number } | null> {
  let record;
  try {
    record = await store().load(vaultId, currentDeviceId);
  } catch {
    return null;
  }
  if (!record?.wrappingKey || !record.deviceKeyEnvelope) return null;
  const wrappingKey = base64ToBytes(record.wrappingKey);
  try {
    const deviceKeyEnvelope = decodeDeviceKeyEnvelope(record.deviceKeyEnvelope);
    const deviceKey = unwrapDeviceKey(deviceKeyEnvelope, {
      deviceWrappingKey: wrappingKey,
      vaultId,
      deviceId: currentDeviceId,
      credentialId: base64ToBytes(record.credentialId),
      deviceKeyVersion: record.deviceKeyVersion,
    });
    return { deviceKey, deviceKeyVersion: record.deviceKeyVersion };
  } catch {
    return null;
  } finally {
    zeroize(wrappingKey);
  }
}

export interface EnabledDeviceUnlock {
  vault: UnlockedVault;
  mechanism: DeviceUnlockMechanism;
}

/**
 * Add this device as a way in (webauthn-prf.md §2.1). Requires an unlocked
 * vault: the Device Key wraps the Vault Key we already hold.
 */
export async function enableDeviceUnlockForVault(
  vault: UnlockedVault,
  accountEmail: string,
  liveness?: VaultLiveness,
): Promise<EnabledDeviceUnlock> {
  liveness?.assertLive();
  const id = deviceId();
  const description = describeDevice();
  await api.registerDevice(vault.vaultId, {
    deviceId: id,
    label: description.label,
    platform: description.platform,
    userAgentSummary: description.userAgentSummary,
  });
  liveness?.assertLive();

  const challenges = serverChallenges(vault.vaultId, id);
  try {
    const result = await enableDeviceUnlock({
      client: client(),
      store: store(),
      vaultKey: vault.vaultKey,
      vaultId: vault.vaultId,
      deviceId: id,
      vaultKeyVersion: vault.vaultKeyVersion,
      deviceKeyVersion: nextDeviceKeyVersion(vault.envelopes, id),
      rpId: rpId(),
      challenges: challenges.provider,
      user: {
        id: new TextEncoder().encode(accountEmail),
        name: accountEmail,
        displayName: accountEmail,
      },
    });

    if (liveness && !liveness.isLive()) {
      // The ceremony may already have saved a record that wrapped the
      // zeroized VK. Remove it before it can be offered as an unlock path.
      await store().remove(vault.vaultId, id).catch(() => undefined);
      throw new VaultLockedError();
    }

    const credentialIdBase64 = bytesToBase64(result.credentialId);
    const create = challenges.takeCreate();
    const attestation = create?.artifact;
    await api.registerCredential(vault.vaultId, id, {
      credentialId: credentialIdBase64,
      rpId: rpId(),
      mechanism: result.mechanism,
      prfSupported: result.mechanism === "prf",
      largeBlobSupported: result.mechanism === "large_blob",
      ...(create &&
      attestation?.attestationObject &&
      attestation.attestationObject.byteLength > 0
        ? {
            challengeId: create.challengeId,
            challenge: create.challenge,
            clientDataJSON: arrayBufferToB64(attestation.clientDataJSON),
            attestationObject: arrayBufferToB64(attestation.attestationObject),
          }
        : {}),
    });

    const envelopes = [
      ...vault.envelopes.filter(
        (envelope) => !(envelope.type === "device" && envelope.deviceId === id),
      ),
      result.deviceEnvelope,
    ];
    const updated = await commitSnapshot(
      vault,
      vault.entries,
      envelopes,
      liveness ? { liveness } : undefined,
    );
    if (liveness && !liveness.isLive()) {
      lock(updated);
      throw new VaultLockedError();
    }

    if (result.mirrorableDeviceKeyEnvelope) {
      await api.putDeviceKeyEnvelope(
        vault.vaultId,
        id,
        credentialIdBase64,
        encodeDeviceKeyEnvelope(result.mirrorableDeviceKeyEnvelope),
        updated.revision,
      );
    }

    return { vault: updated, mechanism: result.mechanism };
  } finally {
    await challenges.consumeAll();
  }
}

/**
 * Soft revocation (crypto-protocol.md §7): drop the device envelope in the next
 * revision. A device that already knows this Vault Key still knows it, so a
 * suspected compromise needs a hard rotation instead.
 */
export async function revokeDevice(
  vault: UnlockedVault,
  targetDeviceId: string,
  liveness?: VaultLiveness,
): Promise<UnlockedVault> {
  liveness?.assertLive();
  await api.revokeDevice(vault.vaultId, targetDeviceId);
  // A lock during DELETE must not seal the next snapshot under 00…00.
  liveness?.assertLive();
  const envelopes = vault.envelopes.filter(
    (envelope) => !(envelope.type === "device" && envelope.deviceId === targetDeviceId),
  );
  return commitSnapshot(
    vault,
    vault.entries,
    envelopes,
    liveness ? { liveness } : undefined,
  );
}

function recoveryEnvelopeOf(vault: UnlockedVault): KeyEnvelope {
  const envelope = vault.envelopes.find((candidate) => candidate.type === "recovery");
  if (!envelope) throw new Error("snapshot has no recovery envelope");
  return envelope;
}

function assertMasterOpensVault(vault: UnlockedVault, masterPassword: string): {
  masterEnvelope: KeyEnvelope;
  masterKey: Uint8Array;
} {
  const masterEnvelope = vault.envelopes.find((candidate) => candidate.type === "master");
  if (!masterEnvelope) throw new Error("snapshot has no master envelope");
  if (!masterEnvelope.kdf) throw new Error("master envelope is missing kdf parameters");
  const masterKey = deriveMasterKeyFromEnvelope(masterPassword, masterEnvelope);
  try {
    const verified = unwrapVaultKey(masterEnvelope, {
      wrappingKey: masterKey,
      vaultId: vault.vaultId,
      expectType: "master",
      expectVaultKeyVersion: vault.vaultKeyVersion,
    });
    if (
      verified.length !== vault.vaultKey.length ||
      !verified.every((b, i) => b === vault.vaultKey[i])
    ) {
      zeroize(verified);
      throw new Error("master password does not match the unlocked vault key");
    }
    zeroize(verified);
    return { masterEnvelope, masterKey };
  } catch (error) {
    zeroize(masterKey);
    throw error;
  }
}

/**
 * Operator still holds the kit. Same Vault Key, new print. The old key must
 * unwrap the current recovery envelope. Compromised kits must not use this path.
 */
export async function replaceTrustedRecoveryKey(
  vault: UnlockedVault,
  oldRecoveryKeyText: string,
  liveness?: VaultLiveness,
): Promise<{ vault: UnlockedVault; recoveryKey: string }> {
  liveness?.assertLive();
  const recoveryEnvelope = recoveryEnvelopeOf(vault);
  const oldKey = parseRecoveryKey(oldRecoveryKeyText);
  const oldRwk = deriveRecoveryWrappingKey({ recoveryKey: oldKey, vaultId: vault.vaultId });
  try {
    const opened = unwrapVaultKey(recoveryEnvelope, {
      wrappingKey: oldRwk,
      vaultId: vault.vaultId,
      expectType: "recovery",
      expectVaultKeyVersion: vault.vaultKeyVersion,
    });
    if (!equalBytes(opened, vault.vaultKey)) {
      zeroize(opened);
      throw new Error("recovery key does not match the unlocked vault key");
    }
    zeroize(opened);
  } finally {
    zeroize(oldRwk);
  }

  const nextKey = generateRecoveryKey();
  try {
    const nextEnvelope = wrapRecoveryEnvelope({
      reason: "trusted_replacement",
      vaultKey: vault.vaultKey,
      recoveryKey: nextKey,
      vaultId: vault.vaultId,
      vaultKeyVersion: vault.vaultKeyVersion,
      previousVaultKeyVersion: vault.vaultKeyVersion,
      previousRecoveryKey: oldKey,
    });
    const envelopes = vault.envelopes.map((envelope) =>
      envelope.type === "recovery" ? nextEnvelope : envelope,
    );
    const updated = await commitSnapshot(
      vault,
      vault.entries,
      envelopes,
      liveness ? { liveness } : undefined,
    );
    return { vault: updated, recoveryKey: formatRecoveryKey(nextKey) };
  } finally {
    zeroize(oldKey, nextKey);
  }
}

/**
 * The printed kit may be stolen. MUST mint VK₂ and a new recovery key. The
 * stolen print still unwraps VK₁; it must not wrap VK₂. Other devices re-enrol.
 */
export async function rotateCompromisedRecovery(
  vault: UnlockedVault,
  options: {
    masterPassword: string;
    previousRecoveryKeyText?: string;
    liveness?: VaultLiveness;
  },
): Promise<{ vault: UnlockedVault; recoveryKey: string }> {
  options.liveness?.assertLive();
  const { masterEnvelope, masterKey } = assertMasterOpensVault(vault, options.masterPassword);
  const previousRecoveryKey = options.previousRecoveryKeyText
    ? parseRecoveryKey(options.previousRecoveryKeyText)
    : undefined;
  const nextVaultKeyVersion = vault.vaultKeyVersion + 1;
  const vaultKey2 = generateVaultKey();
  const { salt: _oldSalt, ...kdfParams } = masterEnvelope.kdf!;
  const salt2 = generateSalt(16);
  const masterKey2 = deriveMasterKey(options.masterPassword, salt2, kdfParams);
  const nextRecoveryKey = generateRecoveryKey();

  const currentId = deviceId();
  let localDevice: { deviceKey: Uint8Array; deviceKeyVersion: number } | null = null;
  const selfEntitled = vault.envelopes.some(
    (envelope) => envelope.type === "device" && envelope.deviceId === currentId,
  );
  if (selfEntitled) {
    localDevice = await tryLocalDeviceKey(vault.vaultId, currentId);
  }

  let transferredVaultKey = false;
  try {
    options.liveness?.assertLive();
    const envelopes: KeyEnvelope[] = [
      wrapVaultKey({
        vaultKey: vaultKey2,
        wrappingKey: masterKey2,
        vaultId: vault.vaultId,
        type: "master",
        vaultKeyVersion: nextVaultKeyVersion,
        kdf: kdfParamsFrom(kdfParams, salt2),
      }),
      wrapRecoveryEnvelope({
        reason: "compromised_rotation",
        vaultKey: vaultKey2,
        recoveryKey: nextRecoveryKey,
        vaultId: vault.vaultId,
        vaultKeyVersion: nextVaultKeyVersion,
        previousVaultKeyVersion: vault.vaultKeyVersion,
        ...(previousRecoveryKey ? { previousRecoveryKey } : {}),
      }),
    ];
    if (localDevice) {
      envelopes.push(
        wrapVaultKey({
          vaultKey: vaultKey2,
          wrappingKey: localDevice.deviceKey,
          vaultId: vault.vaultId,
          type: "device",
          vaultKeyVersion: nextVaultKeyVersion,
          deviceId: currentId,
          deviceKeyVersion: localDevice.deviceKeyVersion,
        }),
      );
    }
    const previousKey = vault.vaultKey;
    const updated = await commitSnapshot(vault, vault.entries, envelopes, {
      vaultKey: vaultKey2,
      vaultKeyVersion: nextVaultKeyVersion,
      ...(options.liveness ? { liveness: options.liveness } : {}),
    });
    transferredVaultKey = true;
    zeroize(previousKey);
    return { vault: updated, recoveryKey: formatRecoveryKey(nextRecoveryKey) };
  } finally {
    zeroize(masterKey, masterKey2, nextRecoveryKey, previousRecoveryKey);
    if (!transferredVaultKey) zeroize(vaultKey2);
    if (localDevice) zeroize(localDevice.deviceKey);
  }
}

/**
 * Hard revocation: rotate the Vault Key so a device that already held VK₁
 * cannot decrypt the next snapshot. Soft DELETE is metadata only; this is the
 * cryptographic step (docs/security-boundary.md §4, vault-revision.md §5).
 *
 * Device envelopes are included only when this client already has a device
 * envelope in the current snapshot *and* can wrap without a new WebAuthn
 * ceremony (local DK). Otherwise the snapshot has master (+ recovery) only and
 * every device re-enrols after master unlock. Leftover IndexedDB after a soft
 * revoke does not re-attach this device.
 *
 * Order is mandatory: CAS commit under VK₂ succeeds before metadata DELETE.
 * The local receipt is returned before the caller reconciles metadata.
 * On 409, no receipt is returned and no metadata request is made.
 */
export async function hardRevokeDevice(
  vault: UnlockedVault,
  options: {
    targetDeviceId: string;
    masterPassword: string;
    recoveryKeyText?: string;
  },
): Promise<CommittedHardRevoke> {
  const { targetDeviceId, masterPassword, recoveryKeyText } = options;
  const masterEnvelope = vault.envelopes.find((candidate) => candidate.type === "master");
  if (!masterEnvelope) throw new Error("snapshot has no master envelope");
  if (!masterEnvelope.kdf) throw new Error("master envelope is missing kdf parameters");

  const masterKey = deriveMasterKeyFromEnvelope(masterPassword, masterEnvelope);
  try {
    const verified = unwrapVaultKey(masterEnvelope, {
      wrappingKey: masterKey,
      vaultId: vault.vaultId,
      expectType: "master",
      expectVaultKeyVersion: vault.vaultKeyVersion,
    });
    // Confirms the password opens the same VK we hold unlocked.
    if (
      verified.length !== vault.vaultKey.length ||
      !verified.every((b, i) => b === vault.vaultKey[i])
    ) {
      zeroize(verified);
      throw new Error("master password does not match the unlocked vault key");
    }
    zeroize(verified);
  } catch (error) {
    zeroize(masterKey);
    throw error;
  }

  const recoveryEnvelope = vault.envelopes.find((candidate) => candidate.type === "recovery");
  let recoveryKey: Uint8Array | null = null;
  let recoveryWrappingKey: Uint8Array | null = null;
  if (recoveryEnvelope) {
    if (!recoveryKeyText) {
      zeroize(masterKey);
      throw new Error("recovery key is required because this vault has a recovery envelope");
    }
    recoveryKey = parseRecoveryKey(recoveryKeyText);
    recoveryWrappingKey = deriveRecoveryWrappingKey({
      recoveryKey,
      vaultId: vault.vaultId,
    });
    try {
      const opened = unwrapVaultKey(recoveryEnvelope, {
        wrappingKey: recoveryWrappingKey,
        vaultId: vault.vaultId,
        expectType: "recovery",
        expectVaultKeyVersion: vault.vaultKeyVersion,
      });
      if (!equalBytes(opened, vault.vaultKey)) {
        zeroize(opened);
        throw new Error("recovery key does not match the unlocked vault key");
      }
      zeroize(opened);
    } catch (error) {
      zeroize(masterKey, recoveryKey, recoveryWrappingKey);
      throw error;
    }
  }

  const nextVaultKeyVersion = vault.vaultKeyVersion + 1;
  const vaultKey2 = generateVaultKey();
  const { salt: _oldSalt, ...kdfParams } = masterEnvelope.kdf;
  const salt2 = generateSalt(16);
  const masterKey2 = deriveMasterKey(masterPassword, salt2, kdfParams);

  const currentId = deviceId();
  let localDevice: { deviceKey: Uint8Array; deviceKeyVersion: number } | null = null;
  // Only continue an existing device enrolment. Leftover IndexedDB after a soft
  // revoke must not re-attach this device (would 422 if revoked_at is set).
  const selfEntitled = vault.envelopes.some(
    (envelope) => envelope.type === "device" && envelope.deviceId === currentId,
  );
  if (targetDeviceId !== currentId && selfEntitled) {
    localDevice = await tryLocalDeviceKey(vault.vaultId, currentId);
  }

  let transferredVaultKey = false;
  try {
    const envelopes: KeyEnvelope[] = [
      wrapVaultKey({
        vaultKey: vaultKey2,
        wrappingKey: masterKey2,
        vaultId: vault.vaultId,
        type: "master",
        vaultKeyVersion: nextVaultKeyVersion,
        kdf: kdfParamsFrom(kdfParams, salt2),
      }),
    ];
    if (recoveryWrappingKey) {
      envelopes.push(
        wrapVaultKey({
          vaultKey: vaultKey2,
          wrappingKey: recoveryWrappingKey,
          vaultId: vault.vaultId,
          type: "recovery",
          vaultKeyVersion: nextVaultKeyVersion,
        }),
      );
    }
    if (localDevice) {
      envelopes.push(
        wrapVaultKey({
          vaultKey: vaultKey2,
          wrappingKey: localDevice.deviceKey,
          vaultId: vault.vaultId,
          type: "device",
          vaultKeyVersion: nextVaultKeyVersion,
          deviceId: currentId,
          deviceKeyVersion: localDevice.deviceKeyVersion,
        }),
      );
    }

    const previousKey = vault.vaultKey;
    // CAS under VK₂. On 409 CommitConflict propagates — DELETE must not run.
    const updated = await commitSnapshot(vault, vault.entries, envelopes, {
      vaultKey: vaultKey2,
      vaultKeyVersion: nextVaultKeyVersion,
    });
    transferredVaultKey = true;

    // This is already committed. Never let metadata I/O hide this receipt.
    zeroize(previousKey);
    const selfRevoked = targetDeviceId === currentId;
    if (selfRevoked) {
      lock(vault);
      lock(updated);
      // The new snapshot already omits self. Storage hygiene must not delay
      // returning the committed receipt and adopting the locked caller state.
      try {
        void store().remove(vault.vaultId, currentId).catch(() => undefined);
      } catch { /* Local hygiene cannot hide an acknowledged commit. */ }
    }
    return { vault: updated, targetDeviceId, selfRevoked };
  } finally {
    zeroize(masterKey, masterKey2);
    if (!transferredVaultKey) zeroize(vaultKey2);
    if (recoveryKey) zeroize(recoveryKey);
    if (recoveryWrappingKey) zeroize(recoveryWrappingKey);
    if (localDevice) zeroize(localDevice.deviceKey);
  }
}

export function lock(vault: UnlockedVault | null): void {
  if (!vault) return;
  zeroize(vault.vaultKey);
  for (const entry of vault.entries) {
    wipeVaultEntry(entry);
  }
}
