"""Exact mounted package smoke with one synthetic fresh private profile."""

import hashlib
import http.client
import json
import shutil
import socket
import sqlite3
import subprocess as sp
import sys
import time
from pathlib import Path

SOURCE = "1928dd577e8cfbbab5e982e5a5672eba6a520a31"
DMG = "1c19eed11b7d5e1a099e893758a204e2de9b7ba2d0dd660b58a4b76bd6383a16"
APP = "d09d887e3b2dc1847cae8a54e806dd87290146e409e82395cb8bf0179481a970"
CORE = "3fb3147d704d274716f8ef3a1319d02655afbf40a8550df179d35b7208db3c43"
PORT = 8788


def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def command(*args, check=True, timeout=30):
    return sp.run(args, check=check, timeout=timeout, capture_output=True, text=True)


def listeners():
    r = command(
        "/usr/sbin/lsof", "-nP", "-t", f"-iTCP:{PORT}", "-sTCP:LISTEN", check=False
    )
    assert r.returncode in (0, 1)
    return {int(pid) for pid in r.stdout.split()}


def wait_for(read, seconds=45):
    until = time.monotonic() + seconds
    while time.monotonic() < until:
        result = read()
        if result:
            return result
        time.sleep(0.25)
    raise RuntimeError("wait_for_evidence_timeout")


def loopback(path):
    c = http.client.HTTPConnection("127.0.0.1", PORT, timeout=4)
    try:
        c.request("GET", path)
        r = c.getresponse()
        return r.status, r.read(65536)
    finally:
        c.close()


def main():
    scratch = Path(sys.argv[1]).resolve()
    proof = {
        "phase": "identity",
        "passed": False,
        "artifact": 15453224459,
        "source": SOURCE,
    }
    mount = scratch / "mount"
    app = mount / "4AllPass.app"
    observer = scratch / "observe"
    data = scratch / "profile"
    app_pid = None
    launched = False
    mounted = False

    def observe():
        return json.loads(command(observer, "observe", app).stdout)

    try:
        payload = scratch / "payload"
        (image,) = payload.rglob("4AllPass_0.1.2-rc.3_x64.dmg")
        (manifest,) = payload.rglob("source-macOS-Intel.json")
        identity = json.loads(manifest.read_text())
        assert (
            identity["source_commit"] == SOURCE
            and identity["platform"] == "macOS-Intel"
        )
        assert (
            sha(image) == DMG
            and {"name": image.name, "sha256": DMG} in identity["artifacts"]
        )
        proof["dmg_sha256"] = DMG
        mount.mkdir()
        command(
            "/usr/bin/hdiutil",
            "attach",
            "-readonly",
            "-nobrowse",
            "-mountpoint",
            mount,
            image,
        )
        mounted = True
        app_exec = app / "Contents" / "MacOS" / "fourallpass"
        core = app_exec.with_name("fourallpass-core")
        assert sha(app_exec) == APP and sha(core) == CORE
        command("/usr/bin/codesign", "--verify", "--deep", "--strict", app)
        proof["bundle_hashes_verified"] = True

        proof["phase"] = "interactive_desktop_guard"
        command(observer, "session")
        assert observe()["total"] == 0
        default_profile = Path.home() / "Library/Application Support/4AllPass"
        assert not default_profile.exists()
        assert not listeners()
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", PORT))
        data.mkdir(mode=0o700)

        proof["phase"] = "normal_launch"
        # Standard LaunchServices path. No quarantine removal, accessibility prompt or input.
        launched = True
        command(
            "/usr/bin/open", "-n", "-a", app, "--env", f"FOURALLPASS_DATA_DIR={data}"
        )

        def visible():
            r = observe()
            if r["total"] > 1:
                raise RuntimeError("competing_app_generation")
            return r if r["pid"] and r["visible"] else None

        app_pid = wait_for(visible)["pid"]
        proof["owned_onscreen_window"] = True

        def owned_listener():
            pids = listeners()
            if not pids:
                return None
            if len(pids) != 1:
                raise RuntimeError("listener_not_unique")
            (pid,) = pids
            current = pid
            for _ in range(8):
                parent = command(
                    "/bin/ps", "-p", str(current), "-o", "ppid="
                ).stdout.strip()
                if not parent.isnumeric():
                    return None
                if int(parent) == app_pid:
                    break
                current = int(parent)
                if current <= 1:
                    raise RuntimeError("listener_not_owned")
            else:
                raise RuntimeError("listener_ancestry_unknown")
            # Packaged PyInstaller may have a parent and a listening child.
            for member in {pid, current}:
                path = command(
                    "/bin/ps", "-p", str(member), "-o", "comm="
                ).stdout.strip()
                assert Path(path).resolve() == core.resolve()
            return pid

        pid = wait_for(owned_listener)
        proof["exact_bundled_child_loopback"] = True
        db = data / "vault.db"
        assert db.is_file() and not db.is_symlink() and not default_profile.exists()
        assert data.stat().st_mode & 0o777 == 0o700
        with sqlite3.connect(db.as_uri() + "?mode=ro", uri=True) as conn:
            assert conn.execute("PRAGMA quick_check").fetchone() == ("ok",)
            assert conn.execute("SELECT COUNT(*) FROM vaults").fetchone() == (0,)
        proof["isolated_empty_profile"] = True
        assert owned_listener() == pid and observe()["pid"] == app_pid
        health_status, health = loopback("/api/v1/health")
        assert health_status == 200 and json.loads(health)["profile"] == "local"
        status, content = loopback("/")
        assert status == 200 and b"4AllPass" in content
        proof["packaged_loopback_http"] = True
        proof["phase"] = "complete"
    except Exception as exc:
        proof["error_class"] = type(exc).__name__
        raise
    finally:
        try:
            if launched:
                if app_pid is None:
                    app_pid = observe()["pid"]
                if app_pid:
                    command(observer, "terminate", app, str(app_pid))
                wait_for(lambda: not observe()["total"] and not listeners(), seconds=20)
                shutil.rmtree(data)
                proof["owned_cleanup"] = True
        finally:
            try:
                if mounted:
                    command("/usr/bin/hdiutil", "detach", mount)
                    proof["disk_image_detached"] = True
                proof["passed"] = proof["phase"] == "complete" and proof.get(
                    "owned_cleanup", False
                )
            finally:
                (scratch / "receipt.json").write_text(
                    json.dumps(proof, indent=2) + "\n"
                )


if __name__ == "__main__":
    main()
