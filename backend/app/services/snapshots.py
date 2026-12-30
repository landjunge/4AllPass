"""Persist and load opaque vault snapshots.

The server never decrypts envelopes, entries, or the sealed manifest. It only
checks structure, CAS (docs/vault-revision.md §4), vault-key-version
monotonicity, that a master envelope is present so the vault cannot be
committed into an unrecoverable state, that revoked device envelopes are not
re-attached, and that sealedManifest is present after the initial revision.
"""

from __future__ import annotations

import time

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.encoding import b64decode, b64encode
from app.models.device import Device
from app.models.entry import EncryptedEntry
from app.models.enums import EnvelopeType
from app.models.key_envelope import KeyEnvelope
from app.models.snapshot import VaultSnapshot
from app.models.vault import PendingEntry, RemovedEntry, Vault
from app.schemas.snapshot import (
    SnapshotCommit,
    VaultRevisionSummary,
    WireEncryptedEntry,
    WireKdfParams,
    WireKeyEnvelope,
    WireSealedManifest,
    WireVaultSnapshot,
)


class RevisionConflict(Exception):
    def __init__(self, current_revision: int) -> None:
        super().__init__("revision conflict")
        self.current_revision = current_revision


def _envelope_from_wire(snapshot_id, wire: WireKeyEnvelope) -> KeyEnvelope:
    if wire.type == "device" and not wire.device_id:
        raise HTTPException(status_code=422, detail="device envelope is missing deviceId")
    if wire.type == "master" and wire.kdf is None:
        raise HTTPException(status_code=422, detail="master envelope is missing kdf")
    if wire.type != "master" and wire.kdf is not None:
        raise HTTPException(status_code=422, detail="only master envelopes may carry kdf")
    if wire.type != "device" and wire.device_id is not None:
        raise HTTPException(status_code=422, detail="deviceId is only valid on device envelopes")
    return KeyEnvelope(
        snapshot_id=snapshot_id,
        type=EnvelopeType(wire.type),
        device_id=wire.device_id,
        vault_key_version=wire.vault_key_version,
        device_key_version=wire.device_key_version,
        kdf_params=wire.kdf.model_dump(by_alias=True) if wire.kdf else None,
        encryption=wire.encryption,
        nonce=b64decode(wire.nonce, label="envelope.nonce"),
        ciphertext=b64decode(wire.ciphertext, label="envelope.ciphertext"),
        tag=b64decode(wire.tag, label="envelope.tag"),
        crypto_version=wire.version,
    )


def _entry_from_wire(snapshot_id, wire: WireEncryptedEntry) -> EncryptedEntry:
    return EncryptedEntry(
        snapshot_id=snapshot_id,
        entry_id=wire.id,
        schema_version=wire.schema_version,
        crypto_version=wire.crypto_version,
        vault_key_version=wire.vault_key_version,
        nonce=b64decode(wire.nonce, label="entry.nonce"),
        ciphertext=b64decode(wire.ciphertext, label="entry.ciphertext"),
        tag=b64decode(wire.tag, label="entry.tag"),
    )


def _sealed_manifest_to_storage(wire: WireSealedManifest | None) -> dict | None:
    if wire is None:
        return None
    # Persist the exact client-supplied strings. Do not decode/re-encode.
    return wire.model_dump(by_alias=True)


def _sealed_manifest_from_storage(value: dict | None) -> WireSealedManifest | None:
    if not value:
        return None
    return WireSealedManifest.model_validate(value)


def _wire_envelopes(snapshot: VaultSnapshot) -> list[WireKeyEnvelope]:
    envelopes: list[WireKeyEnvelope] = []
    for env in snapshot.envelopes:
        kdf = None
        if env.kdf_params:
            kdf = WireKdfParams.model_validate(env.kdf_params)
        envelopes.append(
            WireKeyEnvelope(
                version=env.crypto_version,
                type=env.type.value,
                vault_key_version=env.vault_key_version,
                encryption=env.encryption,  # type: ignore[arg-type]
                nonce=b64encode(env.nonce),
                ciphertext=b64encode(env.ciphertext),
                tag=b64encode(env.tag),
                device_id=env.device_id,
                device_key_version=env.device_key_version,
                kdf=kdf,
            )
        )
    return envelopes


def snapshot_to_wire(vault_id, snapshot: VaultSnapshot) -> WireVaultSnapshot:
    envelopes = _wire_envelopes(snapshot)
    entries = [
        WireEncryptedEntry(
            id=entry.entry_id,
            schema_version=entry.schema_version,
            crypto_version=entry.crypto_version,
            vault_key_version=entry.vault_key_version,
            nonce=b64encode(entry.nonce),
            ciphertext=b64encode(entry.ciphertext),
            tag=b64encode(entry.tag),
        )
        for entry in snapshot.entries
    ]
    return WireVaultSnapshot(
        vault_id=vault_id,
        revision=snapshot.revision,
        vault_key_version=snapshot.vault_key_version,
        crypto_protocol_version=snapshot.crypto_protocol_version,
        envelopes=envelopes,
        entries=entries,
        sealed_manifest=_sealed_manifest_from_storage(snapshot.sealed_manifest),
    )


async def load_active_snapshot(db: AsyncSession, vault: Vault) -> VaultSnapshot | None:
    if vault.active_snapshot_id is None:
        return None
    result = await db.execute(
        select(VaultSnapshot)
        .where(VaultSnapshot.id == vault.active_snapshot_id)
        .options(selectinload(VaultSnapshot.envelopes), selectinload(VaultSnapshot.entries))
    )
    return result.scalar_one_or_none()


async def load_snapshot_at_revision(
    db: AsyncSession, vault: Vault, revision: int
) -> VaultSnapshot | None:
    """Read one superseded revision. Still opaque; still owner-scoped.

    Reading an older revision is not an advance and must never move the CAS
    pointer: restoring is a normal forward commit of N+1 by the client
    (docs/vault-revision.md §4). Whether the returned ciphertext can be opened
    at all is the client's problem — a revision sealed under an earlier
    ``vault_key_version`` stays unreadable to anyone who no longer holds that
    Vault Key, which is the point of rotation.
    """
    result = await db.execute(
        select(VaultSnapshot)
        .where(VaultSnapshot.vault_id == vault.id, VaultSnapshot.revision == revision)
        .options(selectinload(VaultSnapshot.envelopes), selectinload(VaultSnapshot.entries))
    )
    return result.scalar_one_or_none()


async def list_revisions(db: AsyncSession, vault: Vault) -> list[VaultRevisionSummary]:
    """Metadata only: no envelopes, no entries, no manifest, no ciphertext."""
    active_revision = await db.scalar(
        select(VaultSnapshot.revision).where(VaultSnapshot.id == vault.active_snapshot_id)
    )
    result = await db.execute(
        select(
            VaultSnapshot.revision,
            VaultSnapshot.vault_key_version,
            VaultSnapshot.created_at,
            func.count(EncryptedEntry.id),
        )
        .outerjoin(EncryptedEntry, EncryptedEntry.snapshot_id == VaultSnapshot.id)
        .where(VaultSnapshot.vault_id == vault.id)
        .group_by(VaultSnapshot.id)
        .order_by(VaultSnapshot.revision.desc())
    )
    return [
        VaultRevisionSummary(
            revision=revision,
            vault_key_version=vault_key_version,
            created_at=created_at,
            entry_count=entry_count,
            is_active=revision == active_revision,
        )
        for revision, vault_key_version, created_at, entry_count in result.all()
    ]


async def _lock_vault_and_current(
    db: AsyncSession, vault: Vault
) -> tuple[Vault, VaultSnapshot | None]:
    """Serialize writers and read the live CAS pointer (docs/vault-revision.md B7).

    Postgres: ``SELECT … FOR UPDATE``. SQLite: the engine already opened
    ``BEGIN IMMEDIATE`` (docs/security-boundary.md §5). Unique
    ``(vault_id, revision)`` is the last line of defence on both.
    """
    stmt = select(Vault.active_snapshot_id).where(Vault.id == vault.id)
    bind = db.get_bind()
    if bind.dialect.name != "sqlite":
        stmt = stmt.with_for_update()
    result = await db.execute(stmt)
    pointer = result.scalar_one()
    vault.active_snapshot_id = pointer
    if pointer is None:
        return vault, None
    snapshot = await db.execute(
        select(VaultSnapshot)
        .where(VaultSnapshot.id == pointer)
        .options(selectinload(VaultSnapshot.envelopes), selectinload(VaultSnapshot.entries))
    )
    return vault, snapshot.scalar_one_or_none()


RETENTION_MS = 14 * 86400 * 1000


def now_ms() -> int:
    return time.time_ns() // 1_000_000


async def sync_deadlines(db: AsyncSession, vault: Vault, payload: SnapshotCommit, purged: set[str]) -> None:
    marked = set(payload.trashed_entry_ids)
    restored = payload.restored_entry_id
    if vault.crypto_protocol_version != 1:
        if marked or restored is not None or purged:
            raise HTTPException(409, "unsupported trash protocol")
        return
    present = {row.id for row in payload.entries}
    if not marked <= present or len(marked) != len(payload.trashed_entry_ids):
        raise HTTPException(409, "invalid pending set")
    pending = {row.entry_id: row for row in await db.scalars(
        select(PendingEntry).where(PendingEntry.vault_id == vault.id))}
    now = now_ms()
    if restored is not None:
        if restored not in pending or restored in marked or restored not in present or purged:
            raise HTTPException(409, "invalid restore")
        if pending[restored].expires_at <= now:
            raise HTTPException(410, "retention expired")
        await db.delete(pending.pop(restored))
    for entry_id, row in pending.items():
        if entry_id in purged:
            await db.delete(row)
        elif entry_id not in marked:
            raise HTTPException(409, "pending trash would be lost")
        elif not purged and row.expires_at <= now:
            raise HTTPException(410, "retention expired")
    for entry_id in marked - pending.keys():
        db.add(PendingEntry(vault_id=vault.id, entry_id=entry_id, expires_at=now + RETENTION_MS))


async def commit_snapshot(db: AsyncSession, vault: Vault, payload: SnapshotCommit,
                          *, purged: set[str] | None = None, authorized: bool = False,
                          _expiry_source: VaultSnapshot | None = None) -> VaultSnapshot:
    if payload.crypto_protocol_version not in (1, 2):
        raise HTTPException(status_code=422, detail="unsupported cryptoProtocolVersion")
    if payload.crypto_protocol_version != vault.crypto_protocol_version:
        raise HTTPException(status_code=422, detail="cryptoProtocolVersion does not match vault")
    if not any(env.type == "master" for env in payload.envelopes):
        raise HTTPException(status_code=422, detail="snapshot must include a master envelope")

    vault, current = await _lock_vault_and_current(db, vault)
    current_revision = current.revision if current is not None else 0
    current_vault_key_version = current.vault_key_version if current is not None else 0
    expected = current_revision if payload.expected_revision is None else payload.expected_revision

    if expected != current_revision or payload.revision != current_revision + 1:
        raise RevisionConflict(current_revision)
    if payload.vault_key_version < current_vault_key_version:
        raise HTTPException(status_code=422, detail="vaultKeyVersion must not decrease")

    if payload.vault_key_version > current_vault_key_version + 1:
        raise HTTPException(status_code=422, detail="invalid vaultKeyVersion step")

    if any(row.vault_key_version != payload.vault_key_version for row in (*payload.entries, *payload.envelopes)):
        raise HTTPException(status_code=422, detail="inconsistent vaultKeyVersion")
    if payload.entries:
        removed = set(await db.scalars(select(RemovedEntry.entry_id).where(RemovedEntry.vault_id == vault.id)))
        if any(row.id in removed for row in payload.entries):
            raise HTTPException(status_code=409, detail="entry was removed")

    # After the first revision, every commit must carry a sealed manifest.
    # The server stores it opaque — it does not open it under the Vault Key.
    if current_revision >= 1 and payload.sealed_manifest is None:
        raise HTTPException(status_code=422, detail="sealedManifest is required")

    # Soft DELETE only sets revoked_at. Refuse to let a client put that device's
    # envelope back into a later snapshot (hard rotation omits it; soft omits it).
    revoked = await db.execute(
        select(Device.device_id).where(
            Device.vault_id == vault.id,
            Device.revoked_at.is_not(None),
        )
    )
    revoked_ids = set(revoked.scalars().all())
    if any(env.type == "device" and env.device_id in revoked_ids for env in payload.envelopes):
        # A metadata DELETE can commit before the client removes the envelope.
        # A presealed expiry manifest authenticates the existing envelope set:
        # only the offline worker may carry it unchanged from this locked head.
        # Password-confirmed arm/purge requests also set authorized and must
        # never inherit this exception. No request field selects the source.
        unchanged_expiry = (
            current is not None and _expiry_source is current
            and payload.crypto_protocol_version == 1 and authorized and bool(purged)
            and payload.vault_key_version == current.vault_key_version
            and payload.envelopes == _wire_envelopes(current)
        )
        if not unchanged_expiry:
            raise HTTPException(status_code=422, detail="snapshot includes envelope for a revoked device")

    if payload.crypto_protocol_version != 1 and (payload.expiry_steps or payload.carry_expiry):
        raise HTTPException(409, "unsupported expiry protocol")
    await sync_deadlines(db, vault, payload, purged or set())
    snapshot = VaultSnapshot(
        vault_id=vault.id,
        revision=payload.revision,
        vault_key_version=payload.vault_key_version,
        crypto_protocol_version=payload.crypto_protocol_version,
        sealed_manifest=_sealed_manifest_to_storage(payload.sealed_manifest),
    )
    db.add(snapshot)
    try:
        await db.flush()
    except IntegrityError as exc:
        # The route rolls back its transaction, the background sweep its own savepoint.
        raise RevisionConflict(current_revision) from exc

    try:
        db.add_all([_envelope_from_wire(snapshot.id, env) for env in payload.envelopes])
        db.add_all([_entry_from_wire(snapshot.id, entry) for entry in payload.entries])
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    await db.flush()
    # Flip the CAS pointer only after the new snapshot is fully written.
    vault.active_snapshot_id = snapshot.id
    await db.flush()

    result = await db.execute(
        select(VaultSnapshot)
        .where(VaultSnapshot.id == snapshot.id)
        .options(selectinload(VaultSnapshot.envelopes), selectinload(VaultSnapshot.entries))
    )
    stored = result.scalar_one()
    if payload.crypto_protocol_version == 1:
        from app.services.expiry import install
        await install(db, vault, payload, authorized=authorized)
    return stored
