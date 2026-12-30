from uuid import UUID

import pytest
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.api.routes import trash
from app.models.entry import EncryptedEntry
from app.models.key_envelope import KeyEnvelope
from app.models.snapshot import VaultSnapshot
from app.models.vault import Vault, VaultTrash
from tests.security.helpers import PASSWORD, _auth, _commit, _entry, _master_envelope, _sealed_manifest, _signup, _vault

pytestmark = pytest.mark.asyncio(loop_scope="session")


def proposal(n, entries, ids, *, carry=False):
    changed = dict(_sealed_manifest(), nonce="AQEBAQEBAQEBAQEB")
    return dict(revision=n, expectedRevision=n-1, cryptoProtocolVersion=1, vaultKeyVersion=1,
                entries=entries, envelopes=[_master_envelope()], sealedManifest=_sealed_manifest(),
                trashedEntryIds=ids, carryExpiry=carry, expirySteps=[dict(
                    ids=ids, successor=dict(_sealed_manifest(), nonce="AgICAgICAgICAgIC"),
                    replacements=[dict(revision=i, original=_sealed_manifest(), replacement=changed)
                                  for i in range(n if carry else 1, n+1)])])


async def arm(client, owner, vid, head, password=PASSWORD):
    return await client.post(f"/api/v1/vault-trash/{vid}/arm", headers=_auth(owner),
                             json={"accountPassword": password, "head": head})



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
        head = proposal(revision, [_entry("remove"), kept], ["remove"], carry=revision > 1)
        response = (await arm(client, owner, vid, head) if revision == 1
                    else await _commit(client, owner, vid, **head))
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
        if fields.get("trashedEntryIds"):
            head = proposal(n, [_entry("keep"), _entry("drop")], ["drop"], carry=n >= 5)
            if n < 5:
                return await arm(client, owner, vid, head)
            return await _commit(client, owner, vid, **head)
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
    assert (await publish(6, trashedEntryIds=["drop"])).status_code == 410


async def test_sealed_schedule_survives_restart_and_rotation(client, engine, monkeypatch):
    from app.services import snapshots
    # The session-scoped database can contain other owners' still-pending trash.
    clock = 1_700_000_000_000
    monkeypatch.setattr(snapshots, "now_ms", lambda: clock)
    monkeypatch.setattr(trash, "now_ms", lambda: clock)
    _, owner = await _signup(client)
    _, other = await _signup(client)
    vid = await _vault(client, owner)
    url = "/api/v1/vaults/" + vid
    action = "/api/v1/vault-trash/" + vid
    entries = [_entry("keep"), _entry("drop")]
    assert (await _commit(client, owner, vid, entries=entries, sealedManifest=_sealed_manifest())).status_code == 200
    head = proposal(2, entries, ["drop"])
    assert (await _commit(client, owner, vid, **head)).status_code == 409
    assert (await arm(client, owner, vid, head, "wrong")).status_code == 403
    assert (await arm(client, other, vid, head)).status_code == 404
    assert (await arm(client, owner, vid, dict(head, expirySteps=[]))).status_code == 409
    broken = proposal(2, entries, ["drop"])
    broken["expirySteps"][0]["replacements"].pop()
    assert (await arm(client, owner, vid, broken)).status_code == 409
    assert (await arm(client, owner, vid, head)).status_code == 200
    assert (await client.get(action + "/deadlines", headers=_auth(other))).status_code == 404
    assert (await client.get(action + "/deadlines", headers=_auth(owner))).json()["batches"] == [["drop"]]
    third = proposal(3, [dict(e, vaultKeyVersion=2) for e in entries], ["drop"], carry=True)
    third.update(vaultKeyVersion=2, envelopes=[dict(_master_envelope(), vaultKeyVersion=2)])
    assert (await _commit(client, owner, vid, **third)).status_code == 200
    clock += 14 * 86400000 - 1
    async with AsyncSession(engine) as db, db.begin():
        assert await trash.sweep(db) == 0
    assert (await client.get(url+"/snapshot", headers=_auth(owner))).status_code == 200
    from app.api.routes import vaults
    original = vaults.snapshot_to_wire

    def expire_during_response(*args):
        nonlocal clock
        result = original(*args)
        clock += 1
        return result

    with monkeypatch.context() as context:
        context.setattr(vaults, "snapshot_to_wire", expire_during_response)
        assert (await client.get(url+"/snapshot", headers=_auth(owner))).status_code == 503
    for path in ("/snapshot", "/revisions/1"):
        response = await client.get(url+path, headers=_auth(owner))
        assert response.status_code == 503 and "entries" not in response.json()
    async with AsyncSession(engine) as db, db.begin():
        assert await trash.sweep(db) == 1
    async with AsyncSession(engine) as db, db.begin():
        assert await trash.sweep(db) == 0
    for i in range(1, 5):
        row = (await client.get(f"{url}/revisions/{i}", headers=_auth(owner))).json()
        assert row["entries"] == [dict(entries[0], vaultKeyVersion=1 if i < 3 else 2)]
    assert (await client.get(action + "/deadlines", headers=_auth(owner))).json()["pending"] == []
    assert (await client.get(url + "/snapshot", headers=_auth(owner))).json()["revision"] == 4


@pytest.mark.parametrize("restore_last", [False, True])
async def test_two_deadlines_isolate_versions_and_whole_vault_restore(client, engine, monkeypatch, restore_last):
    from app.services import snapshots
    clock = 1_600_000_000_000
    monkeypatch.setattr(snapshots, "now_ms", lambda: clock)
    monkeypatch.setattr(trash, "now_ms", lambda: clock)
    _, owner = await _signup(client)
    vid = await _vault(client, owner)
    url = "/api/v1/vaults/" + vid
    action = "/api/v1/vault-trash/" + vid
    entries = [_entry("first"), _entry("second"), _entry("keep")]
    assert (await arm(client, owner, vid, proposal(1, entries, ["first"]))).status_code == 200
    clock += 9000
    head = proposal(2, entries, ["first"])
    step = head["expirySteps"][0]
    later = dict(_sealed_manifest(), nonce="AwMDAwMDAwMDAwMD")
    head["expirySteps"].append(dict(
        ids=["second"], successor=dict(_sealed_manifest(), nonce="BAQEBAQEBAQEBAQE"),
        replacements=[dict(revision=i, original=step["replacements"][0]["replacement"]
                           if i < 3 else step["successor"], replacement=later) for i in [1, 2, 3]]
    ))
    head["trashedEntryIds"] = ["first", "second"]
    assert (await arm(client, owner, vid, head)).status_code == 200
    if restore_last:
        repaired = proposal(3, entries, ["first"], carry=True)
        repaired.update(restoredEntryId="second")
        assert (await _commit(client, owner, vid, **repaired)).status_code == 200
        assert (await client.get(action+"/deadlines", headers=_auth(owner))).json()["batches"] == [["first"]]
        clock += 14*86400000
        async with AsyncSession(engine) as db, db.begin():
            await trash.sweep(db)
        for i in range(1, 5):
            row = (await client.get(f"{url}/revisions/{i}", headers=_auth(owner))).json()
            assert {e["id"] for e in row["entries"]} == {"second","keep"}
        return
    row = (await client.post(action+"/move", headers=_auth(owner),
                             json=dict(revision=2, accountPassword=PASSWORD))).json()
    clock += 14*86400000 - 9000
    async with AsyncSession(engine) as db, db.begin():
        assert await trash.sweep(db) == 1
    assert (await client.post(action+"/decide", headers=_auth(owner),
            json=dict(ticket=row["ticket"], action="restore", accountPassword=PASSWORD))).status_code == 200
    assert {e["id"] for e in (await client.get(url+"/snapshot", headers=_auth(owner))).json()["entries"]} == {"second","keep"}
    clock += 9000
    async with AsyncSession(engine) as db, db.begin():
        assert await trash.sweep(db) == 1
    for i in (1, 2, 3, 4):
        result = (await client.get(url+"/revisions/"+str(i), headers=_auth(owner))).json()
        assert result["entries"] == [entries[-1]]


async def test_bad_schedule_does_not_block_independent_cleanup(client, engine, monkeypatch):
    from app.models.vault import ExpiryQueue
    from app.services import snapshots
    clock = 1_500_000_000_000
    monkeypatch.setattr(snapshots, "now_ms", lambda: clock)
    monkeypatch.setattr(trash, "now_ms", lambda: clock)
    _, owner = await _signup(client)
    a, b = [await _vault(client, owner) for _ in range(2)]
    for vid in (a, b):
        plan = proposal(1, [_entry("keep"), _entry("drop")], ["drop"])
        assert (await arm(client, owner, vid, plan)).status_code == 200
    async with AsyncSession(engine) as db, db.begin():
        broken = await db.get(ExpiryQueue, UUID(a))
        steps, broken.steps = broken.steps, []
    clock += 14*86400000
    async with AsyncSession(engine) as db, db.begin():
        assert await trash.sweep(db) == 1
    async with AsyncSession(engine) as db, db.begin():
        assert not await db.get(ExpiryQueue, UUID(b))
        failed = await db.get(ExpiryQueue, UUID(a))
        assert failed.due == clock and failed.retry_after > clock
        failed.steps = steps
    async with AsyncSession(engine) as db, db.begin():
        assert await trash.sweep(db) == 0
    clock += 300000
    async with AsyncSession(engine) as db, db.begin():
        assert await trash.sweep(db) == 1


async def test_offline_restore_guard_refuses_pre_deletion_copy(client, engine, monkeypatch):
    from app.services import snapshots
    from restore_guard import fingerprint, verify
    clock = 1_400_000_000_000
    monkeypatch.setattr(snapshots, "now_ms", lambda: clock)
    monkeypatch.setattr(trash, "now_ms", lambda: clock)
    _, owner = await _signup(client)
    vid = await _vault(client, owner)
    plan = proposal(1, [_entry("keep"), _entry("drop")], ["drop"])
    assert (await arm(client, owner, vid, plan)).status_code == 200
    async with engine.connect() as conn:
        old = await fingerprint(conn)
        await verify(conn, old, lambda: clock)
        with pytest.raises(ValueError):
            await verify(conn, "", lambda: clock)
        import restore_guard

        async def scan_while_expiring(connection):
            nonlocal clock
            result = await fingerprint(connection)
            clock += 14*86400000
            return result

        with monkeypatch.context() as context:
            context.setattr(restore_guard, "fingerprint", scan_while_expiring)
            with pytest.raises(ValueError, match="expired data"):
                await verify(conn, old, lambda: clock)
    async with AsyncSession(engine) as db, db.begin():
        assert await trash.sweep(db) == 1
    async with engine.connect() as conn:
        current = await fingerprint(conn)
        assert current != old
        await verify(conn, current, lambda: clock)
        with pytest.raises(ValueError):
            await verify(conn, old, lambda: clock)


async def test_expiry_after_interrupted_metadata_revoke(client, engine, monkeypatch):
    from app.services import snapshots
    from tests.security.helpers import DEVICE_A, _cred_b64, _device_envelope, _dke_path

    clock = 1_640_000_000_000
    monkeypatch.setattr(snapshots, "now_ms", lambda: clock)
    monkeypatch.setattr(trash, "now_ms", lambda: clock)
    email, owner = await _signup(client)
    vid = await _vault(client, owner)
    url = "/api/v1/vaults/" + vid
    headers = _auth(owner)
    entries = [_entry("keep"), _entry("drop")]
    envelopes = [_master_envelope(), _device_envelope(DEVICE_A)]
    assert (await _commit(client, owner, vid, entries=entries, envelopes=envelopes,
                          sealedManifest=_sealed_manifest())).status_code == 200
    registered = await client.post(url + "/devices", headers=headers,
                                   json={"deviceId": DEVICE_A, "label": "Phone"})
    assert registered.status_code == 200
    login = await client.post("/api/v1/auth/login", headers={"X-Device-Id": DEVICE_A},
                              json={"email": email, "password": PASSWORD})
    assert login.status_code == 200
    phone = {**_auth(login.json()["token"]), "X-Device-Id": DEVICE_A}
    assert (await client.get(url + "/snapshot", headers=phone)).status_code == 200
    head = dict(proposal(2, entries, ["drop"]), envelopes=envelopes)
    assert (await arm(client, owner, vid, head)).status_code == 200
    before = (await client.get(url + "/snapshot", headers=headers)).json()
    revoked = await client.delete(url + "/devices/" + DEVICE_A, headers=headers)
    assert revoked.status_code == 200 and revoked.json()["revokedAt"] is not None

    # An interrupted client never commits the envelope removal. Neither a
    # normal writer nor a password-confirmed trash request can reattach it.
    replay = dict(proposal(3, entries, ["drop"]), envelopes=envelopes)
    for result in (await _commit(client, owner, vid, **replay), await arm(client, owner, vid, replay)):
        assert result.status_code == 422 and "revoked device" in result.text
    step = head["expirySteps"][0]
    manual = {k: v for k, v in before.items() if k != "vaultId"}
    manual.update(revision=3, expectedRevision=2, entries=entries[:1], sealedManifest=step["successor"])
    denied = await client.post(f"/api/v1/vault-trash/{vid}/entries", headers=headers, json={
        "accountPassword": PASSWORD, "ids": step["ids"], "head": manual, "replacements": step["replacements"],
    })
    assert denied.status_code == 422 and "revoked device" in denied.text
    clock += 14 * 86400000

    # Even the worker must fail closed on an altered device envelope.
    from app.services import expiry

    async def tamper(db, vault, payload, **kwargs):
        device = next(env for env in payload.envelopes if env.type == "device")
        device.ciphertext = _master_envelope()["ciphertext"]
        return await snapshots.commit_snapshot(db, vault, payload, **kwargs)

    with monkeypatch.context() as context:
        context.setattr(expiry, "commit_snapshot", tamper)
        async with AsyncSession(engine) as db, db.begin():
            assert await trash.sweep(db) == 0
    assert (await client.get(url + "/snapshot", headers=headers)).status_code == 503
    clock += 300000  # retry interval after a failed transaction
    async with AsyncSession(engine) as db, db.begin():
        assert await trash.sweep(db) == 1
    async with AsyncSession(engine) as db, db.begin():
        assert await trash.sweep(db) == 0
    for path in ("/snapshot", "/revisions/1", "/revisions/2", "/revisions/3"):
        response = await client.get(url + path, headers=headers)
        assert response.status_code == 200 and response.json()["entries"] == entries[:1]
        assert (await client.get(url + path, headers=phone)).status_code == 401
    result = (await client.get(url + "/snapshot", headers=headers)).json()
    assert result["revision"] == 3 and result["sealedManifest"] == head["expirySteps"][0]["successor"]
    # The presealed manifest covers the exact envelope set. The separate
    # device-key endpoint must remain blocked even after the clock advances.
    assert {e["type"]: e for e in result["envelopes"]} == {e["type"]: e for e in before["envelopes"]}
    blocked = await client.get(_dke_path(vid, DEVICE_A, _cred_b64(), 3), headers=headers)
    assert blocked.status_code == 409 and "revoked" in blocked.text
    fourth = dict(revision=4, entries=entries[:1], sealedManifest=_sealed_manifest())
    assert (await _commit(client, owner, vid, **fourth, envelopes=envelopes)).status_code == 422
    assert (await _commit(client, owner, vid, **fourth, envelopes=envelopes[:1])).status_code == 200
