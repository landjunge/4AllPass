"""One native 4AllPass installer. No installation, migration or profile access."""

import hashlib
import json
import os
from pathlib import Path
import platform
import plistlib
import re
import subprocess
import tempfile
import sys

import mac_pkg
from mac_pkg import require, run
from macos_runtime_policy import inspect_bundle_runtime

ROOT = Path.cwd().resolve()
IDENTIFIER = "de.netzwerkpunkt.fourallpass"
RC4 = "bf7e63e38ae1d8ac3a4a4fb2b49efcdb5a359a03"


def check_host(arch, actions, ref, event):
    require((arch == "arm64" and actions and ref == "refs/heads/main" and event == "workflow_dispatch")
            or (arch == "x86_64" and not actions), "Use local Intel or GitHub Apple Silicon")


def host():
    arch = platform.machine()
    require(platform.system() == "Darwin" and os.geteuid() != 0, "Use a native non-root Mac")
    check_host(arch, os.getenv("GITHUB_ACTIONS") == "true", os.getenv("GITHUB_REF"),
               os.getenv("GITHUB_EVENT_NAME"))
    if arch == "x86_64":
        require(run("/usr/sbin/sysctl", "-n", "machdep.cpu.vendor").strip() == "GenuineIntel",
                "Intel hardware required")
    return arch


def locations(root, version, arch):
    target = Path(os.environ.get("CARGO_TARGET_DIR", root / "src-tauri/target")).resolve()
    bundle = target / "release/bundle"
    slug = {"x86_64": "x64", "arm64": "aarch64"}[arch]
    require(re.fullmatch(r"[0-9]+(?:[.][0-9]+){2}(?:-[a-z]+[.][0-9]+)?", version),
            "Unexpected version")
    return bundle / "macos/4AllPass.app", bundle / "pkg" / f"4AllPass_{version}_{slug}.pkg"


def check_app(app, root, version, arch):
    info = plistlib.loads((app / "Contents/Info.plist").read_bytes())
    require(info["CFBundleIdentifier"] == IDENTIFIER and info["CFBundleShortVersionString"] == version
            and info["CFBundleExecutable"] == "fourallpass", "Wrong bundle/version")
    license_bytes = (root / "LICENSE").read_bytes()
    require(any(p.read_bytes() == license_bytes for p in (app / "Contents/Resources").rglob("LICENSE")),
            "Missing root LICENSE")
    binary = (app / "Contents/MacOS/fourallpass").read_bytes()
    for marker in (b"fourallpass-native-desk", b"fourallpass-showbox-left", b"fourallpass-showbox-right"):
        require(marker in binary, "Expected native SwiftUI desktop")
    policy = inspect_bundle_runtime(app)
    require(all(p["architecture"] == arch for p in policy.values()), "Wrong architecture")
    return policy


def signing_policy(mode, version, commit, identity, team):
    if mode == "preview-rc4":
        require(commit == RC4 and version == "0.1.2-rc.4" and not identity, "RC4 preview only")
        return None
    require(mode == "signed" and re.fullmatch(r"[A-Z0-9]{10}", team)
            and identity.startswith("Developer ID Installer: ") and identity.endswith(f"({team})"),
            "Developer ID Installer identity required")
    return identity


def verify_signed(pkg, app, team):
    signature = run("/usr/sbin/pkgutil", "--check-signature", pkg)
    require(re.search(r"^\s*1\. Developer ID Installer: [^\n]+ \(" + re.escape(team) + r"\)\s*$",
                      signature, re.MULTILINE), "Unexpected installer identity")
    run("xcrun", "stapler", "validate", pkg)
    run("/usr/sbin/spctl", "--assess", "--type", "install", pkg)
    run("/usr/sbin/spctl", "--assess", "--type", "execute", app)


def main():
    arch = host()
    version = json.loads((ROOT / "src-tauri/tauri.conf.json").read_bytes())["version"]
    commit = run("git", "rev-parse", "HEAD").strip()
    require(not run("git", "status", "--porcelain", "--untracked-files=no"), "Dirty product checkout")
    app, pkg = locations(ROOT, version, arch)
    mode = os.getenv("MAC_PKG_POLICY", "signed")
    team = os.getenv("APPLE_TEAM_ID", "")
    identity = signing_policy(mode, version, commit, os.getenv("APPLE_INSTALLER_IDENTITY", ""), team)
    check_app(app, ROOT, version, arch)
    signature = subprocess.run(["codesign", "-dvv", app], check=True, capture_output=True, text=True).stderr
    if identity:
        require("Authority=Developer ID Application: " in signature
                and f"TeamIdentifier={team}" in signature.splitlines(), "Wrong application identity")
    else:
        require("Signature=adhoc" in signature.splitlines(), "Expected an ad hoc RC4 application")
    pkg.parent.mkdir(parents=True, exist_ok=True)
    require(not list(pkg.parent.iterdir()), "Expected empty PKG directory")
    with tempfile.TemporaryDirectory(dir=pkg.parent) as tmp:
        candidate = Path(tmp) / pkg.name
        mac_pkg.build(app, candidate, IDENTIFIER, version, identity)
        if identity:
            # Do not let CalledProcessError print credentials on a rejected submission.
            reply = subprocess.run(["xcrun", "notarytool", "submit", candidate,
                                    "--apple-id", os.environ["APPLE_ID"], "--password", os.environ["APPLE_PASSWORD"],
                                    "--team-id", team, "--wait", "--output-format", "json"],
                                   capture_output=True, check=False)
            require(reply.returncode == 0 and json.loads(reply.stdout).get("status") == "Accepted",
                    "Notarization was not accepted")
            run("xcrun", "stapler", "staple", candidate)
            verify_signed(candidate, app, team)
        restored = mac_pkg.verify(candidate, Path(tmp) / "expanded", app, IDENTIFIER,
                                  version, IDENTIFIER, arch)
        check_app(restored, ROOT, version, arch)
        os.link(candidate, pkg)
    digest = hashlib.sha256(pkg.read_bytes()).hexdigest()
    pkg.with_suffix(".pkg.sha256").write_text(f"{digest}  {pkg.name}\n")
    print(pkg.name, digest)


if __name__ == "__main__":
    if sys.argv[1:] == ["--check-host"]:
        host()
    elif sys.argv[1:]:
        raise SystemExit("Unexpected arguments")
    else:
        main()
