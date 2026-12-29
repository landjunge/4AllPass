from uuid import UUID

import pytest
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.api.routes import trash
from app.models.entry import EncryptedEntry
from app.models.key_envelope import KeyEnvelope
from app.models.snapshot import VaultSnapshot
from app.models.vault import Vault, VaultTrash
from tests.security.helpers import PASSWORD, _auth, _commit, _entry, _sealed_manifest, _signup, _vault

pytestmark = pytest.mark.asyncio(loop_scope="session")


@pytest.mark.parametrize("manual", [False, True])
async def test_trash_scope_stale_ticket_deadline_and_history(client, monkeypatch, engine, manual):
    clock = 1_800_000_000_000
    monkeypatch.setattr(trash, "now_ms", lambda: clock)
    _, owner = await _signup(client)
    _, foreign = await _signup(client)
    vid = await _vault(client, owner)
    sibling = await _vault(client, owner)
    active = "/api/v1/vaults/" + vid
    root = "/api/v1/vault-trash"
    base = root + "/" + vid
    auth = _auth(owner)
    for vault_id in [vid, sibling]:
        for n in (1, 2):
            assert (await _commit(client, owner, vault_id, revision=n, entries=[_entry()],
                                  sealedManifest=_sealed_manifest())).status_code == 200
    before = (await client.get(active + "/snapshot", headers=auth)).json()
    form = {"accountPassword": PASSWORD, "revision": 2}
    assert (await client.post(base + "/move", headers=_auth(foreign), json=form)).status_code == 404
    for extra, code in [({"revision": 1}, 409), ({"accountPassword": "wrong"}, 403)]:
        assert (await client.post(base + "/move", headers=auth, json=form | extra)).status_code == code
    moved = await client.post(base + "/move", headers=auth, json=form)
    assert moved.status_code == 200, moved.text
    row = moved.json()
    assert row["expiresAt"] - clock == 14 * 86400 * 1000
    assert (await client.get(root, headers=_auth(foreign))).json() == []
    assert (await client.get(root, headers=auth)).json() == [row]
    assert [v["vaultId"] for v in (await client.get("/api/v1/vaults", headers=auth)).json()] == [sibling]
    for path in ["", "/snapshot", "/devices", "/revisions", "/revisions/1"]:
        assert (await client.get(active + path, headers=auth)).status_code == 404
    assert (await _commit(client, owner, vid, revision=3, sealedManifest=_sealed_manifest())).status_code == 404
    action = {"accountPassword": PASSWORD, "action": "restore", "ticket": row["ticket"]}
    assert (await client.post(base + "/decide", headers=_auth(foreign), json=action)).status_code == 404
    clock = row["expiresAt"] - 1
    assert (await client.post(base + "/decide", headers=auth, json=action)).status_code == 200
    assert (await client.get(active + "/snapshot", headers=auth)).json() == before
    again = (await client.post(base + "/move", headers=auth, json=form)).json()
    assert again["ticket"] != row["ticket"]
    assert (await client.post(base + "/decide", headers=auth, json=action)).status_code == 404
    action["ticket"] = again["ticket"]
    async with AsyncSession(engine) as initial:
        ids = list(await initial.scalars(select(VaultSnapshot.id).where(VaultSnapshot.vault_id == UUID(vid))))
        assert len(ids) == 2
        for model in (EncryptedEntry, KeyEnvelope):
            assert await initial.scalar(select(model.id).where(model.snapshot_id.in_(ids))) is not None
    if manual:
        action["action"] = "purge"
        result = await client.post(base + "/decide", headers=auth, json=action)
        assert result.json() == {"state": "database_removed", "externalCopiesVerified": False,
                                 "vaultId": vid, "ticket": again["ticket"]}
    else:
        clock = again["expiresAt"]
        assert (await client.post(base + "/decide", headers=auth, json=action)).status_code == 410
    async with AsyncSession(engine) as db_session:
        if not manual:
            assert len(ids) == 2
            assert await trash.sweep(db_session) == 1
        assert await trash.sweep(db_session) == 0
        assert await db_session.get(Vault, UUID(vid)) is None
        assert await db_session.get(VaultTrash, UUID(vid)) is None
        assert await db_session.scalar(select(VaultSnapshot.id).where(VaultSnapshot.vault_id == UUID(vid))) is None
        for model in (EncryptedEntry, KeyEnvelope):
            assert await db_session.scalar(select(model.id).where(model.snapshot_id.in_(ids))) is None
        assert len(list(await db_session.scalars(select(VaultSnapshot.id).where(
            VaultSnapshot.vault_id == UUID(sibling))))) == 2


@pytest.mark.parametrize("automatic", [False, True])
async def test_entry_purge_preserves_other_versions_and_rejects_stale_requests(client, automatic, monkeypatch):
    from app.services import snapshots
    clock = 1_800_000_000_000
    monkeypatch.setattr(snapshots, "now_ms", lambda: clock)
    monkeypatch.setattr(trash, "now_ms", lambda: clock)
    _, owner = await _signup(client)
    _, other = await _signup(client)
    vid = await _vault(client, owner)
    url = "/api/v1/vault-trash/" + vid + "/entries"
    vault = "/api/v1/vaults/" + vid
    auth = _auth(owner)
    history = []
    for revision in (1, 2):
        kept = dict(_entry("keep"), schemaVersion=revision)
        response = await _commit(client, owner, vid, revision=revision, entries=[_entry("remove"), kept], trashedEntryIds=["remove"],
                                 sealedManifest=_sealed_manifest())
        assert response.status_code == 200
        history.append(response.json())
    head = {k: v for k, v in history[-1].items() if k != "vaultId"}
    head.update(revision=3, expectedRevision=2, entries=[kept])
    plans = [{"revision": n, "original": _sealed_manifest(),
              "replacement": dict(_sealed_manifest(), nonce="AQEBAQEBAQEBAQEB")} for n in (1, 2)]
    form = {"head": head, "ids": ["remove"], "accountPassword": PASSWORD, "replacements": plans}
    assert (await client.post(url, headers=_auth(other), json=form)).status_code == 404
    for change in ({"ids": ["keep"]}, {"replacements": plans[:1]}, {"head": dict(head, entries=[])},
                   {"replacements": [plans[0], dict(plans[1], original=plans[0]["replacement"])]}):
        assert (await client.post(url, headers=auth, json=form | change)).status_code == 409
        assert (await client.get(vault + "/snapshot", headers=auth)).json() == history[-1]
    assert (await client.post(url, headers=auth, json=form | {"automatic": True})).status_code == 409
    if automatic:
        clock += 14 * 86400000
        form["automatic"] = True
    result = await client.post(url, headers=auth, json=form)
    assert result.status_code == 200, result.text
    for index, previous in enumerate(history, start=1):
        after = (await client.get(vault + "/revisions/" + str(index), headers=auth)).json()
        assert after["entries"] == [x for x in previous["entries"] if x["id"] == "keep"]
        assert after["envelopes"] == previous["envelopes"]
        assert after["sealedManifest"] == plans[0]["replacement"]
    assert (await client.post(url, headers=auth, json=form)).status_code == 409
    assert (await _commit(client, owner, vid, revision=4, entries=[_entry("remove")],
                          sealedManifest=_sealed_manifest())).status_code == 409


async def test_empty_validates_entire_selection_and_retains_owner_only_blocks(client):
    _, owner = await _signup(client)
    _, stranger = await _signup(client)
    auth = _auth(owner)
    root = "/api/v1/vault-trash"
    rows = []
    for _ in range(3):
        vid = await _vault(client, owner)
        assert (await _commit(client, owner, vid, revision=1, sealedManifest=_sealed_manifest())).status_code == 200
        row = (await client.post(f"{root}/{vid}/move", headers=auth,
                                 json={"accountPassword": PASSWORD, "revision": 1})).json()
        rows.append({"vaultId": vid, "ticket": row["ticket"]})
    rows.sort(key=lambda item: item["vaultId"])
    form = {"accountPassword": PASSWORD, "items": [rows[0], dict(rows[1], ticket=rows[2]["ticket"])]}
    assert (await client.post(root + "/empty", headers=auth, json=form)).status_code == 404
    assert len((await client.get(root, headers=auth)).json()) == 3
    form["items"] = rows[:2]
    response = await client.post(root + "/empty", headers=auth, json=form)
    assert response.status_code == 200 and not response.json()["externalCopiesVerified"]
    assert [v["vaultId"] for v in (await client.get(root, headers=auth)).json()] == [rows[2]["vaultId"]]
    result = (await client.get(root + "/restrictions", headers=auth)).json()
    assert sorted(result["removedVaults"], key=lambda row: row["vaultId"]) == rows[:2]
    assert sorted(result["vaults"]) == [r["vaultId"] for r in rows]
    assert (await client.get(root + "/restrictions", headers=_auth(stranger))).json() == {"vaults": [], "removedVaults": [], "entries": []}


async def test_production_registration_is_explicit_and_confirmation_not_reflected(client, monkeypatch):
    from app.core.config import get_settings
    from app.main import create_app

    settings = get_settings()
    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(settings, "registration_enabled", None)
    monkeypatch.setattr(settings, "session_secret", "test-only" * 8)
    assert create_app().openapi_url is None
    auth = {"X-Device-Id": "dev_registration_0000000000"}
    data = {"email": "new-fixture@example.org", "password": PASSWORD}
    assert (await client.post("/api/v1/auth/register", headers=auth, json=data)).status_code == 403
    monkeypatch.setattr(settings, "registration_enabled", True)
    created = await client.post("/api/v1/auth/register", headers=auth, json=data)
    assert created.status_code in {200, 201}
    auth["Authorization"] = "Bearer " + created.json()["token"]
    invalid = await client.post("/api/v1/vault-trash/empty", headers=auth,
                                json={"items": [], "accountPassword": "fixture-marker" * 30})
    assert invalid.status_code == 422 and "fixture-marker" not in invalid.text


async def test_entry_deadline_survives_recovery_and_resave(client, monkeypatch):
    from app.services import snapshots
    clock = 1_800_000_000_000
    monkeypatch.setattr(snapshots, "now_ms", lambda: clock)
    _, owner = await _signup(client)
    vid = await _vault(client, owner)

    async def publish(n, **fields):
        return await _commit(client, owner, vid, revision=n, entries=[_entry("keep"), _entry("drop")],
                             sealedManifest=_sealed_manifest(), **fields)

    assert (await publish(1)).status_code == 200
    assert (await publish(2, trashedEntryIds=["drop"])).status_code == 200
    assert (await publish(3)).status_code == 409
    clock += 14 * 86400000 - 1
    assert (await publish(3, restoredEntryId="drop")).status_code == 200
    assert (await publish(4, trashedEntryIds=["drop"])).status_code == 200
    clock += 14 * 86400000 - 1
    assert (await publish(5, trashedEntryIds=["drop"])).status_code == 200
    clock += 1
    assert (await publish(6, restoredEntryId="drop")).status_code == 410
    assert (await publish(6)).status_code == 409
    assert (await publish(6, trashedEntryIds=["drop"])).status_code == 200
