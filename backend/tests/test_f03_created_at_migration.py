"""Synthetic PostgreSQL catalog and real Alembic DDL compilation for F03."""

import importlib.util
import io
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy.dialects import postgresql

MIGRATION = (
    Path(__file__).resolve().parents[1]
    / "alembic/versions/e8c271ac0421_signed_write_created_at.py"
)
spec = importlib.util.spec_from_file_location("f03_migration", MIGRATION)
f03 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(f03)

TABLES = ("vault_write_keys", "write_receipts", "write_nonces", "write_grants")


class SyntheticCatalog:
    def __init__(self, *, heads=("d4b7e1c93a21",), default=None):
        self.dialect = postgresql.dialect()
        self.heads = heads
        self.columns = {
            table: {
                "name": "created_at",
                "type": postgresql.TIMESTAMP(timezone=True),
                "nullable": False,
                "default": default,
            }
            for table in TABLES
        }
        self.events = []
        self.isolation = "READ COMMITTED"
        self.transaction = True
        self.lock_busy = False

    def in_transaction(self):
        return self.transaction

    def get_isolation_level(self):
        return self.isolation

    def exec_driver_sql(self, sql):
        if sql == "SELECT current_schema()":
            return SimpleNamespace(scalar_one=lambda: "f03_probe")
        self.events.append(("lock", sql))
        if self.lock_busy:
            raise RuntimeError("synthetic busy table")

    def get_columns(self, table, *, schema):
        assert schema == "f03_probe"
        self.events.append(("column", table))
        return [self.columns[table]] if table in self.columns else []

    def execute(self, statement, params=None):
        sql = str(statement.compile(dialect=self.dialect))
        if sql.startswith("SELECT "):
            assert "f03_meta.alembic_version.version_num" in sql
            self.events.append(("heads", self.heads))
            return [(head,) for head in self.heads]
        assert sql.startswith("ALTER TABLE ")
        self.events.append(("ddl", sql))

    def migrate(self, direction="upgrade"):
        context = MigrationContext.configure(
            connection=self, opts={"version_table_schema": "f03_meta"}
        )
        with (
            patch.object(context, "_has_version_table", return_value=True),
            patch.object(f03.sa, "inspect", return_value=self),
            Operations.context(context),
        ):
            getattr(f03, direction)()

    def ddl(self):
        return [sql for event, sql in self.events if event == "ddl"]


class CreatedAtMigrationTests(unittest.TestCase):
    def test_only_the_four_defaults_are_set_after_all_checks(self):
        self.assertEqual((f03.revision, f03.down_revision), ("e8c271ac0421", "d4b7e1c93a21"))
        schema = SyntheticCatalog()
        schema.migrate()
        lock, heads, *checks = schema.events
        self.assertEqual(lock[0], "lock")
        self.assertIn('"f03_meta"."alembic_version"', lock[1])
        for table in TABLES:
            self.assertIn(f'"f03_probe"."{table}"', lock[1])
        self.assertTrue(lock[1].endswith("IN ACCESS EXCLUSIVE MODE NOWAIT"))
        self.assertEqual(heads, ("heads", ("d4b7e1c93a21",)))
        self.assertEqual(checks[:4], [("column", table) for table in TABLES])
        self.assertEqual(schema.ddl(), [
            f"ALTER TABLE f03_probe.{table} ALTER COLUMN created_at SET DEFAULT now()"
            for table in TABLES
        ])

    def test_wrong_empty_or_branched_history_stops_before_alter(self):
        for heads in ((), ("c3f8d10a62b4",), ("d4b7e1c93a21", "another_head")):
            with self.subTest(heads=heads):
                schema = SyntheticCatalog(heads=heads)
                with self.assertRaisesRegex(RuntimeError, "exactly one database revision"):
                    schema.migrate()
                self.assertEqual([event for event, _ in schema.events], ["lock", "heads"])

    def test_last_column_with_existing_default_stops_before_any_alter(self):
        for default in ("now()", "clock_timestamp()"):
            with self.subTest(default=default):
                schema = SyntheticCatalog()
                schema.columns["write_grants"]["default"] = default
                with self.assertRaisesRegex(RuntimeError, "write_grants.created_at"):
                    schema.migrate()
                self.assertEqual(schema.ddl(), [])

    def test_wrong_last_column_stops_before_any_alter(self):
        for change in (None, {"nullable": True}, {"type": postgresql.TIMESTAMP()}):
            with self.subTest(change=change):
                schema = SyntheticCatalog()
                if change is None:
                    del schema.columns["write_grants"]
                else:
                    schema.columns["write_grants"].update(change)
                with self.assertRaisesRegex(RuntimeError, "write_grants.created_at"):
                    schema.migrate()
                self.assertEqual(schema.ddl(), [])

    def test_lock_or_transaction_failure_stops_before_any_alter(self):
        for change, message in (
            ({"lock_busy": True}, "synthetic busy table"),
            ({"transaction": False}, "READ COMMITTED transaction"),
            ({"isolation": "REPEATABLE READ"}, "READ COMMITTED transaction"),
        ):
            with self.subTest(change=change):
                schema = SyntheticCatalog()
                for name, value in change.items():
                    setattr(schema, name, value)
                with self.assertRaisesRegex(RuntimeError, message):
                    schema.migrate()
                self.assertEqual(schema.ddl(), [])

    def test_offline_sql_does_not_skip_preflight(self):
        output = io.StringIO()
        context = MigrationContext.configure(
            dialect_name="postgresql", opts={"as_sql": True, "output_buffer": output}
        )
        with Operations.context(context), self.assertRaisesRegex(RuntimeError, "online PostgreSQL"):
            f03.upgrade()
        self.assertEqual(output.getvalue(), "")

    def test_downgrade_removes_only_the_expected_defaults(self):
        schema = SyntheticCatalog(heads=("e8c271ac0421",), default="now()")
        schema.migrate("downgrade")
        self.assertEqual(schema.ddl(), [
            f"ALTER TABLE f03_probe.{table} ALTER COLUMN created_at DROP DEFAULT"
            for table in reversed(TABLES)
        ])
        schema = SyntheticCatalog(heads=("e8c271ac0421",), default="now()")
        schema.columns["write_grants"]["default"] = "clock_timestamp()"
        with self.assertRaisesRegex(RuntimeError, "write_grants.created_at"):
            schema.migrate("downgrade")
        self.assertEqual(schema.ddl(), [])


if __name__ == "__main__":
    unittest.main()
