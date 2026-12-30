"""Advance presealed v1 states while the client is offline.

All operations run under the vault writer lock in the caller's transaction.
A new deletion order needs explicit confirmation. An unrelated edit may only
extend the existing chain with its own new head and ephemeral successors.
"""
from collections import defaultdict
import logging

from fastapi import HTTPException
from sqlalchemy import select, delete, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.entry import EncryptedEntry
from app.models.snapshot import VaultSnapshot
from app.models.vault import ExpiryQueue, PendingEntry, RemovedEntry, Vault
from app.schemas.snapshot import ExpiryStep, SnapshotCommit
from app.services.snapshots import commit_snapshot, load_active_snapshot, snapshot_to_wire


def require(condition):
    if not condition:
        raise HTTPException(409, "inconsistent trash schedule")


async def deadlines(db, vid):
    return dict((await db.execute(select(PendingEntry.entry_id, PendingEntry.expires_at)
                                  .where(PendingEntry.vault_id == vid))).all())


async def history(db, vid, ids):
    # Only metadata, never fetch all entry bodies. Match the exact subset per revision.
    rows = await db.execute(select(VaultSnapshot.revision, EncryptedEntry.entry_id)
                            .join(EncryptedEntry, EncryptedEntry.snapshot_id == VaultSnapshot.id)
                            .where(VaultSnapshot.vault_id == vid, EncryptedEntry.entry_id.in_(ids)))
    entries = defaultdict(set)
    for revision, entry in rows:
        entries[revision].add(entry)
    manifests = dict((await db.execute(select(VaultSnapshot.revision, VaultSnapshot.sealed_manifest).where(
        VaultSnapshot.vault_id == vid, VaultSnapshot.revision.in_(entries.keys())
    ))).all())
    return entries, manifests


async def install(db, vault, head, *, authorized=False):
    """Validate all steps *before* accepting a move or superseding a plan."""
    vid = vault.id
    queue = await db.get(ExpiryQueue, vid)
    expected = set(head.trashed_entry_ids)
    steps = head.expiry_steps
    if not expected:
        require(not steps and not head.carry_expiry)
        if queue:
            await db.delete(queue)
        return
    require(steps and vault.crypto_protocol_version == 1 and head.revision + len(steps) <= 2147483647)
    due = await deadlines(db, vid)
    require(expected == set(due))
    if head.carry_expiry:
        require(queue and queue.revision + 1 == head.revision)
        retained = queue.steps
        if head.restored_entry_id is not None:
            # Undoing the last singleton order cannot change a prior transition.
            require(retained and retained[-1]["ids"] == [head.restored_entry_id])
            retained = retained[:-1]
        require(len(retained) == len(steps))
        for new, stored in zip(steps, retained, strict=True):
            old = ExpiryStep.model_validate(stored)
            require(old.ids == new.ids and all(r.revision >= head.revision for r in new.replacements))
            new.replacements.extend(r for r in old.replacements if r.revision < head.revision)
            # A carry must still be readable by the schema on the next service start.
            require(len(new.replacements) <= 10000)
    else:
        require(authorized)
    affected, manifests = await history(db, vid, expected)
    remaining = set(expected)
    for index, step in enumerate(steps, 1):
        ids = set(step.ids)
        require(ids and len(ids) == len(step.ids) and ids <= remaining)
        next_due = min(due[k] for k in remaining)
        require(all(due[k] == next_due for k in ids))
        revisions = {rev for rev, items in affected.items() if ids & items}
        require(revisions and len(revisions) == len(step.replacements) and
                {r.revision for r in step.replacements} == revisions)
        for change in step.replacements:
            require(manifests[change.revision] == change.original.model_dump(by_alias=True))
            require(change.original != change.replacement)
            manifests[change.revision] = change.replacement.model_dump(by_alias=True)
        remaining -= ids
        affected[head.revision + index] = remaining.copy()
        manifests[head.revision + index] = step.successor.model_dump(by_alias=True)
    require(not remaining)
    if not queue:
        queue = ExpiryQueue(vault_id=vid)
        db.add(queue)
    queue.revision = head.revision
    queue.retry_after = 0
    queue.due = min(due.values())
    queue.steps = [s.model_dump(by_alias=True) for s in steps]
    await db.flush()


async def rewrite(db: AsyncSession, vid, ids, replacements):
    """Use a CAS on each original. A stale/partial proposal changes nothing."""
    affected = list(await db.scalars(select(VaultSnapshot).where(
        VaultSnapshot.vault_id == vid,
        VaultSnapshot.id.in_(select(EncryptedEntry.snapshot_id).where(EncryptedEntry.entry_id.in_(ids))),
    )))
    by_rev = {r.revision: r for r in replacements}
    require(affected and len(by_rev) == len(replacements) and set(by_rev) == {s.revision for s in affected})
    for snap in affected:
        change = by_rev[snap.revision]
        require(snap.sealed_manifest == change.original.model_dump(by_alias=True)
                and change.original != change.replacement)
        snap.sealed_manifest = change.replacement.model_dump(by_alias=True)
    await db.execute(delete(EncryptedEntry).where(
        EncryptedEntry.snapshot_id.in_([s.id for s in affected]), EncryptedEntry.entry_id.in_(ids)
    ))
    db.add_all(RemovedEntry(vault_id=vid, entry_id=value) for value in ids)
    await db.flush()


async def advance(db, vault, queue, now):
    current = await load_active_snapshot(db, vault)
    require(current and current.revision == queue.revision and vault.crypto_protocol_version == 1)
    step = ExpiryStep.model_validate(queue.steps[0])
    ids = set(step.ids)
    due = await deadlines(db, vault.id)
    require(ids and ids <= due.keys() and all(due[k] == queue.due <= now for k in ids))
    wire = snapshot_to_wire(vault.id, current)
    require(ids <= {e.id for e in wire.entries})
    head = SnapshotCommit(
        expected_revision=current.revision, revision=current.revision + 1,
        crypto_protocol_version=1, vault_key_version=current.vault_key_version,
        envelopes=wire.envelopes, entries=[e for e in wire.entries if e.id not in ids],
        sealed_manifest=step.successor, trashed_entry_ids=sorted(due.keys() - ids),
        expiry_steps=queue.steps[1:],
    )
    await rewrite(db, vault.id, ids, step.replacements)
    await commit_snapshot(db, vault, head, purged=ids, authorized=True, _expiry_source=current)


async def sweep_entries(db, now):
    # An invalid plan must not roll back an unrelated owner's cleanup.
    rows = list(await db.scalars(select(Vault).join(ExpiryQueue, ExpiryQueue.vault_id == Vault.id)
                .where(ExpiryQueue.due <= now, ExpiryQueue.retry_after <= now, Vault.crypto_protocol_version == 1)
                .order_by(Vault.id).limit(32).with_for_update(of=Vault, skip_locked=True)))
    completed = 0
    for vault in rows:
        vid = vault.id
        try:
            async with db.begin_nested():
                queue = await db.get(ExpiryQueue, vault.id, populate_existing=True)
                if queue and queue.due <= now:
                    await advance(db, vault, queue, now)
                    completed += 1
        except Exception:
            # Keep the original deadline, but don't starve later vaults behind a failing batch.
            await db.execute(update(ExpiryQueue).where(ExpiryQueue.vault_id == vid)
                             .values(retry_after=now + 300000).execution_options(synchronize_session=False))
            logging.getLogger(__name__).error("Scheduled entry cleanup unconfirmed")
    return completed
