"""Local profile: one origin, SQLite file, generated session secret, static UI."""

from __future__ import annotations

import asyncio
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import get_settings
from app.db.base import Base
from app.db.session import get_engine, reset_engine
from app.local import port_held, prepare_local_runtime, sidecar_parent_gone
from app.main import create_app, loopback_connect_origin


async def _create_schema() -> None:
    async with get_engine().begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


@pytest.fixture(autouse=True)
def _clear_settings_cache():
    yield
    get_settings.cache_clear()
    reset_engine()


def _write_ui(dist: Path) -> None:
    dist.mkdir(parents=True)
    (dist / "index.html").write_text("<!doctype html><title>4AllPass</title>ok", encoding="utf-8")
    (dist / "sw.js").write_text("// sw", encoding="utf-8")
    assets = dist / "assets"
    assets.mkdir()
    (assets / "app.js").write_text("console.log('x')", encoding="utf-8")


def _activate(runtime, monkeypatch) -> None:
    # monkeypatch first so teardown restores the previous process env.
    monkeypatch.setenv("FOURALLPASS_PROFILE", "local")
    monkeypatch.setenv("FOURALLPASS_DATABASE_URL", runtime.database_url)
    monkeypatch.setenv("FOURALLPASS_SESSION_BACKEND", "memory")
    monkeypatch.setenv("FOURALLPASS_SESSION_SECRET", runtime.session_secret)
    monkeypatch.setenv("FOURALLPASS_ENVIRONMENT", "local")
    monkeypatch.setenv("FOURALLPASS_WEBAUTHN_RP_ID", "127.0.0.1")
    monkeypatch.setenv("FOURALLPASS_UI_DIST", str(runtime.ui_dist))
    monkeypatch.setenv("FOURALLPASS_CORS_ORIGINS", f'["{runtime.origin}"]')
    monkeypatch.setenv("FOURALLPASS_DATA_DIR", str(runtime.data_dir))
    monkeypatch.setenv("FOURALLPASS_BROKER_TOKEN", runtime.broker_token)
    monkeypatch.setenv("FOURALLPASS_BROKER_URL", runtime.origin)
    get_settings.cache_clear()
    reset_engine()


@pytest.fixture
def local_runtime(tmp_path, monkeypatch):
    dist = tmp_path / "dist"
    _write_ui(dist)
    runtime = prepare_local_runtime(data_dir=tmp_path / "data", ui_dist=dist, port=8788)
    _activate(runtime, monkeypatch)
    yield runtime
    get_settings.cache_clear()
    reset_engine()


def test_prepare_local_runtime_persists_secret_and_sqlite(tmp_path):
    first = prepare_local_runtime(data_dir=tmp_path / "data", ui_dist=tmp_path / "missing")
    assert first.database_url.startswith("sqlite+aiosqlite:///")
    assert first.database_path.name == "vault.db"
    assert len(first.session_secret) >= 32
    secret_file = tmp_path / "data" / "session.secret"
    assert secret_file.is_file()
    second = prepare_local_runtime(data_dir=tmp_path / "data")
    assert second.session_secret == first.session_secret
    assert first.origin == "http://127.0.0.1:8788"
    assert first.broker_token
    assert (tmp_path / "data" / "broker.token").is_file()
    assert second.broker_token == first.broker_token


def test_loopback_connect_origin_is_this_process_not_star():
    assert loopback_connect_origin("http://127.0.0.1:8794") == "http://127.0.0.1:8794"
    assert loopback_connect_origin("http://localhost:8788") == "http://127.0.0.1:8788"
    assert loopback_connect_origin("https://evil.example") == "http://127.0.0.1:8788"
    assert loopback_connect_origin("http://127.0.0.1:*") == "http://127.0.0.1:8788"


def test_local_rejects_non_loopback(tmp_path):
    with pytest.raises(ValueError, match="loopback"):
        prepare_local_runtime(data_dir=tmp_path, host="0.0.0.0")


def test_port_held_false_for_unused():
    assert port_held("127.0.0.1", 1) is False


def test_sidecar_parent_gone_when_reparented_to_launchd():
    assert sidecar_parent_gone(100, 1) is True
    assert sidecar_parent_gone(100, 100) is False
    assert sidecar_parent_gone(100, 101) is True
    assert sidecar_parent_gone(1, 1) is False


@pytest.mark.asyncio(loop_scope="session")
async def test_local_app_serves_ui_and_api_same_origin(local_runtime):
    await _create_schema()
    app = create_app(desktop_token=b"a" * 64)
    transport = ASGITransport(app=app)
    async with AsyncClient(headers={"X-4AP-Desktop": "a" * 64}, transport=transport, base_url=local_runtime.origin) as client:
        page = await client.get("/")
        assert page.status_code == 200
        assert "4AllPass" in page.text
        assert page.headers["x-frame-options"] == "DENY"
        assert page.headers["x-content-type-options"] == "nosniff"
        assert page.headers["referrer-policy"] == "no-referrer"
        csp = page.headers["content-security-policy"]
        assert "default-src 'self'" in csp
        assert "connect-src 'self' http://127.0.0.1:8788" in csp
        assert "http://127.0.0.1:*" not in csp
        assert "https:" not in csp.split("connect-src")[1].split(";")[0]

        sw = await client.get("/sw.js")
        assert sw.status_code == 200
        assert "no-store" in sw.headers["cache-control"]

        spa = await client.get("/vault")
        assert spa.status_code == 200
        assert "4AllPass" in spa.text

        asset = await client.get("/assets/app.js")
        assert asset.status_code == 200

        health = await client.get("/api/v1/health")
        assert health.status_code == 200
        body = health.json()
        assert body["profile"] == "local"
        assert body["database"] is True
        assert body["webauthn_rp_id"] == "127.0.0.1"
        assert "password" not in str(body).lower()
        assert "secret" not in str(body).lower()

        foreign = await client.get("/api/v1/health", headers={"Host": "evil.example"})
        assert foreign.status_code == 400


@pytest.mark.asyncio(loop_scope="session")
async def test_local_bootstrap_mints_session_without_register(local_runtime):
    await _create_schema()
    app = create_app(desktop_token=b"a" * 64)
    transport = ASGITransport(app=app)
    device = {"X-Device-Id": "dev_localappdevice000000001"}
    async with AsyncClient(headers={"X-4AP-Desktop": "a" * 64}, transport=transport, base_url=local_runtime.origin) as client:
        missing_device = await client.post("/api/v1/auth/local")
        assert missing_device.status_code == 400
        first = await client.post("/api/v1/auth/local", headers=device)
        assert first.status_code == 200, first.text
        body = first.json()
        assert body["email"] == "local@127.0.0.1"
        assert body["token"]
        assert "password" not in body
        second = await client.post("/api/v1/auth/local", headers=device)
        assert second.status_code == 200
        assert second.json()["accountId"] == body["accountId"]
        me = await client.get(
            "/api/v1/auth/me",
            headers={**device, "Authorization": f"Bearer {body['token']}"},
        )
        assert me.status_code == 200
        assert me.json()["email"] == "local@127.0.0.1"


@pytest.mark.asyncio(loop_scope="session")
async def test_local_status_reports_existing_vault_without_secrets(local_runtime):
    await _create_schema()
    app = create_app(desktop_token=b"a" * 64)
    transport = ASGITransport(app=app)
    async with AsyncClient(headers={"X-4AP-Desktop": "a" * 64}, transport=transport, base_url=local_runtime.origin) as client:
        empty = await client.get("/api/v1/local/status")
        assert empty.status_code == 200, empty.text
        body = empty.json()
        assert body["hasLocalVault"] is False
        assert body["localEntries"] == 0
        assert body["hasOtherAccounts"] is False
        assert body["localVaultId"] is None
        assert "password" not in str(body).lower()
        assert "secret" not in str(body).lower()
        assert "@" not in str(body)


@pytest.mark.asyncio(loop_scope="session")
async def test_local_broker_info_is_pairing_token_not_a_vault_secret(local_runtime):
    await _create_schema()
    app = create_app(desktop_token=b"a" * 64)
    transport = ASGITransport(app=app)
    device = {"X-Device-Id": "dev_localappdevice000000001"}
    async with AsyncClient(headers={"X-4AP-Desktop": "a" * 64}, transport=transport, base_url=local_runtime.origin) as client:
        denied = await client.get("/api/v1/local/broker", headers=device)
        assert denied.status_code == 401
        session = (
            await client.post("/api/v1/auth/local", headers=device)
        ).json()
        as_local = await client.get(
            "/api/v1/local/broker",
            headers={**device, "Authorization": f"Bearer {session['token']}"},
        )
        assert as_local.status_code == 404, as_local.text

        registered = await client.post(
            "/api/v1/auth/register",
            json={"email": "broker-owner@example.com", "password": "account-password-1234"},
            headers=device,
        )
        assert registered.status_code == 200, registered.text
        email_auth = {**device, "Authorization": f"Bearer {registered.json()['token']}"}
        throwaway = await client.get("/api/v1/local/broker", headers=email_auth)
        assert throwaway.status_code == 404, throwaway.text

        created = await client.post("/api/v1/vaults", headers=email_auth)
        assert created.status_code == 201, created.text
        empty = await client.get("/api/v1/local/broker", headers=email_auth)
        assert empty.status_code == 404, empty.text

        vault_id = created.json()["vaultId"]
        committed = await client.post(
            f"/api/v1/vaults/{vault_id}/snapshots",
            headers=email_auth,
            json={
                "revision": 1,
                "vaultKeyVersion": 1,
                "cryptoProtocolVersion": 1,
                "envelopes": [
                    {
                        "version": 1,
                        "type": "master",
                        "vaultKeyVersion": 1,
                        "encryption": "AES-256-GCM",
                        "nonce": "AAAAAAAAAAAAAAAA",
                        "ciphertext": "AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=",
                        "tag": "AgICAgICAgICAgICAgICAg==",
                        "kdf": {
                            "algorithm": "argon2id",
                            "version": 19,
                            "memory": 65536,
                            "iterations": 3,
                            "parallelism": 4,
                            "hashLen": 32,
                            "salt": "ABEiM0RVZneImaq7zN3u/w==",
                        },
                    }
                ],
                "entries": [],
            },
        )
        assert committed.status_code == 200, committed.text
        info = await client.get("/api/v1/local/broker", headers=email_auth)
        assert info.status_code == 200, info.text
        body = info.json()
        assert body["url"] == local_runtime.origin
        assert body["token"] == local_runtime.broker_token
        assert "password" not in body
        assert "ghp_" not in str(body)
        assert "@" not in str(body)


@pytest.mark.asyncio(loop_scope="session")
async def test_local_webview_caps_store_no_secrets(local_runtime):
    await _create_schema()
    app = create_app(desktop_token=b"a" * 64)
    transport = ASGITransport(app=app)
    async with AsyncClient(headers={"X-4AP-Desktop": "a" * 64}, transport=transport, base_url=local_runtime.origin) as client:
        missing = await client.get("/api/v1/local/webview-caps")
        assert missing.status_code == 404
        posted = await client.post(
            "/api/v1/local/webview-caps",
            json={
                "publicKeyCredential": True,
                "credentialsCreate": True,
                "platformAuthenticator": False,
                "prf": None,
            },
        )
        assert posted.status_code == 200, posted.text
        body = posted.json()
        assert body["publicKeyCredential"] is True
        assert body["prf"] is None
        assert "password" not in body
        got = await client.get("/api/v1/local/webview-caps")
        assert got.json()["credentialsCreate"] is True


@pytest.mark.asyncio(loop_scope="session")
async def test_adopt_local_vault_moves_owner_without_decrypt(local_runtime):
    from app.api.routes.auth import LOCAL_ACCOUNT_EMAIL
    from app.db.session import get_session_factory
    from app.models.entry import EncryptedEntry
    from app.models.snapshot import VaultSnapshot
    from app.models.user import User
    from app.models.vault import Vault

    await _create_schema()
    vault_id = ""
    async with get_session_factory()() as session:
        local = User(email=LOCAL_ACCOUNT_EMAIL)
        session.add(local)
        await session.flush()
        vault = Vault(owner_user_id=local.id, crypto_protocol_version=1)
        session.add(vault)
        await session.flush()
        snapshot = VaultSnapshot(
            vault_id=vault.id,
            revision=1,
            vault_key_version=1,
            crypto_protocol_version=1,
        )
        session.add(snapshot)
        await session.flush()
        session.add(
            EncryptedEntry(
                snapshot_id=snapshot.id,
                entry_id="entry-opaque",
                schema_version=1,
                crypto_version=1,
                nonce=b"\x00" * 12,
                ciphertext=b"\x01" * 32,
                tag=b"\x02" * 16,
            )
        )
        vault.active_snapshot_id = snapshot.id
        await session.commit()
        vault_id = str(vault.id)

    app = create_app(desktop_token=b"a" * 64)
    transport = ASGITransport(app=app)
    device = {"X-Device-Id": "dev_localappdevice000000001"}
    async with AsyncClient(headers={"X-4AP-Desktop": "a" * 64}, transport=transport, base_url=local_runtime.origin) as client:
        status = await client.get("/api/v1/local/status")
        assert status.status_code == 200, status.text
        body = status.json()
        assert body["hasLocalVault"] is True
        assert body["localEntries"] == 1
        assert body["localVaultId"] == vault_id
        assert "@" not in str(body)
        assert "password" not in str(body).lower()

        denied = await client.post("/api/v1/local/adopt-local-vault")
        assert denied.status_code == 401

        registered = await client.post(
            "/api/v1/auth/register",
            json={"email": "landjunge@icloud.com", "password": "account-password-1234"},
            headers=device,
        )
        assert registered.status_code == 200, registered.text
        token = registered.json()["token"]
        auth = {**device, "Authorization": f"Bearer {token}"}

        local_session = await client.post("/api/v1/auth/local", headers=device)
        assert local_session.status_code == 200
        as_local = await client.post(
            "/api/v1/local/adopt-local-vault",
            headers={**device, "Authorization": f"Bearer {local_session.json()['token']}"},
        )
        assert as_local.status_code == 400

        adopted = await client.post("/api/v1/local/adopt-local-vault", headers=auth)
        assert adopted.status_code == 200, adopted.text
        out = adopted.json()
        assert out["vaultId"] == vault_id
        assert out["entries"] == 1
        assert "password" not in str(out).lower()
        assert "@" not in str(out)

        listed = await client.get("/api/v1/vaults", headers=auth)
        assert listed.status_code == 200, listed.text
        ids = [row["vaultId"] for row in listed.json()]
        assert vault_id in ids

        after = (await client.get("/api/v1/local/status")).json()
        assert after["hasLocalVault"] is False
        assert after["localVaultId"] is None
        assert after["hasOtherAccounts"] is True


@pytest.mark.asyncio(loop_scope="session")
async def test_local_without_ui_build_is_503_not_a_token(tmp_path, monkeypatch):
    runtime = prepare_local_runtime(data_dir=tmp_path / "data", ui_dist=tmp_path / "no-dist")
    _activate(runtime, monkeypatch)
    await _create_schema()
    app = create_app(desktop_token=b"a" * 64)
    transport = ASGITransport(app=app)
    async with AsyncClient(headers={"X-4AP-Desktop": "a" * 64}, transport=transport, base_url="http://127.0.0.1:8788") as client:
        missing = await client.get("/")
        assert missing.status_code == 503
        assert "token" not in missing.text.lower()
        assert (await client.get("/health")).status_code == 200


@pytest.mark.asyncio(loop_scope="session")
async def test_adopt_local_vault_rejects_revoked_session_device(local_runtime):
    """Ownership transfer must not bypass the revoked-device write guard."""
    from datetime import datetime, timezone

    from app.api.routes.auth import LOCAL_ACCOUNT_EMAIL
    from app.db.session import get_session_factory
    from app.models.device import Device
    from app.models.user import User
    from app.models.vault import Vault

    await _create_schema()
    async with get_session_factory()() as session:
        local = User(email=LOCAL_ACCOUNT_EMAIL)
        session.add(local)
        await session.flush()
        vault = Vault(owner_user_id=local.id, crypto_protocol_version=1)
        session.add(vault)
        await session.flush()
        device_id = "dev_localappdevice000000002"
        session.add(
            Device(
                vault_id=vault.id,
                device_id=device_id,
                revoked_at=datetime.now(timezone.utc),
            )
        )
        await session.commit()
        vault_id = str(vault.id)
        local_id = local.id

    app = create_app(desktop_token=b"a" * 64)
    transport = ASGITransport(app=app)
    device = {"X-Device-Id": device_id}
    async with AsyncClient(headers={"X-4AP-Desktop": "a" * 64}, transport=transport, base_url=local_runtime.origin) as client:
        registered = await client.post(
            "/api/v1/auth/register",
            json={"email": "revoked-adopt@example.com", "password": "account-password-1234"},
            headers=device,
        )
        assert registered.status_code == 200, registered.text
        auth = {**device, "Authorization": f"Bearer {registered.json()['token']}"}
        denied = await client.post("/api/v1/local/adopt-local-vault", headers=auth)
        assert denied.status_code == 403, denied.text

    async with get_session_factory()() as session:
        import uuid as _uuid

        row = await session.get(Vault, _uuid.UUID(vault_id))
        assert row is not None
        assert row.owner_user_id == local_id


@pytest.mark.asyncio(loop_scope="session")
async def test_two_concurrent_adopters_never_take_a_vault_twice(local_runtime):
    """Barrier: only the adopter that still sees LOCAL ownership under lock wins."""
    from uuid import UUID

    from app.api.routes import local_meta
    from app.api.routes.auth import LOCAL_ACCOUNT_EMAIL
    from app.db.session import get_session_factory
    from app.models.user import User
    from app.models.vault import Vault

    await _create_schema()
    async with get_session_factory()() as session:
        local = User(email=LOCAL_ACCOUNT_EMAIL)
        session.add(local)
        await session.flush()
        vault = Vault(owner_user_id=local.id, crypto_protocol_version=1)
        session.add(vault)
        await session.commit()
        vault_id = str(vault.id)

    app = create_app(desktop_token=b"a" * 64)
    transport = ASGITransport(app=app)
    async with AsyncClient(headers={"X-4AP-Desktop": "a" * 64}, transport=transport, base_url=local_runtime.origin) as client:
        users = []
        for index, email in enumerate(("adopt-a@example.com", "adopt-b@example.com")):
            device = {"X-Device-Id": f"dev_adoptdevice000000{index:03d}"}
            registered = await client.post(
                "/api/v1/auth/register",
                json={"email": email, "password": "account-password-1234"},
                headers=device,
            )
            assert registered.status_code == 200, registered.text
            users.append({**device, "Authorization": f"Bearer {registered.json()['token']}"})

        original = local_meta.lock_vault_rows
        entered = asyncio.Event()
        release = asyncio.Event()
        calls = 0

        async def gated(db, vault_ids):
            nonlocal calls
            calls += 1
            if calls == 1:
                entered.set()
                await release.wait()
            return await original(db, vault_ids)

        local_meta.lock_vault_rows = gated
        try:
            first = asyncio.create_task(
                client.post("/api/v1/local/adopt-local-vault", headers=users[1])
            )
            await asyncio.wait_for(entered.wait(), 2)
            second = asyncio.create_task(
                client.post("/api/v1/local/adopt-local-vault", headers=users[0])
            )
            await asyncio.sleep(0.3)
            release.set()
            responses = await asyncio.gather(first, second)
        finally:
            local_meta.lock_vault_rows = original

        assert all(response.status_code in {200, 409} for response in responses)
        winners = [
            response
            for response in responses
            if response.status_code == 200 and response.json().get("vaultId")
        ]
        assert len(winners) == 1, [response.text for response in responses]
        winner_vault = winners[0].json()["vaultId"]
        assert winner_vault == vault_id

    async with get_session_factory()() as session:
        row = await session.get(Vault, UUID(vault_id))
        assert row is not None
        winner_index = responses.index(winners[0])
        expected_email = ("adopt-b@example.com", "adopt-a@example.com")[winner_index]
        owner = await session.get(User, row.owner_user_id)
        assert owner is not None and owner.email == expected_email


@pytest.mark.asyncio(loop_scope="session")
async def test_local_requires_launch_capability_even_for_authenticated_api(local_runtime):
    await _create_schema()
    for secret in (None, b"b" * 64):
        transport = ASGITransport(app=create_app(desktop_token=secret))
        async with AsyncClient(transport=transport, base_url=local_runtime.origin) as client:
            for headers in ({}, {"X-4AP-Desktop": "a" * 64}):
                for method, route in [
                    ("POST", "auth/local"), ("GET", "local/status"), ("POST", "local/adopt-local-vault"),
                    ("GET", "vaults"), ("GET", "local/broker"), ("POST", "auth/register"),
                ]:
                    result = await client.request(method, "/api/v1/" + route, headers=headers)
                    assert result.status_code == 403
            if secret:
                result = await client.get("/api/v1/vaults", headers={"X-4AP-Desktop": secret.decode()})
                assert result.status_code == 401
                result = await client.get("/api/v1/local/status", headers={"X-4AP-Desktop": secret.decode()})
                assert result.status_code == 200


@pytest.mark.skipif(__import__("os").name != "posix", reason="POSIX mode contract")
def test_private_secret_is_exclusive_and_rejects_unsafe_existing_paths(tmp_path):
    import os
    from app.local import _read_or_create_secret

    path = tmp_path / "secret"
    original = _read_or_create_secret(path)
    assert path.stat().st_mode & 0o777 == 0o600
    assert _read_or_create_secret(path) == original
    alias = tmp_path / "alias"
    alias.symlink_to(path)
    with pytest.raises(PermissionError):
        _read_or_create_secret(alias)
    path.chmod(0o644)
    with pytest.raises(PermissionError):
        _read_or_create_secret(path)
    path.chmod(0o600)
    os.link(path, tmp_path / "other")
    with pytest.raises(PermissionError):
        _read_or_create_secret(path)
    assert path.read_text().strip() == original
    empty = tmp_path / "empty"
    empty.touch(mode=0o600)
    with pytest.raises(ValueError):
        _read_or_create_secret(empty)


@pytest.mark.asyncio
async def test_password_work_runs_off_loop_with_shared_bound():
    import threading
    import time
    from app.api.routes.auth import password_work

    loop_thread = threading.get_ident()
    lock = threading.Lock()
    active = peak = 0

    def fixture():
        nonlocal active, peak
        assert threading.get_ident() != loop_thread
        with lock:
            active += 1
            peak = max(active, peak)
        time.sleep(0.02)
        with lock:
            active -= 1
        return True

    assert all(await asyncio.gather(*(password_work(fixture) for _ in range(6))))
    assert 1 <= peak <= 2
