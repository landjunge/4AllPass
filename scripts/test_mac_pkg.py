"""Synthetic tests of installed ownership, paths and executable bits. No build."""

import importlib.util
from pathlib import Path
import tempfile
import unittest
import xml.etree.ElementTree as ET


SPEC = importlib.util.spec_from_file_location("mac_pkg", Path(__file__).resolve().parents[1] / "scripts/mac_pkg.py")
pkg = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(pkg)


class Package(unittest.TestCase):
    def test_installed_modes(self):
        path = "./App.app/Contents/Resources/runtime/fastapi/__init__.py"
        expected = {"./App.app": ("40755", ""), path: ("100644", "")}
        good = ".\t40755\t0/0\n./App.app\t40755\t0/0\n" + path + "\t100644\t0/0"
        pkg.check_bom(good, expected)
        for bad in [good.replace("100644", m) for m in ("100600", "100711", "100666", "104755")] + [
            good.replace("40755", "40700"), good.replace("0/0", "501/20"),
            good.splitlines()[0], good + "\n" + good, good + "\n./User\t40755\t0/0",
        ]:
            with self.assertRaises(ValueError):
                pkg.check_bom(bad, expected)

    def test_copy_only(self):
        with tempfile.TemporaryDirectory() as work:
            app = Path(work) / "App.app"
            app.mkdir()
            file = app / "library.py"
            file.write_bytes(b"fixture")
            file.chmod(0o600)
            self.assertEqual(pkg.inventory(app)["./App.app/library.py"][0], "100644")
            self.assertEqual(file.stat().st_mode & 0o777, 0o600)
            file.chmod(0o711)
            self.assertEqual(pkg.inventory(app)["./App.app/library.py"][0], "100755")
            (app / "link").symlink_to("..")
            with self.assertRaises(ValueError):
                pkg.inventory(app)

    def test_package_identity(self):
        xml = ('<pkg-info identifier="fixture" version="1" install-location="/Applications" relocatable="false">'
               '<bundle id="id" path="./App.app"/><upgrade-bundle><bundle id="id"/></upgrade-bundle>'
               '<strict-identifier><bundle id="id"/></strict-identifier></pkg-info>')
        args = ("fixture", "1", Path("App.app"), "id")
        pkg.check_info(ET.fromstring(xml), *args)
        for bad in (xml.replace("Applications", "tmp"), xml.replace("false", "true"),
                    xml.replace("</pkg-info>", "<scripts/></pkg-info>"), xml.replace("App.app", "Other.app")):
            with self.assertRaises(ValueError):
                pkg.check_info(ET.fromstring(bad), *args)


class MacPolicy(unittest.TestCase):
    def test_native_build_placement(self):
        from make_pkg import check_host
        main = "refs/heads/main"
        event = "workflow_dispatch"
        check_host("arm64", True, main, event)
        check_host("x86_64", False, None, None)
        for args in (("x86_64", True, main, event), ("arm64", False, None, None),
                     ("arm64", True, main, "push"), ("arm64", True, "refs/tags/x", event)):
            with self.assertRaises(ValueError):
                check_host(*args)

    def test_signing(self):
        from make_pkg import signing_policy, RC4
        team = "ABCD123456"
        installer = f"Developer ID Installer: Fixture ({team})"
        version = "0.1.2-rc.4"
        self.assertIsNone(signing_policy("preview-rc4", version, RC4, "", ""))
        self.assertEqual(signing_policy("signed", "1.2.3", "a"*40, installer, team), installer)
        for args in (("preview-rc4", version, "a"*40, "", ""), ("preview-rc4", "1.2.3", RC4, "", ""),
                     ("signed", version, RC4, "", ""), ("signed", version, RC4, installer, "X"*10),
                     ("signed", version, RC4, installer.replace("Installer", "Application"), team)):
            with self.assertRaises(ValueError):
                signing_policy(*args)

    def test_download_switch_per_cpu(self):
        import update_readme_downloads as links
        from unittest.mock import patch
        tag = "v0.1.2-rc.4"
        repo = "landjunge/4AllPass"
        assets = []
        release = dict(tag_name=tag, published_at="2026-12-30", draft=False, assets=assets)
        intel = "4AllPass_0.1.2-rc.4_x64.pkg"
        arm = "4AllPass_0.1.2-rc.4_aarch64.pkg"
        pins = {intel: "a"*64, arm: "b"*64}
        for filename, digest in {**pins, arm[:-3]+"dmg": "c"*64, intel[:-3]+"zip": "d"*64}.items():
            assets.append(dict(name=filename, size=1, state="uploaded", digest="sha256:" + digest,
                               browser_download_url=f"https://github.com/{repo}/releases/download/{tag}/{filename}"))

        def render():
            return links.render(repo, links.choose([release], repo))

        with patch.dict(links.REVIEWED_PKGS, {}, clear=True):
            self.assertNotIn("macOS", render()[1])
        with patch.dict(links.REVIEWED_PKGS, pins, clear=True):
            buttons, html = render()
            for cpu, slug in (("Apple Silicon", "apple-silicon"), ("Intel", "intel")):
                self.assertIn(f'title="macOS {cpu} PKG', html)
                self.assertIn(f'alt="Download macOS {cpu} PKG', html)
                svg = buttons[Path(f"assets/readme/download-macos-{slug}.svg")]
                self.assertIn(f"macOS {cpu} PKG", svg)
                self.assertIn(">PKG · 0.1.2-rc.4</text>", svg)
            self.assertNotIn(".dmg", html)
            self.assertNotIn(".zip", html)
            for bad in (dict(size=0), dict(size=-1), dict(state="starter"), dict(digest="sha256:" + pins[intel]),
                        dict(browser_download_url=assets[0]["browser_download_url"])):
                with patch.dict(assets[1], bad):
                    page = render()[1]
                    self.assertIn(intel, page)
                    self.assertNotIn("Apple Silicon", page)
                    self.assertNotIn(".dmg", page)
            with patch.dict(release, draft=True):
                self.assertNotIn("macOS", render()[1])

    def test_workflows(self):
        root = Path(__file__).resolve().parents[1]
        import json
        self.assertEqual(json.loads((root / "src-tauri/tauri.conf.json").read_bytes())["bundle"]["targets"], ["app"])
        for path in (root / ".github/workflows").glob("*.yml"):
            for bad in ("macos-15-intel", "make-dmg", ".dmg", "hdiutil"):
                self.assertNotIn(bad, path.read_text().lower())
        workflow = (root / ".github/workflows/desktop.yml").read_text()
        self.assertIn("bundle/pkg/*.pkg", workflow)
        self.assertIn("make_pkg.py", workflow)
        self.assertIn("git archive", workflow)
        self.assertNotIn("macOS-Intel", workflow)
        self.assertIn("== arm64", workflow)
