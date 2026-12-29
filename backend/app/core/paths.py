"""Filesystem locations for the local app profile.

The vault key never lives here as plaintext. The SQLite file holds opaque
envelopes. The session secret is account-auth only (docs/security-boundary.md).
"""

from __future__ import annotations

import os
import stat
import sys
from pathlib import Path


def _mac_profile(folder: Path, *, preparing: bool = False) -> bool:
    """Check metadata before SQLite or a local identity can be created."""
    if not os.path.lexists(folder):
        return False
    info = folder.lstat()
    if (
        not stat.S_ISDIR(info.st_mode)
        or info.st_uid != os.getuid()
        or info.st_mode & 0o022
    ):
        raise PermissionError("Unsafe 4AllPass profile directory")
    found = set()
    for name in (
        "vault.db",
        "vault.db-wal",
        "vault.db-shm",
        "session.secret",
        "broker.token",
    ):
        file = folder / name
        if not os.path.lexists(file):
            continue
        meta = file.lstat()
        if (
            not stat.S_ISREG(meta.st_mode)
            or meta.st_uid != os.getuid()
            or meta.st_nlink != 1
            or meta.st_mode & 0o022
        ):
            raise PermissionError("Unsafe 4AllPass profile file")
        found.add(name)
    if (
        found
        and "vault.db" not in found
        and (not preparing or found - {"session.secret", "broker.token"})
    ):
        raise RuntimeError("Incomplete 4AllPass profile. Restore before starting.")
    return "vault.db" in found


def _mac_default() -> Path:
    home = Path.home().resolve(strict=True)
    support = home / "Library" / "Application Support"
    legacy = support / "4AllPass"
    shared = support / "KiraBridge Family"
    family = shared / "4AllPass"
    if support.resolve() != support:
        raise PermissionError("Unexpected Application Support redirect")
    if os.path.lexists(shared):
        real = shared.resolve(strict=True)
        if not real.is_relative_to(home) or not real.is_dir():
            raise PermissionError("Unexpected Family root")
        for parent in (real, *real.parents):
            if parent == home:
                break
            info = parent.stat()
            if info.st_uid != os.getuid() or info.st_mode & 0o022:
                raise PermissionError("Unsafe Family root")
    old, new = _mac_profile(legacy), _mac_profile(family)
    if old and new:
        raise RuntimeError(
            "Two 4AllPass databases found. Resolve ownership before starting."
        )
    if (
        not old
        and not new
        and os.path.lexists(
            support / "de.netzwerkpunkt.fourallpass" / "Native" / "profile.json"
        )
    ):
        raise RuntimeError(
            "Existing native profile without database. Restore before starting."
        )
    return legacy if old else family


def default_data_dir() -> Path:
    override = os.environ.get("FOURALLPASS_DATA_DIR")
    if override:
        folder = Path(override).expanduser()
        if sys.platform == "darwin":
            if not folder.is_absolute():
                raise ValueError("4AllPass data directory must be absolute")
            _mac_profile(folder)
        return folder
    if sys.platform == "darwin":
        return _mac_default()
    if sys.platform == "win32":
        base = os.environ.get("APPDATA")
        root = Path(base) if base else Path.home() / "AppData" / "Roaming"
        return root / "4AllPass"
    xdg = os.environ.get("XDG_DATA_HOME")
    root = Path(xdg) if xdg else Path.home() / ".local" / "share"
    return root / "4allpass"


def default_ui_dist() -> Path:
    override = os.environ.get("FOURALLPASS_UI_DIST")
    if override:
        return Path(override).expanduser()
    if getattr(sys, "frozen", False):
        meipass = getattr(sys, "_MEIPASS", None)
        if meipass:
            bundled = Path(meipass) / "frontend" / "dist"
            if (bundled / "index.html").is_file():
                return bundled
        beside = Path(sys.executable).resolve().parent / "frontend" / "dist"
        if (beside / "index.html").is_file():
            return beside
    # backend/app/core/paths.py → repo root / frontend / dist
    return Path(__file__).resolve().parents[3] / "frontend" / "dist"


def sqlite_url_for(path: Path) -> str:
    return f"sqlite+aiosqlite:///{path.resolve().as_posix()}"
