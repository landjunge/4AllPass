"""Owner-scoped vault trash. SQL deletion never implies erasure of external copies."""
import asyncio
import logging
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, SecretStr
from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_db, get_session_store, get_writable_vault
from app.api.rate_limit import enforce_rate_limit, enforce_write_rate_limit
from app.api.routes.auth import LOCAL_ACCOUNT_EMAIL, password_work
from app.core.config import get_settings
from app.core.security import verify_account_password
from app.core.sessions import SessionStore
from app.db.session import get_session_factory
from app.models.device import Device
from app.models.snapshot import VaultSnapshot
from app.models.user import User
from app.models.vault import ExpiryQueue, PendingEntry, RemovedEntry, RemovedVault, Vault, VaultTrash
from app.services import expiry
from app.schemas.common import WriteModel
from app.schemas.snapshot import ManifestChange, SnapshotCommit, WireVaultSnapshot
from app.core.limits import ID_CHARS_MAX
from app.services.snapshots import RETENTION_MS, RevisionConflict, commit_snapshot, load_active_snapshot, now_ms, snapshot_to_wire

router = APIRouter(prefix="/vault-trash", tags=["vault-trash"])
DB = Annotated[AsyncSession, Depends(get_db)]
Owner = Annotated[User, Depends(get_current_user)]


class Confirmation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    accountPassword: SecretStr | None = Field(default=None, max_length=256)


class Move(Confirmation):
    revision: int = Field(strict=True, ge=1)


class Decision(Confirmation):
    action: Literal["restore", "purge"]
    ticket: UUID


async def confirm(request: Request, user: Owner, store: Annotated[SessionStore, Depends(get_session_store)],
                  form: Confirmation) -> None:
    # Local accounts are only reachable through the paired desktop dependency.
    if get_settings().is_local() and user.email == LOCAL_ACCOUNT_EMAIL and not user.account_password_hash:
        await enforce_write_rate_limit(store, request, "paired-trash")
        return
    await enforce_rate_limit(store, request, "trash")
    if not user.account_password_hash or not form.accountPassword or not await password_work(
        verify_account_password, form.accountPassword.get_secret_value(), user.account_password_hash
    ):
        raise HTTPException(403, "account confirmation required")


def describe(item: VaultTrash) -> dict:
    return {"vaultId": str(item.vault_id), "ticket": str(item.ticket), "expiresAt": item.expires_at}


@router.get("")
async def list_trash(user: Owner, db: DB):
    items = await db.scalars(
        select(VaultTrash).join(Vault, Vault.id == VaultTrash.vault_id)
        .where(Vault.owner_user_id == user.id).order_by(VaultTrash.expires_at)
    )
    return [describe(item) for item in items]


@router.get("/restrictions")
async def restrictions(user: Owner, db: DB):
    erased = list(await db.scalars(select(RemovedVault).where(RemovedVault.owner_user_id == user.id)))
    blocked = [row.vault_id for row in erased]
    blocked.extend(await db.scalars(select(VaultTrash.vault_id).join(Vault, Vault.id == VaultTrash.vault_id)
                                    .where(Vault.owner_user_id == user.id)))
    entries = await db.execute(select(RemovedEntry.vault_id, RemovedEntry.entry_id)
                               .join(Vault, Vault.id == RemovedEntry.vault_id).where(Vault.owner_user_id == user.id))
    pending = await db.execute(select(PendingEntry.vault_id, PendingEntry.entry_id)
                               .join(Vault, Vault.id == PendingEntry.vault_id).where(Vault.owner_user_id == user.id))
    return {"vaults": [str(vid) for vid in blocked],
            "removedVaults": [{"vaultId": str(row.vault_id), "ticket": str(row.ticket)} for row in erased],
            "entries": [{"vaultId": str(vid), "id": entry} for vid, entry in [*entries, *pending]]}


@router.post("/{vault_id}/move")
async def move(form: Move, request: Request, user: Owner, db: DB,
               vault: Annotated[Vault, Depends(get_writable_vault)],
               store: Annotated[SessionStore, Depends(get_session_store)]):
    if vault.crypto_protocol_version != 1:
        raise HTTPException(409, "signed trash not supported")
    await confirm(request, user, store, form)
    head = await db.scalar(select(VaultSnapshot.revision).where(VaultSnapshot.id == vault.active_snapshot_id))
    if head != form.revision:
        raise HTTPException(409, "vault changed")
    item = VaultTrash(vault_id=vault.id, expires_at=now_ms() + RETENTION_MS)
    db.add(item)
    await db.flush()
    return describe(item)


async def erase(db: AsyncSession, vault_id: UUID, ticket: UUID):
    # The caller holds the vault lock and rechecked the ticket. All child
    # tables cascade, including credentials, write receipts and old snapshots.
    owner = await db.scalar(select(Vault.owner_user_id).where(Vault.id == vault_id))
    db.add(RemovedVault(vault_id=vault_id, owner_user_id=owner, ticket=ticket))
    await db.execute(update(Vault).where(Vault.id == vault_id).values(active_snapshot_id=None))
    await db.execute(delete(Vault).where(Vault.id == vault_id))


@router.post("/{vault_id}/decide")
async def decide(vault_id: UUID, form: Decision, request: Request, user: Owner, db: DB,
                 store: Annotated[SessionStore, Depends(get_session_store)]):
    await confirm(request, user, store, form)
    await apply_decision(db, user, request.state.session_device_id, vault_id, form.ticket, form.action)
    response = {"vaultId": str(vault_id), "ticket": str(form.ticket)}
    return response | ({"state": "restored"} if form.action == "restore"
                       else {"state": "database_removed", "externalCopiesVerified": False})


class Ticket(WriteModel):
    vaultId: UUID
    ticket: UUID


class Empty(Confirmation):
    items: list[Ticket] = Field(min_length=1, max_length=1000)


@router.post("/empty")
async def empty(form: Empty, request: Request, user: Owner, db: DB,
                store: Annotated[SessionStore, Depends(get_session_store)]):
    if len({item.vaultId for item in form.items}) != len(form.items):
        raise HTTPException(422, "duplicate vault")
    await confirm(request, user, store, form)
    for item in sorted(form.items, key=lambda x: x.vaultId):
        await apply_decision(db, user, request.state.session_device_id, item.vaultId, item.ticket, "purge")
    return {"state": "database_removed", "externalCopiesVerified": False, "items": form.items}


async def apply_decision(db, user, device_id, vault_id, ticket, action):
    vault = await db.scalar(select(Vault).where(
        Vault.id == vault_id, Vault.owner_user_id == user.id, Vault.crypto_protocol_version == 1
    ).with_for_update())
    item = await db.get(VaultTrash, vault_id) if vault else None
    if not item or item.ticket != ticket:
        raise HTTPException(404, "vault not found")
    revoked = await db.scalar(select(Device.id).where(
        Device.vault_id == vault_id, Device.device_id == device_id,
        Device.revoked_at.is_not(None)))
    if revoked:
        raise HTTPException(403, "revoked")
    if action == "restore":
        if now_ms() >= item.expires_at:
            raise HTTPException(410, "retention expired")
        await db.delete(item)
        return
    await erase(db, vault_id, item.ticket)


async def sweep(db: AsyncSession) -> int:
    # Select and lock the parent first, like restore. Recheck under lock.
    ids = list(await db.scalars(
        select(Vault.id).join(VaultTrash, VaultTrash.vault_id == Vault.id)
        .where(VaultTrash.expires_at <= now_ms(), Vault.crypto_protocol_version == 1)
        .order_by(Vault.id).limit(32).with_for_update(of=Vault, skip_locked=True)
    ))
    count = 0
    for vault_id in ids:
        item = await db.get(VaultTrash, vault_id, populate_existing=True)
        if item and item.expires_at <= now_ms():
            await erase(db, vault_id, item.ticket)
            count += 1
    await db.flush()
    return count + await expiry.sweep_entries(db, now_ms())


async def cleanup_loop():
    while True:
        try:
            async with get_session_factory().begin() as db:
                count = await sweep(db)
        except Exception:
            logging.getLogger(__name__).error("Vault cleanup incomplete")
            count = 0
        await asyncio.sleep(0 if count >= 32 else 30)


class Arm(Confirmation):
    head: SnapshotCommit


@router.get("/{vault_id}/deadlines")
async def read_deadlines(vault: Annotated[Vault, Depends(get_writable_vault)], db: DB):
    queue = await db.get(ExpiryQueue, vault.id)
    due = await expiry.deadlines(db, vault.id)
    return {"vaultId": str(vault.id), "revision": queue.revision if queue else None,
            "batches": [step["ids"] for step in queue.steps] if queue else [],
            "pending": [{"id": k, "expiresAt": v} for k, v in due.items()]}


@router.post("/{vault_id}/arm", response_model=WireVaultSnapshot)
async def arm(form: Arm, request: Request, user: Owner, db: DB,
              vault: Annotated[Vault, Depends(get_writable_vault)],
              store: Annotated[SessionStore, Depends(get_session_store)]):
    if vault.crypto_protocol_version != 1 or not form.head.expiry_steps or form.head.carry_expiry:
        raise HTTPException(409, "unsupported schedule")
    await confirm(request, user, store, form)
    try:
        stored = await commit_snapshot(db, vault, form.head, authorized=True)
    except RevisionConflict as exc:
        raise HTTPException(409, "vault changed") from exc
    return snapshot_to_wire(vault.id, stored)


class Purge(Confirmation):
    automatic: bool = Field(default=False, strict=True)
    head: SnapshotCommit
    ids: list[str] = Field(min_length=1, max_length=10000)
    replacements: list[ManifestChange] = Field(min_length=1, max_length=10000)


@router.post("/{vault_id}/entries", response_model=WireVaultSnapshot)
async def purge_entries(form: Purge, request: Request, user: Owner, db: DB,
                        vault: Annotated[Vault, Depends(get_writable_vault)],
                        store: Annotated[SessionStore, Depends(get_session_store)]):
    """Client verifies and re-seals each affected historic manifest. Atomically
    compare all originals, remove only named records and publish the next head.
    """
    if vault.crypto_protocol_version != 1:
        raise HTTPException(409, "signed purge not supported")
    await confirm(request, user, store, form)
    ids = set(form.ids)
    if len(ids) != len(form.ids) or any(not value or len(value) > ID_CHARS_MAX for value in ids):
        raise HTTPException(422, "invalid removal set")
    active = await load_active_snapshot(db, vault)
    if not active or active.revision != form.head.expected_revision or active.vault_key_version != form.head.vault_key_version:
        raise HTTPException(409, "vault changed")
    current = {row.entry_id for row in active.entries}
    retained = [row.id for row in form.head.entries]
    if not ids <= current or current - ids != set(retained) or len(set(retained)) != len(retained):
        raise HTTPException(409, "unexpected entry set")
    if form.automatic:
        due = set(await db.scalars(select(PendingEntry.entry_id).where(
            PendingEntry.vault_id == vault.id, PendingEntry.expires_at <= now_ms())))
        if not ids <= due:
            raise HTTPException(409, "deadline not reached")
    if form.head.carry_expiry:
        raise HTTPException(409, "removal needs a fresh plan")
    await expiry.rewrite(db, vault.id, ids, form.replacements)
    try:
        published = await commit_snapshot(db, vault, form.head, purged=ids, authorized=True)
    except RevisionConflict as exc:
        raise HTTPException(409, "vault changed") from exc
    return snapshot_to_wire(vault.id, published)
