"""Offline recovery rehearsal. Only disposable profiles and synthetic records."""

import os
import shutil
import sqlite3
import tempfile
import unittest
from pathlib import Path


class ProfileRecovery(unittest.TestCase):
    def test_closed_copy_including_pending_wal(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            data = root / "live/4AllPass"
            native = root / "live/de.netzwerkpunkt.fourallpass/Native"
            for folder in (data, native):
                folder.mkdir(parents=True, mode=0o700)
            profile = native / "profile.json"
            profile.write_text('{"fixture":"local"}')
            for name in ("session.secret", "broker.token"):
                (data / name).write_bytes(os.urandom(32))
            db = sqlite3.connect(data / "vault.db")
            try:
                db.execute("PRAGMA journal_mode=WAL")
                db.execute("PRAGMA wal_autocheckpoint=0")
                db.execute("CREATE TABLE snapshots(owner INT, vault INT, revision INT)")
                db.executemany(
                    "INSERT INTO snapshots VALUES (?,?,?)", [(1, 10, 5), (2, 20, 7)]
                )
                db.commit()
                self.assertGreater((data / "vault.db-wal").stat().st_size, 0)
                # Online backup consolidates committed WAL frames. No other writers.
                saved = root / "backup"
                shutil.copytree(
                    root / "live", saved, ignore=shutil.ignore_patterns("vault.db*")
                )
                copy = sqlite3.connect(saved / "4AllPass/vault.db")
                try:
                    db.backup(copy)
                finally:
                    copy.close()
                db.execute("UPDATE snapshots SET revision=999 WHERE owner=1")
                db.commit()
                restore = root / "restored"
                shutil.copytree(saved, restore)
                for file in (profile, data / "session.secret", data / "broker.token"):
                    self.assertEqual(
                        (restore / file.relative_to(root / "live")).read_bytes(),
                        file.read_bytes(),
                    )
                restored = sqlite3.connect(restore / "4AllPass/vault.db")
                try:
                    self.assertEqual(
                        restored.execute("PRAGMA integrity_check").fetchone(), ("ok",)
                    )
                    self.assertEqual(
                        restored.execute(
                            "SELECT * FROM snapshots ORDER BY owner"
                        ).fetchall(),
                        [(1, 10, 5), (2, 20, 7)],
                    )
                    self.assertEqual(
                        db.execute(
                            "SELECT revision FROM snapshots WHERE owner=1"
                        ).fetchone(),
                        (999,),
                    )
                finally:
                    restored.close()
            finally:
                db.close()


if __name__ == "__main__":
    unittest.main()
