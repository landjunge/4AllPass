"""Read-only preflight for the existing /opt/4allpass installation.

Inspect Docker metadata only. Never print environment, connect to the vault,
create a project, start services or infer the owner of an empty database.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

ROOT = Path("/opt/4allpass")
PROJECT = "4allpass"
VOLUME = "4allpass_fourallpass-postgres-data"


def inspect(kind: str, name: str, template: str):
    return json.loads(
        subprocess.check_output(
            ["docker", kind, "inspect", "-f", "{{json " + template + "}}", name],
            text=True,
        )
    )


def require(ok: bool, message: str) -> None:
    if not ok:
        raise SystemExit(message)


def verify_plan(plan: dict) -> None:
    require(plan["name"] == PROJECT, "Wrong Compose project")
    logical = "fourallpass-postgres-data"
    target = "/var/lib/postgresql/data"
    declared = plan["volumes"][logical]
    require(
        declared.get("external") is True and declared.get("name") == VOLUME,
        "Compose would create or use a different volume",
    )
    planned = [
        m for m in plan["services"]["postgres"]["volumes"] if m["target"] == target
    ]
    require(
        len(planned) == 1
        and planned[0].get("source") == logical
        and not planned[0].get("read_only"),
        "Wrong planned mount",
    )


def verify() -> None:
    compose = ROOT / "docker-compose.yml"
    require(
        compose.resolve(strict=True) == compose and compose.is_file(),
        "Unexpected compose path",
    )
    for path in (ROOT, compose):
        info = path.stat()
        require(info.st_uid == 0 and not info.st_mode & 0o022, "Unsafe stack path")
    override = ROOT / "docker-compose.override.yml"
    require(
        override.resolve(strict=True) == override
        and override.is_file()
        and override.stat().st_uid == 0
        and not override.stat().st_mode & 0o022,
        "Missing or unsafe external-volume override",
    )
    plan = json.loads(
        subprocess.check_output(
            [
                "docker",
                "compose",
                "--env-file",
                "/dev/null",
                "config",
                "--no-interpolate",
                "--no-env-resolution",
                "--format",
                "json",
            ],
            cwd=ROOT,
            text=True,
        )
    )
    verify_plan(plan)
    volume = inspect("volume", VOLUME, ".Mountpoint")
    require(volume == "/var/lib/docker/volumes/" + VOLUME + "/_data", "Wrong data root")
    labels = inspect("volume", VOLUME, ".Labels")
    require(labels.get("com.docker.compose.project") == PROJECT, "Wrong volume project")
    for service in ("postgres", "backend", "web", "redis", "caddy"):
        name = f"{PROJECT}-{service}-1"
        labels = inspect("container", name, ".Config.Labels")
        configs = labels.get("com.docker.compose.project.config_files")
        require(
            configs in (str(compose), f"{compose},{override}"),
            "Unexpected Compose files",
        )
        for field, value in (
            ("project", PROJECT),
            ("service", service),
            ("project.working_dir", str(ROOT)),
        ):
            require(
                labels.get("com.docker.compose." + field) == value,
                f"Wrong {field} for {service}",
            )
        require(
            inspect("container", name, ".State.Running"), f"{service} is not running"
        )
        if service == "postgres":
            mounts = inspect("container", name, ".Mounts")
            db = [m for m in mounts if m["Destination"] == "/var/lib/postgresql/data"]
            require(
                len(db) == 1
                and db[0].get("Name") == VOLUME
                and db[0]["Source"] == volume
                and db[0]["RW"],
                "Database mount mismatch",
            )
            require(
                inspect("container", name, ".State.Health.Status") == "healthy",
                "Database not ready",
            )
        print(service, inspect("container", name, ".Image"))
    print(
        "Verified existing project and data mount. No user mapping or migration authorized."
    )


if __name__ == "__main__":
    verify()
