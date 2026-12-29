"""Fresh signing key, synthetic worker, no provider and no real machine enrollment."""
import hashlib
import json
import os
from dataclasses import asdict, replace

import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from protected_executor import installed_issuer, worker_handoff as handoff
from protected_executor.cap1 import CapabilityClaims
from protected_executor.contracts import Rejected
from protected_executor.tests.test_installed_issuer import canonical, descriptor, packet


@pytest.fixture
def admission(tmp_path, monkeypatch):
    home = tmp_path.resolve()
    monkeypatch.setenv("HOME", str(home))
    inbox = home / ".local/share/kiros/cli-gate/worker-requests"
    inbox.mkdir(parents=True, mode=0o700)
    inbox.parent.chmod(0o700)
    signing = Ed25519PrivateKey.generate()
    directory = os.open(home, os.O_DIRECTORY)
    try:
        installed_issuer._enroll(directory, os.getuid(), *descriptor(signing, "test"))
        monkeypatch.setattr(installed_issuer, "installed_verifier", lambda consume:
                            installed_issuer._verifier(directory, os.getuid(), consume))

        def issue(attempt="test-1", **changes):
            decision = packet(signing, "test", attempt)
            req = decision["request"]
            req.update(model="particle-ai/particle-1:free", max_output_tokens=128)
            req.update(changes)
            claims = replace(CapabilityClaims(**decision["claims"]),
                             request_hash=hashlib.sha256(canonical(req)).hexdigest())
            decision.update(claims=asdict(claims),
                            signature=signing.sign(claims.signing_bytes()).hex())
            return canonical(decision)
        yield issue, inbox
    finally:
        os.close(directory)


def test_two_checks_one_offer(admission):
    issue, inbox = admission
    raw = issue()
    rid = handoff.submit(raw)["request_id"]
    with pytest.raises(Rejected):
        handoff.submit(raw)
    folder, request, proof = handoff.review(rid)
    assert folder.parent == inbox and request["prompt"] == "synthetic"
    assert proof["task"] == "task-1" and proof["principal"] == "local"
    assert not (folder / "started.json").exists()
    with pytest.raises(Rejected):
        handoff.review(rid)


def test_substitution_after_authentication(admission):
    issue, inbox = admission
    rid = handoff.submit(issue())["request_id"]
    path = inbox / rid / "decision.json"
    changed = json.loads(path.read_bytes())
    changed["request"]["prompt"] = "changed"
    path.write_text(json.dumps(changed))
    with pytest.raises(Rejected):
        handoff.review(rid)
    path.write_bytes(issue("other-attempt"))
    with pytest.raises(ValueError):
        handoff.review(rid)


@pytest.mark.parametrize("changes", [{"worker_scope": {}}, {"model":"paid"}, {"max_output_tokens":127},
                                     {"prompt":" "}, {"max_input_bytes":1}])
def test_signed_scope_cannot_expand(admission, changes):
    issue, _ = admission
    with pytest.raises((Rejected, ValueError)):
        handoff.submit(issue(**changes))


def test_deadline_and_duplicate_fields(admission, monkeypatch):
    issue, _ = admission
    raw = issue()
    with pytest.raises(ValueError):
        handoff.submit(b'{"request":{},' + raw[1:])
    rid = handoff.submit(raw)["request_id"]
    _, _, proof = handoff.review(rid)
    monkeypatch.setattr(handoff.time, "time", lambda: proof["expires"])
    with pytest.raises(ValueError):
        handoff.current(proof)


def test_signed_worker_tollgate_receipt(admission, monkeypatch):
    """The synthetic installation uses the real accounting and workflow code."""
    from contextlib import closing
    from protected_executor import kiros_cli_gate as gate
    pytest.importorskip("tollgate.workflow_control")
    from tollgate.accounting import accounts, db
    from tollgate.workflow_control import WorkflowControl, WorkflowScope

    issue, inbox = admission
    root = inbox.parent
    (root / "tollgate-src").mkdir(mode=0o700)
    ref = "4allpass:" + "d" * 64
    with closing(db.connect()) as conn:
        accounts.add_account(conn, "fixture", "openrouter", "api", credential_ref=ref)
    ctrl = WorkflowControl()
    scope = WorkflowScope(gate.PROJECT, "worker-flow")
    journal = ctrl.configure_project_budget(gate.PROJECT, 500)
    ctrl.configure_budget(scope, "worker-actor", gate.CONSUMER, 500)
    gate._write_once(root / "profile.json", dict(
        version=gate.VERSION, account_id="fixture", project_journal_id=journal))
    signed = dict(project_id=gate.PROJECT, workflow_id="worker-flow", actor_id="worker-actor",
                  account_id="fixture", consumer_id=gate.CONSUMER)
    rid = handoff.submit(issue(worker_scope=signed))["request_id"]
    query = dict(request_id=rid, task_id="task-1", attempt_id="test-1")
    assert handoff.status(query) == {"state":"awaiting_owner_review"}
    for field in ("task_id","attempt_id"):
        with pytest.raises(ValueError):
            handoff.status(dict(query, **{field:"other"}))
    model = "particle-ai/particle-1:free"
    req = dict(id=rid, version=gate.VERSION, prompt="synthetic", model=model)
    lane = dict(task_id="task-1", actor="worker-actor", workflow="worker-flow",
                principal="local", agent="test", model=model, body_hash=gate.digest(gate.body_of(req)))
    gate._write_once(handoff._task_file(inbox / rid, "task-1", ".json"), lane)
    identity, quote, _ = gate.reviewed_request(req, gate.digest({"request":req,"account":ref}), "fixture", ref)
    for wrong in [None] + [dict(signed, **{k:"other"}) for k in signed]:
        with pytest.raises(ValueError):
            handoff.worker_identity(inbox / rid, identity, dict(task="task-1", principal="local",
                                    agent="test", worker_scope=wrong), req, quote)
    events = []
    monkeypatch.setattr(gate, "_emit", events.append)
    monkeypatch.setattr("signal.alarm", lambda _: None)
    original_mask = os.umask(0o077)

    def receive(_):
        if not events:
            return {"account": ref, "request_id": rid}
        if len(events) == 1:
            assert events[0]["worker"]["task"] == "task-1"
            return {"confirm": events[0]["binding"]}
        assert handoff.status(query) == {"state":"outcome_unconfirmed"}
        assert events[1]["dispatch"] == gate.body_of(events[0]["request"])
        model = events[1]["dispatch"]["model"]
        return dict(id="gen-fixture", generation="gen-fixture", model=model,
                    resolved=model, answer="OK", total_cost=0, cost=0)

    publish = os.link

    def observe_publication(source, target):
        if target.name == "started.json":
            assert handoff.status(query)["state"] == "outcome_unconfirmed"
        if target.name == "receipt.json":
            assert not target.exists()
            assert gate._read(target.parent / os.path.basename(source))["answer"] == "OK"
            assert handoff.status(query)["state"] == "outcome_unconfirmed"
        publish(source, target)

    monkeypatch.setattr(os, "link", observe_publication)
    monkeypatch.setattr(gate, "_line", receive)
    original_path = list(os.sys.path)
    try:
        gate.main(worker=True)
    finally:
        os.sys.path[:] = original_path
        os.umask(original_mask)
    assert events[-1] == {"request_id": rid, "state": "settled"}
    assert gate._read(inbox / rid / "receipt.json")["answer"] == "OK"
    with pytest.raises(ValueError):
        handoff.review(rid)

    confirmed = handoff.status(query)
    assert confirmed["answer"] == "OK"
    assert confirmed["actor_id"] == "worker-actor" and confirmed["account_id"] == "fixture"
    assert confirmed["workflow_id"] == "worker-flow" and confirmed["project_id"] == gate.PROJECT
    assert handoff.status(query)["generation"] == "gen-fixture"
    with pytest.raises(FileExistsError):
        handoff.mark_task_started(inbox / rid, {"task": "task-1"}, "another")
    path = inbox / rid / "receipt.json"
    changed = gate._read(path)
    path.write_text(json.dumps(dict(changed, generation="gen-other")))
    with pytest.raises(ValueError):
        handoff.status(query)
    path.write_text(json.dumps(dict(changed, answer="different")))
    with pytest.raises(ValueError):
        handoff.status(query)
    path.unlink()
    assert handoff.status(query)["state"] == "outcome_unconfirmed"
