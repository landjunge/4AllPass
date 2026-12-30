from __future__ import annotations

import uuid
from typing import TYPE_CHECKING

from sqlalchemy import BigInteger, ForeignKey, Integer, String, select
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.db.types import GUID, OpaqueJSON
from app.models.mixins import CreatedUpdatedAtMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.device import Device
    from app.models.snapshot import VaultSnapshot
    from app.models.user import User


class Vault(UUIDPrimaryKeyMixin, CreatedUpdatedAtMixin, Base):
    """Vault metadata (crypto-protocol.md §11: what the server may store).

    The vault itself only ever stores metadata and immutable snapshots.
    ``active_snapshot_id`` is the CAS pointer described in
    docs/vault-revision.md §2 ("active_revision"): clients only ever fetch
    the snapshot it points to, never an assembled mix of revisions.

    The FK to ``vault_snapshots`` is declared with ``use_alter=True``
    because snapshots themselves reference their owning vault — see
    docs/vault-revision.md §4 (commit protocol) for why the pointer flips
    only after the new snapshot is fully durable.
    """

    __tablename__ = "vaults"

    owner_user_id: Mapped[uuid.UUID] = mapped_column(
        GUID, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )

    crypto_protocol_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)

    active_snapshot_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID,
        ForeignKey(
            "vault_snapshots.id",
            use_alter=True,
            name="fk_vaults_active_snapshot_id",
            deferrable=True,
            initially="DEFERRED",
        ),
        nullable=True,
    )

    owner: Mapped["User"] = relationship(back_populates="vaults")
    snapshots: Mapped[list["VaultSnapshot"]] = relationship(
        back_populates="vault",
        cascade="all, delete-orphan",
        foreign_keys="VaultSnapshot.vault_id",
    )
    active_snapshot: Mapped["VaultSnapshot | None"] = relationship(
        foreign_keys=[active_snapshot_id],
        post_update=True,
    )
    devices: Mapped[list["Device"]] = relationship(back_populates="vault", cascade="all, delete-orphan")


class VaultTrash(Base):
    """Separate table so existing local SQLite vaults need no table rewrite."""
    __tablename__ = "vault_trash"

    vault_id: Mapped[uuid.UUID] = mapped_column(GUID, ForeignKey("vaults.id", ondelete="CASCADE"), primary_key=True)
    ticket: Mapped[uuid.UUID] = mapped_column(GUID, nullable=False, default=uuid.uuid4)
    expires_at: Mapped[int] = mapped_column(BigInteger, nullable=False, index=True)


def active_vault():
    return ~select(VaultTrash.vault_id).where(VaultTrash.vault_id == Vault.id).exists()


class RemovedEntry(Base):
    """Minimal tombstone preventing old same-vault snapshots from restoring a purged ID."""
    __tablename__ = "removed_entries"

    vault_id: Mapped[uuid.UUID] = mapped_column(GUID, ForeignKey("vaults.id", ondelete="CASCADE"), primary_key=True)
    entry_id: Mapped[str] = mapped_column(String(256), primary_key=True)


class RemovedVault(Base):
    """Owner-only suppression record, no title, keys, or payloads."""
    __tablename__ = "removed_vaults"

    vault_id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True)
    ticket: Mapped[uuid.UUID] = mapped_column(GUID, nullable=False)
    owner_user_id: Mapped[uuid.UUID] = mapped_column(GUID, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)


class PendingEntry(Base):
    """Independent server deadline for v1. A recovery commit cannot drop it."""
    __tablename__ = "pending_entries"

    vault_id: Mapped[uuid.UUID] = mapped_column(GUID, ForeignKey("vaults.id", ondelete="CASCADE"), primary_key=True)
    entry_id: Mapped[str] = mapped_column(String(256), primary_key=True)
    expires_at: Mapped[int] = mapped_column(BigInteger, nullable=False)


class ExpiryQueue(Base):
    """Client-sealed transitions only. No account proofs, key material or entry bodies."""
    __tablename__ = "expiry_queues"

    vault_id: Mapped[uuid.UUID] = mapped_column(GUID, ForeignKey("vaults.id", ondelete="CASCADE"), primary_key=True)
    revision: Mapped[int] = mapped_column(Integer, nullable=False)
    due: Mapped[int] = mapped_column(BigInteger, nullable=False, index=True)
    retry_after: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    steps: Mapped[list[dict]] = mapped_column(OpaqueJSON, nullable=False)
