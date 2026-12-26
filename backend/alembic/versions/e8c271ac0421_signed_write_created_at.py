"""Add the four missing database defaults for signed-write timestamps."""

import sqlalchemy as sa
from alembic import op

revision = "e8c271ac0421"
down_revision = "d4b7e1c93a21"
branch_labels = None
depends_on = None

TABLES = ("vault_write_keys", "write_receipts", "write_nonces", "write_grants")


def _checked_schema(expected_head: str, expected_default: str | None) -> str:
    context = op.get_context()
    if context.as_sql or context.dialect.name != "postgresql":
        raise RuntimeError("F03 requires an online PostgreSQL migration")

    bind = op.get_bind()
    if (
        not context.impl.transactional_ddl
        or not bind.in_transaction()
        or bind.get_isolation_level() != "READ COMMITTED"
    ):
        raise RuntimeError("F03 requires a READ COMMITTED transaction with transactional DDL")

    schema = bind.exec_driver_sql("SELECT current_schema()").scalar_one()
    if schema is None:
        raise RuntimeError("F03 requires a current PostgreSQL schema")

    quote = bind.dialect.identifier_preparer.quote_identifier
    version_table = quote(context.version_table)
    if context.version_table_schema:
        version_table = f"{quote(context.version_table_schema)}.{version_table}"
    tables = [f"{quote(schema)}.{quote(table)}" for table in sorted(TABLES)]
    # Keep the revision and the schema stable between preflight and ALTER.
    locked = ", ".join([version_table, *tables])
    bind.exec_driver_sql(f"LOCK TABLE {locked} IN ACCESS EXCLUSIVE MODE NOWAIT")
    if context.get_current_heads() != (expected_head,):
        raise RuntimeError(f"F03 expected exactly one database revision: {expected_head}")

    inspector = sa.inspect(bind)
    for table in TABLES:
        column = next(
            (c for c in inspector.get_columns(table, schema=schema) if c["name"] == "created_at"),
            None,
        )
        if (
            column is None
            or not isinstance(column["type"], sa.DateTime)
            or column["type"].timezone is not True
            or column["nullable"] is not False
            or column.get("computed") is not None
            or column.get("identity") is not None
            or column["default"] != expected_default
        ):
            raise RuntimeError(f"F03 unexpected definition or default for {table}.created_at")
    return schema


def upgrade():
    schema = _checked_schema(down_revision, expected_default=None)
    for table in TABLES:
        op.alter_column(table, "created_at", schema=schema, server_default=sa.func.now())


def downgrade():
    schema = _checked_schema(revision, expected_default="now()")
    for table in reversed(TABLES):
        op.alter_column(table, "created_at", schema=schema, server_default=None)
