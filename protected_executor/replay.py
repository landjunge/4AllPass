"""Persistent consumption callback for LocalCapabilityVerifier; stores no grant material."""

import sqlite3
from contextlib import closing


class ConsumedNonces:
    """Replay ledger in a host-owned private directory. Retain digests across restarts."""

    def __init__(self, path):
        self.path = path
        with closing(sqlite3.connect(path)) as db, db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS consumed (digest TEXT PRIMARY KEY, expiry INTEGER)"
            )

    def consume(self, digest, expiry):
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("PRAGMA synchronous=FULL")
            result = db.execute(
                "INSERT INTO consumed VALUES (?, ?) ON CONFLICT(digest) DO NOTHING",
                (digest, expiry),
            )
            return result.rowcount == 1
