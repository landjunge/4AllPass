"""Local data-dir layout is OS-specific. Override always wins."""

from __future__ import annotations

import sys

from app.core.paths import default_data_dir


def test_override_beats_platform(tmp_path, monkeypatch):
    monkeypatch.setenv("FOURALLPASS_DATA_DIR", str(tmp_path / "custom"))
    monkeypatch.setattr(sys, "platform", "win32")
    assert default_data_dir() == tmp_path / "custom"


def test_windows_appdata(tmp_path, monkeypatch):
    monkeypatch.delenv("FOURALLPASS_DATA_DIR", raising=False)
    monkeypatch.setattr(sys, "platform", "win32")
    monkeypatch.setenv("APPDATA", str(tmp_path / "Roaming"))
    assert default_data_dir() == tmp_path / "Roaming" / "4AllPass"


def test_linux_xdg(tmp_path, monkeypatch):
    monkeypatch.delenv("FOURALLPASS_DATA_DIR", raising=False)
    monkeypatch.setattr(sys, "platform", "linux")
    monkeypatch.setenv("XDG_DATA_HOME", str(tmp_path / "share"))
    assert default_data_dir() == tmp_path / "share" / "4allpass"


def test_macos_fresh_profile_uses_its_own_family_directory(tmp_path, monkeypatch):
    from pathlib import Path

    monkeypatch.delenv("FOURALLPASS_DATA_DIR", raising=False)
    monkeypatch.setattr(sys, "platform", "darwin")
    monkeypatch.setattr(Path, "home", lambda: tmp_path)

    assert default_data_dir() == tmp_path / "Library/Application Support/KiraBridge Family/4AllPass"
    assert list(tmp_path.iterdir()) == []


def test_macos_existing_profile_is_not_replaced_by_an_empty_vault(tmp_path, monkeypatch):
    from pathlib import Path

    monkeypatch.delenv("FOURALLPASS_DATA_DIR", raising=False)
    monkeypatch.setattr(sys, "platform", "darwin")
    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    support = tmp_path / "Library/Application Support"
    legacy = support / "4AllPass"
    target = support / "KiraBridge Family" / "4AllPass"
    legacy.mkdir(parents=True)
    target.mkdir(parents=True)
    db = legacy / "vault.db"
    db.write_bytes(b"fixture database")

    assert default_data_dir() == legacy
    assert db.read_bytes() == b"fixture database"
    assert list(target.iterdir()) == []


def test_mac_profile_conflicts_and_redirects(tmp_path, monkeypatch):
    from pathlib import Path

    import pytest

    home = tmp_path.resolve()
    monkeypatch.setattr(sys, "platform", "darwin")
    monkeypatch.setattr(Path, "home", lambda: home)
    monkeypatch.delenv("FOURALLPASS_DATA_DIR", raising=False)
    support = home / "Library/Application Support"
    old = support / "4AllPass"
    new = support / "KiraBridge Family/4AllPass"
    old.mkdir(parents=True, mode=0o700)
    (new / "instance").mkdir(parents=True)
    (new / "vault.db").write_bytes(b"family")
    assert default_data_dir() == new
    (old / "vault.db").write_bytes(b"legacy")
    with pytest.raises(RuntimeError, match="Two"):
        default_data_dir()
    assert (new / "vault.db").read_bytes() == b"family"
    assert (old / "vault.db").read_bytes() == b"legacy"
    (old / "vault.db").unlink()
    (old / "vault.db-wal").touch()
    with pytest.raises(RuntimeError, match="Incomplete"):
        default_data_dir()
    (old / "vault.db-wal").unlink()
    old.rmdir()
    old.symlink_to(home / "missing")
    with pytest.raises(PermissionError):
        default_data_dir()
    monkeypatch.setenv("FOURALLPASS_DATA_DIR", "relative")
    with pytest.raises(ValueError):
        default_data_dir()


def test_mac_family_link_and_missing_database(tmp_path, monkeypatch):
    from pathlib import Path

    import pytest

    home = tmp_path.resolve()
    monkeypatch.setattr(sys, "platform", "darwin")
    monkeypatch.setattr(Path, "home", lambda: home)
    monkeypatch.delenv("FOURALLPASS_DATA_DIR", raising=False)
    support = home / "Library/Application Support"
    support.mkdir(parents=True)
    shared = support / "KiraBridge Family"
    target = home / "family"
    target.mkdir(mode=0o700)
    shared.symlink_to(target)
    assert default_data_dir() == shared / "4AllPass"
    native = support / "de.netzwerkpunkt.fourallpass/Native"
    native.mkdir(parents=True)
    (native / "profile.json").touch()
    with pytest.raises(RuntimeError, match="without database"):
        default_data_dir()
    shared.unlink()
    shared.symlink_to(home.parent)
    with pytest.raises(PermissionError):
        default_data_dir()
