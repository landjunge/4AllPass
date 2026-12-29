"""Add the vault trash ledger without modifying existing vaults."""

import sqlalchemy as sa
from alembic import op

revision = "f812082d91cd"
down_revision = "e8c271ac0421"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "vault_trash",
        sa.Column("vault_id", sa.Uuid(), sa.ForeignKey("vaults.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("ticket", sa.Uuid(), nullable=False),
        sa.Column("expires_at", sa.BigInteger(), nullable=False),
    )
    op.create_table(
        "removed_entries",
        sa.Column("vault_id", sa.Uuid(), sa.ForeignKey("vaults.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("entry_id", sa.String(256), primary_key=True),
    )
    op.create_table(
        "removed_vaults",
        sa.Column("vault_id", sa.Uuid(), primary_key=True),
        sa.Column("ticket", sa.Uuid(), nullable=False),
        sa.Column("owner_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
    )
    op.create_table(
        "pending_entries",
        sa.Column("vault_id", sa.Uuid(), sa.ForeignKey("vaults.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("entry_id", sa.String(256), primary_key=True),
        sa.Column("expires_at", sa.BigInteger(), nullable=False),
    )
    op.create_index("ix_vault_trash_expires_at", "vault_trash", ["expires_at"])


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT count(*) FROM vault_trash")):
        raise RuntimeError("Cannot downgrade with pending vault trash")
    if op.get_bind().scalar(sa.text("SELECT count(*) FROM removed_entries")):
        raise RuntimeError("Cannot drop deletion ledger")
    if op.get_bind().scalar(sa.text("SELECT count(*) FROM removed_vaults")):
        raise RuntimeError("Cannot drop vault deletion ledger")
    if op.get_bind().scalar(sa.text("SELECT count(*) FROM pending_entries")):
        raise RuntimeError("Cannot drop pending deadlines")
    op.drop_table("pending_entries")
    op.drop_table("removed_vaults")
    op.drop_table("removed_entries")
    op.drop_table("vault_trash")
