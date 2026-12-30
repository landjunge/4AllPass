"""Validate the exact source run and every staged release byte without executing artifacts."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sys

from package_machine_deny import reusable_startup_evidence

PLATFORMS = {"macOS": ".pkg", "macOS-Intel": ".pkg", "Windows": ".exe", "Linux": ".AppImage"}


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


# Only the RC4 ARM supplement accepts separate tooling and product commits.
RC4 = "bf7e63e38ae1d8ac3a4a4fb2b49efcdb5a359a03"
RC4_MANIFEST_2 = "sha256:5b185bbacf12a87314e22206859445a6e7c7cd1103e97f8f447709ecf061878a"
RC4_MANIFEST = "sha256:d250dc2ad7359534db5b59d365cb51cf5a120fcf516c0009e54bfbdf613b5201"


def check_apple_source(run, repo, commit, workflow_sha, run_id):
    require(repo == "landjunge/4AllPass" and commit == RC4)
    require(str(run["id"]) == run_id and re.fullmatch(r"[1-9][0-9]*", run_id))
    require(workflow_sha != RC4 and run["run_attempt"] == 1)
    check_run(run, repo, workflow_sha)


def check_apple_destination(release, commit, tag):
    require(tag == release["tag_name"] == "v0.1.2-rc.4" and release["id"] == 503591062)
    require(release["target_commitish"] == commit == RC4)
    require(release["prerelease"] is True and release["draft"] is False)
    check_warnings(release["body"])
    assets = {asset["name"]: asset for asset in release["assets"]}
    require(len(assets) == len(release["assets"]))
    require(assets.get("release-manifest.json", {}).get("digest") == RC4_MANIFEST)
    require(assets.get("release-manifest-2.json", {}).get("digest") == RC4_MANIFEST_2)
    require("PKG" in release["body"] and "unsigned installer" in release["body"])
    name = "4AllPass_0.1.2-rc.4_aarch64.pkg"
    require(name not in assets and name + ".sha256" not in assets)


def check_mac(folder, manifest, *, preview):
    platform = manifest["platform"]
    arm = platform == "macOS"
    arch, slug, triple = (("arm64", "aarch64", "aarch64-apple-darwin") if arm else
                          ("x86_64", "x64", "x86_64-apple-darwin"))
    require(manifest["build_origin"] == ("github-arm64" if arm else "local-intel"))
    require(manifest["mac_approved"] is (not preview))
    if preview:
        require(manifest["source_commit"] == RC4)
    if not arm:
        require(re.fullmatch(r"[a-f0-9]{40}", manifest["packaging_commit"]))
    if arm:
        require(re.fullmatch(r"[0-9a-f]{40}", manifest["workflow_sha"]))
        require(re.fullmatch(r"[1-9][0-9]*", manifest["run_id"]))
        if os.getenv("GITHUB_ACTIONS") == "true" and os.getenv("RUN_ID"):
            require(manifest["run_id"] == os.environ["RUN_ID"])
            require(manifest["workflow_sha"] == (os.environ["GITHUB_SHA"] if preview
                                                  else manifest["source_commit"]))
    record, = manifest["artifacts"]
    require(record["name"] == f"4AllPass_{manifest['version']}_{slug}.pkg")
    require(not any(p.suffix.lower() == ".dmg" for p in folder.rglob("*")))
    report = json.loads((folder / "dist/release-metadata" / f"package-check-{triple}.json").read_bytes())
    require(report["source_commit"] == manifest["source_commit"] and report["version"] == manifest["version"])
    require(report["pkg_sha256"] == record["sha256"] and report["pkg_install_location"] == "/Applications")
    require(type(report["pkg_nonroot_uid"]) is int and report["pkg_nonroot_uid"] > 0)
    require(report["pkg_signed_notarized"] is (not preview))
    require(report["bundled_extension_ap4_icons_and_license"] is True)
    require(report["pkg_core_sha256"] == report["macos_runtime_policy"]["bundled_core"]["sha256"])
    require(report["signing"] == ("ad-hoc" if preview else "codesigned; see release evidence"))
    require(all(report.get(k) is True for k in ("macos_code_signature_valid", "pkg_license",
                                                "pkg_bom_verified", "pkg_core_startup")))
    for binary in ("parent", "bundled_core"):
        policy = report["macos_runtime_policy"][binary]
        require(policy["signature_valid"] is True and policy["hardened_runtime"] is True)
        require(policy["three_cs_exceptions_enabled"] is False and policy["architecture"] == arch)
        require(re.fullmatch(r"[0-9a-f]{64}", policy["sha256"]))


def check_preview_package(folder, manifest, *, signed=False):
    platform = manifest["platform"]
    triple, suffix = {
        "macOS": ("aarch64-apple-darwin", "aarch64.pkg"),
        "macOS-Intel": ("x86_64-apple-darwin", "x64.pkg"),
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
        check_mac(folder, manifest, preview=not signed)
    elif platform == "Windows":
        require(manifest["windows_approved"] is False and report["authenticode_status"] == "NotSigned")
        require(report["nsis_resources_license"] is True)
    else:
        require(report["appimage_resources_license"] is True)


def stage(root, output, commit, tag, target="all", *, preview=None, apple=None, hosted=False):
    if apple is not None:
        require(preview is None and target == "macOS")
        check_apple_destination(apple, commit, tag)
    if preview is not None:
        check_preview(preview, tag)
    platforms = {k: v for k, v in PLATFORMS.items() if not hosted or k != "macOS-Intel"}
    require(target == "all" or target in platforms)
    files = []
    names = set()
    for platform, extension in platforms.items():
        if target != "all" and platform != target:
            continue
        folder = root / ("4AllPass-" + platform)
        manifest = json.loads((folder / "dist/release-metadata" / ("source-" + platform + ".json")).read_text())
        require(manifest["source_commit"] == commit and manifest["platform"] == platform)
        require(tag == "v" + manifest["version"])
        if preview is not None or apple is not None:
            check_preview_package(folder, manifest)
        elif platform.startswith("macOS"):
            check_preview_package(folder, manifest, signed=True)
        elif platform == "Windows":
            require(manifest.get("windows_approved") is True)
        record, = manifest["artifacts"]
        file, = folder.rglob("*" + extension)
        if platform.startswith("macOS"):
            with file.open("rb") as stream:
                require(stream.read(4) == b"xar!" and file.stat().st_size > 28)
        checksum = file.with_name(file.name + ".sha256")
        require(file.name == record["name"] and file.name not in names and not file.name.startswith("-"))
        require(not file.is_symlink() and not checksum.is_symlink())
        names.add(file.name)
        with file.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        require(digest == record["sha256"])
        require(checksum.read_text() == f"{digest}  {file.name}\n")
        files.extend((file, checksum))
    require(len(files) == (2 * len(platforms) if target == "all" else 2))
    output.mkdir()
    for file in files:
        shutil.copyfile(file, output / file.name)


if __name__ == "__main__":
    hosted = os.environ.get("GITHUB_ACTIONS") == "true"
    if sys.argv[1] == "source":
        check_run(json.load(sys.stdin), sys.argv[2], sys.argv[3])
    elif sys.argv[1] == "rc4-apple-source":
        check_apple_source(json.load(sys.stdin), sys.argv[2], sys.argv[3], os.environ["GITHUB_SHA"], os.environ["RUN_ID"])
    elif sys.argv[1] == "rc4-apple-destination":
        check_apple_destination(json.load(sys.stdin), sys.argv[2], sys.argv[3])
    elif sys.argv[1] == "preview-rc4-apple":
        stage(Path("artifacts"), Path("release"), sys.argv[2], sys.argv[3], sys.argv[4], apple=json.load(sys.stdin), hosted=hosted)
    elif sys.argv[1] == "preview-draft":
        check_preview(json.load(sys.stdin), sys.argv[2])
    elif sys.argv[1] == "preview-rc4":
        release = json.load(sys.stdin)
        check_preview(release, sys.argv[3])
        stage(Path("artifacts"), Path("release"), sys.argv[2], sys.argv[3], sys.argv[4], preview=release, hosted=hosted)
    elif sys.argv[1] == "stage":
        stage(Path("artifacts"), Path("release"), sys.argv[2], sys.argv[3], *sys.argv[4:], hosted=hosted)
    else:
        raise ValueError("unrecognized verification")
