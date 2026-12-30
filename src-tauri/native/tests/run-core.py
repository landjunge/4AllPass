"""Run only with the packaged sidecar on a free fixture port and a fresh home."""
from pathlib import Path
import json
import os
import signal
import socket
import sqlite3
from contextlib import closing
import subprocess
import sys
import tempfile
import time
import urllib.request

root = Path(__file__).resolve().parents[2]
directory = Path(sys.argv[1]).resolve()
binary = root / "binaries" / ("fourallpass-core-" + os.uname().machine.replace("arm64", "aarch64") + "-apple-darwin")
with tempfile.TemporaryDirectory(prefix="ap4-fixture-") as home:
    with socket.socket() as guard:
        guard.bind(("127.0.0.1", 0))
        port = guard.getsockname()[1]
    env = {"HOME": home, "PATH": "/usr/bin:/bin", "TMPDIR": home,
           "FOURALLPASS_DATA_DIR": home, "FOURALLPASS_SIDECAR": "1"}
    core = subprocess.Popen([binary, "--data-dir", home, "--port", str(port)],
        env=env, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    try:
        core.stdin.write(b"a" * 64)
        core.stdin.close()
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        for _ in range(120):
            if core.poll() is not None:
                raise RuntimeError("test service exited")
            try:
                with opener.open(f"http://127.0.0.1:{port}/api/v1/health",timeout=3) as reply:
                    if json.load(reply)["status"]=="ok":
                        break
            except OSError:
                pass
            time.sleep(1)
        else:
            raise TimeoutError("test service unavailable")
        if not Path(home, "vault.db").is_file():
            raise RuntimeError("isolated database missing")
        owner = subprocess.check_output(["/usr/sbin/lsof","-nP","-t",f"-iTCP:{port}","-sTCP:LISTEN"], text=True).split()
        if len(owner)!=1 or os.getpgid(int(owner[0]))!=core.pid:
            raise RuntimeError("wrong fixture owner")
        # Only the parent owns the fresh test directory. Advance this fixture's
        # two timestamps after its client has locked. No production clock switch.
        marker = Path(home, "locked")
        with subprocess.Popen([directory/"test",directory/"VaultService.js",str(port)],
                              env=dict(env, AP4_TEST_MARKER=str(marker))) as test:
            try:
                # Hosted Apple Silicon can spend a minute per native unlock.
                # This budget ends at the locked marker, before the expiry checks.
                marker_timeout = 2700 if os.uname().machine == "arm64" else 900
                until = time.monotonic() + marker_timeout
                while not marker.exists():
                    if test.poll() is not None or time.monotonic() > until:
                        raise RuntimeError("locked fixture missing")
                    time.sleep(0.25)
                database = Path(home, "vault.db")
                if database.is_symlink() or not database.is_file():
                    raise RuntimeError("invalid test database")
                with closing(sqlite3.connect(database, timeout=10)) as db:
                    with db:
                        db.execute("BEGIN IMMEDIATE")
                        [(vid, entry, deadline)] = db.execute(
                            "SELECT vault_id,entry_id,expires_at FROM pending_entries").fetchall()
                        if abs(deadline - time.time()*1000 - 14*86400000) > 60000:
                            raise RuntimeError("incorrect fixture retention")
                        for statement in (
                            "UPDATE pending_entries SET expires_at=1 WHERE vault_id=? AND expires_at=?",
                            "UPDATE expiry_queues SET due=1 WHERE vault_id=? AND due=?",
                        ):
                            if db.execute(statement, (vid,deadline)).rowcount != 1:
                                raise RuntimeError("unexpected test schedule")
                    for _ in range(90):
                        if not db.execute("SELECT 1 FROM expiry_queues WHERE vault_id=?", (vid,)).fetchone():
                            break
                        time.sleep(0.5)
                    else:
                        raise RuntimeError("locked cleanup timed out")
                    if db.execute("SELECT 1 FROM encrypted_entries e JOIN vault_snapshots s "
                                  "ON e.snapshot_id=s.id WHERE s.vault_id=? AND e.entry_id=?", (vid,entry)).fetchone():
                        raise RuntimeError("historic fixture row still present")
                marker.with_suffix(".done").touch(exist_ok=False)
                if test.wait(timeout=300):
                    raise RuntimeError("native roundtrip failed")
            finally:
                if test.poll() is None:
                    test.terminate()
    finally:
        if core.poll() is None:
            os.killpg(core.pid, signal.SIGTERM)
        core.wait(timeout=45)
