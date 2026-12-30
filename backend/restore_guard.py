"""Read-only comparison of quiescent, isolated database copies.

Keep the reference checksum in a separately protected inventory outside the
backup. Equality attests only to the same logical rows in the same schema.
It cannot attest to freshness of that inventory, media erasure or readability.
"""
from collections.abc import Callable
import argparse
import asyncio
from datetime import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import time
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncConnection, create_async_engine

from app.db.base import Base
from app.models.vault import ExpiryQueue, PendingEntry, VaultTrash


def encode_value(value):
    if isinstance(value, bytes):
        return value.hex()
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, datetime):
        return value.isoformat()
    raise TypeError("unknown database type")


async def fingerprint(conn: AsyncConnection) -> str:
    """Scan all application tables in a single consistent read transaction."""
    digest = hashlib.sha256()
    for name, table in sorted(Base.metadata.tables.items()):
        keys = list(table.primary_key.columns)
        if not keys:
            raise ValueError("unidentifiable table")
        digest.update(json.dumps([name, list(table.columns.keys())]).encode() + b"\n")
        async with conn.stream(select(table).order_by(*keys)) as rows:
            async for row in rows:
                payload = json.dumps(list(row), sort_keys=True, default=encode_value,
                                     separators=(",", ":"), allow_nan=False).encode()
                digest.update(payload + b"\n")
    return digest.hexdigest()


async def verify(conn: AsyncConnection, reference: str, clock: Callable[[], int]) -> None:
    if not re.fullmatch("[0-9a-f]{64}", reference) or await fingerprint(conn) != reference:
        raise ValueError("different restore state")
    deadlines = []
    for field in (VaultTrash.expires_at, PendingEntry.expires_at, ExpiryQueue.due):
        first = await conn.scalar(select(field).order_by(field).limit(1))
        if first is not None:
            deadlines.append(first)
    missing = select(PendingEntry.vault_id).outerjoin(
        ExpiryQueue, PendingEntry.vault_id == ExpiryQueue.vault_id
    ).where(ExpiryQueue.vault_id.is_(None)).limit(1)
    if await conn.scalar(missing) is not None:
        raise ValueError("unarmed legacy order")
    if deadlines and min(deadlines) <= clock():
        raise ValueError("expired data in copy")


async def run(args) -> None:
    if args.sqlite:
        source = args.sqlite.resolve(strict=True)
        if not source.is_file():
            raise ValueError("missing copy")
        url = "sqlite+aiosqlite:///" + source.as_uri() + "?mode=ro&uri=true"
    else:
        url = make_url(os.environ["FOURALLPASS_RESTORE_TEST_URL"])
        if url.drivername != "postgresql+asyncpg":
            raise ValueError("unexpected driver")
    engine = create_async_engine(url, hide_parameters=True)
    try:
        async with engine.connect() as conn:
            if args.sqlite:
                await conn.exec_driver_sql("PRAGMA query_only=ON")
                await conn.exec_driver_sql("BEGIN")
            else:
                await conn.exec_driver_sql("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
            if args.reference:
                print(await fingerprint(conn))
            else:
                await verify(conn, args.check, lambda: time.time_ns() // 1_000_000)
                print("Logical copy matches the supplied reference. External erasure unverified.")
    finally:
        await engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--sqlite", type=Path)
    source.add_argument("--postgres", action="store_true", help="use FOURALLPASS_RESTORE_TEST_URL")
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--reference", action="store_true")
    action.add_argument("--check", metavar="TRUSTED_SHA256")
    try:
        asyncio.run(run(parser.parse_args()))
    except Exception:
        sys.exit("Restore check failed. Keep the copy isolated.")
