"""Validate the exact source run and every staged release byte without executing artifacts."""
import hashlib
import json
from pathlib import Path
import re
import shutil
import sys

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


def stage(root, output, commit, tag, target="all"):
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
        if platform.startswith("macOS"):
            require(manifest.get("mac_approved") is True)
        if platform == "Windows":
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
    elif sys.argv[1] == "stage":
        stage(Path("artifacts"), Path("release"), sys.argv[2], sys.argv[3], *sys.argv[4:])
    else:
        raise ValueError("unrecognized verification")
