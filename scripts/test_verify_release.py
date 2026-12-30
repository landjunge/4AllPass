import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from verify_release import PLATFORMS, check_run, stage


class Release(unittest.TestCase):
    def test_run(self):
        repo = "fixture/project"
        run = dict(repository={"full_name": repo}, head_repository={"full_name": repo}, head_branch="main",
                   head_sha="a"*40, event="workflow_dispatch", status="completed", conclusion="success",
                   path=".github/workflows/desktop.yml")
        check_run(run, repo, "a"*40)
        for key in run:
            with self.subTest(key=key), self.assertRaises((ValueError,TypeError)):
                check_run(dict(run, **{key: "x"}), repo, "a"*40)

    def test_stage(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            for platform, ext in PLATFORMS.items():
                target = root / ("4AllPass-" + platform)
                meta = target / "dist/release-metadata"
                meta.mkdir(parents=True)
                file = target / (platform + ext)
                file.write_bytes(b"fixture")
                digest = hashlib.sha256(b"fixture").hexdigest()
                side = target / (file.name + ".sha256")
                side.write_text(f"{digest}  {file.name}\n")
                manifest = dict(platform=platform, version="1", mac_approved=True, windows_approved=True, source_commit="a"*40,
                                artifacts=[dict(name=file.name, sha256=digest)])
                (meta / ("source-" + platform + ".json")).write_text(json.dumps(manifest))
            stage(root, root/"ok", "a"*40, "v1")
            self.assertEqual(len(list((root/"ok").iterdir())), 8)
            with self.assertRaises(ValueError):
                stage(root, root/"wrong", "b"*40, "v1")
            with self.assertRaises(ValueError):
                stage(root, root/"version", "a"*40, "v2")
            windows = root / "4AllPass-Windows/dist/release-metadata/source-Windows.json"
            original = windows.read_text()
            windows.write_text(json.dumps({**json.loads(original), "windows_approved": False}))
            with self.assertRaises(ValueError):
                stage(root, root/"unsigned", "a"*40, "v1")
            with self.assertRaises(ValueError):
                stage(root, root/"unsigned-one", "a"*40, "v1", "Windows")
            for platform in ("macOS", "macOS-Intel"):
                mac = root / f"4AllPass-{platform}/dist/release-metadata/source-{platform}.json"
                original_mac = mac.read_text()
                mac.write_text(json.dumps({**json.loads(original_mac), "mac_approved": False}))
                with self.assertRaises(ValueError):
                    stage(root, root/"unapproved", "a"*40, "v1", platform)
                mac.write_text(original_mac)
            for target in ("", "linux", "../Windows", "*"):
                with self.assertRaises(ValueError):
                    stage(root, root/"invalid", "a"*40, "v1", target)
            stage(root, root/"linux", "a"*40, "v1", "Linux")
            self.assertEqual({p.name for p in (root/"linux").iterdir()}, {file.name, side.name})
            with self.assertRaises(ValueError):
                stage(root, root/"wrong-source", "b"*40, "v1", "Linux")
            with self.assertRaises(ValueError):
                stage(root, root/"wrong-tag", "a"*40, "v0", "Linux")
            windows.write_text(original)
            file.write_bytes(b"different")
            with self.assertRaises(ValueError):
                stage(root, root/"changed-one", "a"*40, "v1", "Linux")
            with self.assertRaises(ValueError):
                stage(root, root/"changed", "a"*40, "v1")
            file.write_bytes(b"fixture")
            side.unlink()
            with self.assertRaises(FileNotFoundError):
                stage(root, root/"missing", "a"*40, "v1")
