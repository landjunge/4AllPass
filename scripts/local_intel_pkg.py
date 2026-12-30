"""Package an approved, already built Intel app without another compilation."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import runpy
import mac_pkg
import subprocess
import sys
import tempfile

import make_pkg
from mac_pkg import require, run
from verify_release import check_preview_package

TOOLS = Path(__file__).resolve().parent
ROOT = Path.cwd().resolve()


def archived_rc4(metadata, app, pkg, runtime):
    """Reuse only the exact Intel preflight. Re-run startup on the extracted core."""
    pins = {
        "sidecar-preflight": "5268cd8ad8709813dd66d9976c54167ca34b2d108f432bc40e77d40dc5e7213b",
        "package-check": "6d11210af1e69ba81184dba365c6ec54ecf856a49bf7cb0f50ca9c78eb6afa1f",
    }
    out = ROOT / "dist/release-checks"
    out.mkdir(parents=True, exist_ok=True)
    for prefix, digest in pins.items():
        name = f"{prefix}-x86_64-apple-darwin.json"
        raw = (metadata / name).read_bytes()
        require(hashlib.sha256(raw).hexdigest() == digest, "Unverified previous evidence")
        require(not os.path.lexists(out / name), "Use fresh evidence paths")
        if prefix == "sidecar-preflight":
            (out / name).write_bytes(raw)
        else:
            report = json.loads(raw)
    require(report["macos_runtime_policy"] == runtime, "Wrong application or core")
    report.pop("dmg_root_license")
    checks = runpy.run_path(str(TOOLS / "check-release-license.py"))
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        ident = make_pkg.IDENTIFIER
        restored = mac_pkg.verify(pkg, folder / "expanded", app, ident, report["version"], ident, "x86_64")
        resources = restored / "Contents/Resources"
        checks["package_icon_checks"](resources, report)
        require(make_pkg.check_app(restored, ROOT, report["version"], "x86_64") == runtime,
                "Runtime changed after packaging")
        core = restored / "Contents/MacOS/fourallpass-core"
        startup = {"source_commit": report["source_commit"]}
        checks["startup_check"](core, folder, startup)
        report.update(startup, pkg_core_sha256=runtime["bundled_core"]["sha256"],
                      pkg_sha256=hashlib.sha256(pkg.read_bytes()).hexdigest(),
                      pkg_install_location="/Applications", pkg_bom_verified=True,
                      pkg_license=True, pkg_nonroot_uid=os.geteuid(), pkg_signed_notarized=False,
                      pkg_core_startup=True, archived_preflight_sha256=pins["sidecar-preflight"])
    (out / "package-check-x86_64-apple-darwin.json").write_text(json.dumps(report, indent=2) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True)
    parser.add_argument("--tooling", required=True)
    parser.add_argument("--parent-sha256", required=True)
    parser.add_argument("--core-sha256", required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--archived-rc4-metadata", type=Path)
    args = parser.parse_args()
    require(make_pkg.host() == "x86_64", "Local Intel only")
    for tree, pin in ((ROOT, args.source), (TOOLS.parent, args.tooling)):
        require(run("git", "-C", tree, "rev-parse", "HEAD").strip() == pin
                and not run("git", "-C", tree, "status", "--porcelain"), "Dirty or unapproved tree")
    config = json.loads((ROOT / "src-tauri/tauri.conf.json").read_bytes())
    version = config["version"]
    app, pkg = make_pkg.locations(ROOT, version, "x86_64")
    require(not args.out.exists() and not args.out.is_symlink() and not args.out.resolve().is_relative_to(ROOT),
            "Use a fresh output directory outside the product checkout")
    require(not app.resolve().is_relative_to(Path("/Applications")), "No installed applications")
    runtime = make_pkg.check_app(app, ROOT, version, "x86_64")
    require(runtime["parent"]["sha256"] == args.parent_sha256
            and runtime["bundled_core"]["sha256"] == args.core_sha256, "Unapproved executables")
    preview = os.getenv("MAC_PKG_POLICY") == "preview-rc4"
    env = dict(os.environ, FOURALLPASS_CHECKOUT=str(ROOT))
    env.pop("MAC_SIGNED_AND_NOTARIZED", None)
    check = [sys.executable, "-B", TOOLS / "check-release-license.py"]
    if args.archived_rc4_metadata:
        require(preview and args.source == make_pkg.RC4, "Only the reviewed RC4 preview")
        inventory = json.dumps(mac_pkg.inventory(app), sort_keys=True).encode()
        require(hashlib.sha256(inventory).hexdigest() ==
                "56381d7f719c0690ba5c55587088f13d076811b2d011d768600cd8baaf9d3eae",
                "Application differs from approved local RC4")
        make_pkg.main()
        archived_rc4(args.archived_rc4_metadata, app, pkg, runtime)
    else:
        subprocess.run([*check, "--sidecar"], env=env, check=True)
        make_pkg.main()
        if not preview:
            env["MAC_SIGNED_AND_NOTARIZED"] = "1"
        subprocess.run([*check, "--built"], env=env, check=True)
    with tempfile.TemporaryDirectory(dir=args.out.parent) as tmp:
        folder = Path(tmp) / "4AllPass-macOS-Intel"
        meta = folder / "dist/release-metadata"
        meta.mkdir(parents=True)
        for prefix in ("sidecar-preflight", "package-check"):
            shutil.copyfile(ROOT / "dist/release-checks" / f"{prefix}-x86_64-apple-darwin.json",
                            meta / f"{prefix}-x86_64-apple-darwin.json")
        shutil.copyfile(ROOT / "LICENSE", meta / "LICENSE")
        shutil.copyfile(pkg, folder / pkg.name)
        shutil.copyfile(pkg.with_suffix(".pkg.sha256"), folder / (pkg.name + ".sha256"))
        digest = hashlib.sha256(pkg.read_bytes()).hexdigest()
        manifest = dict(version=version, source_commit=args.source, packaging_commit=args.tooling,
                        platform="macOS-Intel", build_origin="local-intel", mac_approved=not preview,
                        license_sha256=hashlib.sha256((meta / "LICENSE").read_bytes()).hexdigest(),
                        artifacts=[dict(name=pkg.name, sha256=digest)])
        (meta / "source-macOS-Intel.json").write_text(json.dumps(manifest, indent=2) + "\n")
        check_preview_package(folder, manifest, signed=not preview)
        require(hashlib.sha256((folder / pkg.name).read_bytes()).hexdigest() == digest and
                (folder / (pkg.name + ".sha256")).read_text() == f"{digest}  {pkg.name}\n",
                "Staged bytes or checksum changed")
        folder.rename(args.out)


if __name__ == "__main__":
    main()
