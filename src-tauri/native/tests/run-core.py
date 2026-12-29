"""Run only with the packaged sidecar on a free fixture port and a fresh home."""
from pathlib import Path
import json
import os
import signal
import socket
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
        subprocess.run([directory/"test",directory/"VaultService.js",str(port)],env=env,check=True)
    finally:
        if core.poll() is None:
            os.killpg(core.pid, signal.SIGTERM)
        core.wait(timeout=45)
