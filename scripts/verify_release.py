"""Validate the exact source run and every staged release byte without executing artifacts."""
import hashlib
import json
from pathlib import Path
import re
import shutil
import sys

from package_machine_deny import reusable_startup_evidence

PLATFORMS = {"macOS": ".dmg", "macOS-Intel": ".dmg", "Windows": ".exe", "Linux": ".AppImage"}


def require(valid):
    if not valid:
        raise ValueError("unverified release input")


def check_run(run, repo, commit):
    require(re.fullmatch(r"[a-f0-9]{40}", commit) and run["head_sha"] == commit)
    require(run["repository"]["full_name"] == repo == run["head_repository"]["full_name"])
    require(run["path"] == ".github/workflows/desktop.yml" and run["event"] == "workflow_dispatch")
    require(run["status"] == "completed" and run["conclusion"] == "success")
    require(run["head_branch"] == "main")


def check_preview(release, tag):
    """The exception belongs only to the explicitly authorized RC4 draft."""
    require(tag == release["tagName"] == "v0.1.2-rc.4")
    require(release["isDraft"] is True and release["isPrerelease"] is True)
    check_warnings(release["body"])


def check_warnings(body):
    for notice in ("macOS: ad hoc, not notarized", "Windows: unsigned", "Gatekeeper", "SmartScreen"):
        require(notice in body)


# This one rebuild used an updated workflow to check out the original tagged
# sources. Neither signed releases nor other tags accept this split provenance.
RC4 = "bf7e63e38ae1d8ac3a4a4fb2b49efcdb5a359a03"
RC4_APPLE_WORKFLOW = "18652aef18764c7ffe46f3bbb997025082131d34"
RC4_MANIFEST = "sha256:d250dc2ad7359534db5b59d365cb51cf5a120fcf516c0009e54bfbdf613b5201"


def check_apple_source(run, repo, commit):
    require(repo == "landjunge/4AllPass" and commit == RC4)
    require(run["id"] == 52706924695)
    check_run(run, repo, RC4_APPLE_WORKFLOW)


def check_apple_destination(release, commit, tag):
    require(tag == release["tag_name"] == "v0.1.2-rc.4" and release["id"] == 503591062)
    require(release["target_commitish"] == commit == RC4)
    require(release["prerelease"] is True and release["draft"] is False)
    check_warnings(release["body"])
    assets = {asset["name"]: asset for asset in release["assets"]}
    require(len(assets) == len(release["assets"]))
    require(assets.get("release-manifest.json", {}).get("digest") == RC4_MANIFEST)
    name = "4AllPass_0.1.2-rc.4_aarch64.dmg"
    require(name not in assets and name + ".sha256" not in assets)


def check_preview_package(folder, manifest):
    platform = manifest["platform"]
    triple, suffix = {
        "macOS": ("aarch64-apple-darwin", "aarch64.dmg"),
        "macOS-Intel": ("x86_64-apple-darwin", "x64.dmg"),
        "Windows": ("x86_64-pc-windows-msvc", "x64-setup.exe"),
        "Linux": ("x86_64-unknown-linux-gnu", "amd64.AppImage"),
    }[platform]
    require(manifest["artifacts"][0]["name"] == f"4AllPass_{manifest['version']}_{suffix}")
    meta = folder / "dist/release-metadata"
    report = json.loads((meta / f"package-check-{triple}.json").read_text())
    preflight = json.loads((meta / f"sidecar-preflight-{triple}.json").read_text())
    license_digest = hashlib.sha256((Path(__file__).resolve().parents[1] / "LICENSE").read_bytes()).hexdigest()
    require(manifest["license_sha256"] == license_digest)
    require(hashlib.sha256((meta / "LICENSE").read_bytes()).hexdigest() == license_digest)
    require(re.fullmatch(r"[a-f0-9]{64}", report["sidecar_sha256"]))
    for evidence in (report, preflight):
        require(evidence["version"] == manifest["version"])
        require(evidence["source_commit"] == manifest["source_commit"])
        require(evidence["license_sha256"] == license_digest)
        require(evidence["uses_personal_vault_or_account"] is False)
        require(evidence["sidecar_embedded_license"] is True)
        require(reusable_startup_evidence(evidence, report))
    require(report["native_ap4_icon"] is True)
    require(report["third_party_notice_inventory_in_resources"] is True)
    if platform.startswith("macOS"):
        require(manifest["mac_approved"] is False and report["signing"] == "ad-hoc")
        require(report["macos_code_signature_valid"] is True and report["dmg_root_license"] is True)
        for binary in ("parent", "bundled_core"):
            policy = report["macos_runtime_policy"][binary]
            require(policy["signature_valid"] is True and policy["hardened_runtime"] is True)
            require(policy["three_cs_exceptions_enabled"] is False)
            require(policy["architecture"] == ("arm64" if platform == "macOS" else "x86_64"))
    elif platform == "Windows":
        require(manifest["windows_approved"] is False and report["authenticode_status"] == "NotSigned")
        require(report["nsis_resources_license"] is True)
    else:
        require(report["appimage_resources_license"] is True)


def stage(root, output, commit, tag, target="all", *, preview=None, apple=None):
    if apple is not None:
        require(preview is None and target == "macOS")
        check_apple_destination(apple, commit, tag)
    if preview is not None:
        check_preview(preview, tag)
    require(target == "all" or target in PLATFORMS)
    files = []
    names = set()
    for platform, extension in PLATFORMS.items():
        if target != "all" and platform != target:
            continue
        folder = root / ("4AllPass-" + platform)
        manifest = json.loads((folder / "dist/release-metadata" / ("source-" + platform + ".json")).read_text())
        require(manifest["source_commit"] == commit and manifest["platform"] == platform)
        require(tag == "v" + manifest["version"])
        if preview is not None or apple is not None:
            check_preview_package(folder, manifest)
        elif platform.startswith("macOS"):
            require(manifest.get("mac_approved") is True)
        elif platform == "Windows":
            require(manifest.get("windows_approved") is True)
        record, = manifest["artifacts"]
        file, = folder.rglob("*" + extension)
        checksum = file.with_name(file.name + ".sha256")
        require(file.name == record["name"] and file.name not in names and not file.name.startswith("-"))
        require(not file.is_symlink() and not checksum.is_symlink())
        names.add(file.name)
        with file.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        require(digest == record["sha256"])
        require(checksum.read_text() == f"{digest}  {file.name}\n")
        files.extend((file, checksum))
    require(len(files) == (2 * len(PLATFORMS) if target == "all" else 2))
    output.mkdir()
    for file in files:
        shutil.copyfile(file, output / file.name)


if __name__ == "__main__":
    if sys.argv[1] == "source":
        check_run(json.load(sys.stdin), sys.argv[2], sys.argv[3])
    elif sys.argv[1] == "rc4-apple-source":
        check_apple_source(json.load(sys.stdin), sys.argv[2], sys.argv[3])
    elif sys.argv[1] == "rc4-apple-destination":
        check_apple_destination(json.load(sys.stdin), sys.argv[2], sys.argv[3])
    elif sys.argv[1] == "preview-rc4-apple":
        stage(Path("artifacts"), Path("release"), sys.argv[2], sys.argv[3], sys.argv[4], apple=json.load(sys.stdin))
    elif sys.argv[1] == "preview-draft":
        check_preview(json.load(sys.stdin), sys.argv[2])
    elif sys.argv[1] == "preview-rc4":
        release = json.load(sys.stdin)
        check_preview(release, sys.argv[3])
        stage(Path("artifacts"), Path("release"), sys.argv[2], sys.argv[3], sys.argv[4], preview=release)
    elif sys.argv[1] == "stage":
        stage(Path("artifacts"), Path("release"), sys.argv[2], sys.argv[3], *sys.argv[4:])
    else:
        raise ValueError("unrecognized verification")
