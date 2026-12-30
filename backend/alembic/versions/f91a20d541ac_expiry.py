"""Add the authenticated expiry queue. Never back-date existing trash."""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "f91a20d541ac"
down_revision = "f812082d91cd"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "expiry_queues",
        sa.Column("vault_id", sa.Uuid(), sa.ForeignKey("vaults.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("due", sa.BigInteger(), nullable=False),
        sa.Column("retry_after", sa.BigInteger(), nullable=False),
        sa.Column("steps", sa.JSON().with_variant(JSONB(), "postgresql"), nullable=False),
    )
    op.create_index("ix_expiry_queues_due", "expiry_queues", ["due"])


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT count(*) FROM expiry_queues")):
        raise RuntimeError("Cannot discard pending erasures")
    op.drop_table("expiry_queues")
