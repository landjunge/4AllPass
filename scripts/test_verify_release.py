import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from verify_release import PLATFORMS, RC4, RC4_MANIFEST, RC4_MANIFEST_2, check_run, stage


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
                if platform.startswith("macOS"):
                    continue  # Both signed and preview Mac contracts have full package fixtures below.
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
            stage(root, root/"ok", "a"*40, "v1", "Windows")
            self.assertEqual(len(list((root/"ok").iterdir())), 2)
            with self.assertRaises(ValueError):
                stage(root, root/"wrong", "b"*40, "v1", "Windows")
            with self.assertRaises(ValueError):
                stage(root, root/"version", "a"*40, "v2", "Windows")
            windows = root / "4AllPass-Windows/dist/release-metadata/source-Windows.json"
            original = windows.read_text()
            windows.write_text(json.dumps({**json.loads(original), "windows_approved": False}))
            with self.assertRaises(ValueError):
                stage(root, root/"unsigned", "a"*40, "v1", "Windows")
            with self.assertRaises(ValueError):
                stage(root, root/"unsigned-one", "a"*40, "v1", "Windows")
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
                stage(root, root/"changed", "a"*40, "v1", "Linux")
            file.write_bytes(b"fixture")
            side.unlink()
            with self.assertRaises(FileNotFoundError):
                stage(root, root/"missing", "a"*40, "v1")

    def test_explicit_preview(self):
        from package_machine_deny import DENY_CASES
        from verify_release import check_preview

        tag = "v0.1.2-rc.4"
        draft = dict(tagName=tag, isDraft=True, isPrerelease=True,
                     body="macOS: ad hoc, not notarized. Windows: unsigned. Gatekeeper, SmartScreen. PKG unsigned installer.")
        for changes in ({"tagName": "v0.1.2"}, {"isDraft": False}, {"isPrerelease": False}, {"body": ""}):
            with self.assertRaises(ValueError):
                check_preview({**draft, **changes}, tag)
        for other in ("v0.1.2", "v0.1.2-rc.5", "v1.0.0"):
            with self.assertRaises(ValueError):
                check_preview(dict(draft, tagName=other), other)
        for platform, triple, suffix in [
            ("macOS", "aarch64-apple-darwin", "aarch64.pkg"),
            ("macOS-Intel", "x86_64-apple-darwin", "x64.pkg"),
            ("Windows", "x86_64-pc-windows-msvc", "x64-setup.exe"),
            ("Linux", "x86_64-unknown-linux-gnu", "amd64.AppImage"),
        ]:
            with self.subTest(platform=platform), TemporaryDirectory() as tmp:
                root = Path(tmp)
                folder = root / ("4AllPass-" + platform)
                meta = folder / "dist/release-metadata"
                meta.mkdir(parents=True)
                license_data = (Path(__file__).resolve().parents[1] / "LICENSE").read_bytes()
                (meta / "LICENSE").write_bytes(license_data)
                file = folder / ("4AllPass_" + tag[1:] + "_" + suffix)
                file.write_bytes(b"xar!" + bytes(32) if platform.startswith("macOS") else b"fixture")
                digest = hashlib.sha256(file.read_bytes()).hexdigest()
                side = file.with_name(file.name + ".sha256")
                side.write_text(f"{digest}  {file.name}\n")
                identity = dict(version=tag[1:], source_commit=RC4,
                                license_sha256=hashlib.sha256(license_data).hexdigest())
                manifest = dict(**identity, platform=platform, mac_approved=False, windows_approved=False,
                                artifacts=[dict(name=file.name, sha256=digest)])
                if platform.startswith("macOS"):
                    manifest.update(build_origin="github-arm64" if platform == "macOS" else "local-intel",
                                    run_id="12345678", workflow_sha="b"*40, packaging_commit="b"*40)
                source = meta / f"source-{platform}.json"
                source.write_text(json.dumps(manifest))
                runtime = dict(sha256="e"*64, signature_valid=True, hardened_runtime=True, three_cs_exceptions_enabled=False,
                               architecture="arm64" if platform == "macOS" else "x86_64")
                evidence = dict(**identity, sidecar_sha256="b"*64, sidecar_embedded_license=True,
                                uses_personal_vault_or_account=False, native_ap4_icon=True,
                                third_party_notice_inventory_in_resources=True, signing="ad-hoc",
                                macos_code_signature_valid=True, pkg_license=True, pkg_bom_verified=True,
                                pkg_nonroot_uid=501, pkg_core_sha256="e"*64, bundled_extension_ap4_icons_and_license=True, pkg_core_startup=True, pkg_sha256=digest,
                                pkg_install_location="/Applications", pkg_signed_notarized=False,
                                macos_runtime_policy=dict(parent=runtime, bundled_core=runtime),
                                authenticode_status="NotSigned", nsis_resources_license=True,
                                appimage_resources_license=True, isolated_packaged_sidecar_database_startup=True,
                                packaged_ui_and_ap4_favicon_served=True, packaged_machine_handoff_deny_v1=True,
                                machine_handoff_deny_checks=list(DENY_CASES))
                report = meta / f"package-check-{triple}.json"
                report.write_text(json.dumps(evidence))
                (meta / f"sidecar-preflight-{triple}.json").write_text(json.dumps(evidence))
                stage(root, root/"ok", RC4, tag, platform, preview=draft)
                if platform.startswith("macOS"):
                    with self.assertRaises(ValueError):
                        stage(root, root/"wrong-host", RC4, tag, "macOS-Intel", hosted=True)
                    source.write_text(json.dumps(dict(manifest, mac_approved=True)))
                    with self.assertRaises(ValueError):
                        stage(root, root/"fake-signed", RC4, tag, platform)
                    report.write_text(json.dumps(dict(evidence, signing="codesigned; see release evidence",
                                                      pkg_signed_notarized=True)))
                    stage(root, root/"signed", RC4, tag, platform)
                    report.write_text(json.dumps(evidence))
                    source.write_text(json.dumps(manifest))
                    bad = folder / "renamed.dmg"
                    bad.write_bytes(b"fixture")
                    with self.assertRaises(ValueError):
                        stage(root, root/"mixed", RC4, tag, platform, preview=draft)
                    bad.unlink()
                    file.write_bytes(b"fake" + bytes(32))
                    with self.assertRaises(ValueError):
                        stage(root, root/"format", RC4, tag, platform, preview=draft)
                    file.write_bytes(b"xar!" + bytes(32))
                if platform == "macOS":

                    public = dict(tag_name=tag, target_commitish=RC4, draft=False, prerelease=True, id=503591062,
                                  body=draft["body"], assets=[dict(name="release-manifest.json", digest=RC4_MANIFEST), dict(name="release-manifest-2.json", digest=RC4_MANIFEST_2)])
                    with self.assertRaises(ValueError):
                        stage(root, root/"wrong-product", "a"*40, tag, platform, apple=public)
                    originals = {path: path.read_text() for path in meta.glob("*.json")}
                    for path, data in originals.items():
                        path.write_text(json.dumps(dict(json.loads(data), source_commit=RC4)))
                    stage(root, root/"arm", RC4, tag, platform, apple=public)
                    self.assertEqual({p.name for p in (root/"arm").iterdir()}, {file.name, side.name})
                    report.write_text(json.dumps(dict(evidence, source_commit=RC4, signing="unknown")))
                    with self.assertRaises(ValueError):
                        stage(root, root/"unverified-apple", RC4, tag, platform, apple=public)
                    for path, data in originals.items():
                        path.write_text(data)
                if platform != "Linux":
                    with self.assertRaises(ValueError):
                        stage(root, root/"strict", RC4, tag, platform)
                changes = [{"machine_handoff_deny_checks": []}, {"source_commit": "b"*40},
                           {"uses_personal_vault_or_account": True}, {"sidecar_sha256": "c"*64}]
                if platform.startswith("macOS"):
                    changes.extend([{"pkg_bom_verified": False}, {"pkg_core_startup": False},
                                    {"pkg_license": False}, {"pkg_signed_notarized": True},
                                    {"pkg_sha256": "f"*64}, {"pkg_nonroot_uid": 0},
                                    {"pkg_install_location": "/tmp"}, {"macos_code_signature_valid": False}, {"signing": "unknown"},
                                    {"macos_runtime_policy": dict(parent=runtime,
                                        bundled_core=dict(runtime, hardened_runtime=False))}])
                if platform == "Windows":
                    changes.append({"authenticode_status": "HashMismatch"})
                for change in changes:
                    report.write_text(json.dumps({**evidence, **change}))
                    with self.assertRaises(ValueError):
                        stage(root, root/"invalid", RC4, tag, platform, preview=draft)

    def test_only_the_designated_rc4_apple_run_and_published_preview(self):
        from verify_release import check_apple_source, check_apple_destination

        repo = "landjunge/4AllPass"
        run = dict(repository={"full_name": repo}, head_repository={"full_name": repo}, head_branch="main",
                   head_sha="b"*40, run_attempt=1, event="workflow_dispatch", status="completed", conclusion="success",
                   path=".github/workflows/desktop.yml", id=12345678)
        check_apple_source(run, repo, RC4, "b"*40, "12345678")
        for override in (dict(id=1), dict(run_attempt=2), dict(head_sha="d"*40), dict(head_sha=RC4), dict(conclusion="failure"), dict(event="push")):
            with self.assertRaises(ValueError):
                check_apple_source({**run, **override}, repo, RC4, "b"*40, "12345678")
        with self.assertRaises(ValueError):
            check_apple_source(run, repo, "a" * 40, "b"*40, "12345678")
        with self.assertRaises(ValueError):
            check_run(run, repo, RC4)
        tag = "v0.1.2-rc.4"
        assets = [dict(name="release-manifest.json", digest=RC4_MANIFEST), dict(name="release-manifest-2.json", digest=RC4_MANIFEST_2)]
        public = dict(tag_name=tag, target_commitish=RC4, draft=False, prerelease=True, id=503591062,
                      body="macOS: ad hoc, not notarized. Windows: unsigned. Gatekeeper, SmartScreen. PKG unsigned installer.", assets=assets)
        check_apple_destination(public, RC4, tag)
        for override in (dict(draft=True), dict(prerelease=False), dict(body=""), dict(id=1), dict(assets=[]),
                         dict(target_commitish="main"), dict(tag_name="v1"), dict(assets=assets*2),
                         dict(assets=[dict(name="release-manifest.json", digest="changed")]),
                         dict(assets=assets+[dict(name="4AllPass_0.1.2-rc.4_aarch64.pkg")]),
                         dict(assets=assets+[dict(name="4AllPass_0.1.2-rc.4_aarch64.pkg.sha256")])):
            with self.assertRaises(ValueError):
                check_apple_destination({**public, **override}, RC4, tag)
        for target in ("all", "Windows", "macOS-Intel", "Linux"):
            with self.assertRaises(ValueError):
                stage(None, None, RC4, tag, target, apple=public)
