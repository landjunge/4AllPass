"""Owner-local, signed KiraBridge ingress. No vault or provider credentials."""
import hashlib
import json
import os
import re
import sys
import time
from pathlib import Path

from .installed_issuer import claim_installed_task
from .kiros_cli_gate import VERSION, _private, _write_once, body_of, check
from .replay import ConsumedNonces


def _unique(pairs):
    record = dict(pairs)
    check(len(record) == len(pairs))
    return record


def _decode(raw):
    check(0 < len(raw) <= 65536)
    return json.loads(raw, object_pairs_hook=_unique)


def _root():
    root = Path.home() / ".local/share/kiros/cli-gate"
    _private(root, directory=True)
    inbox = root / "worker-requests"
    _private(inbox, directory=True)
    return inbox


def _checked(packet, ledger):
    req, expiry = claim_installed_task(packet, ConsumedNonces(ledger).consume)
    # Bind the short public lookup ID to the complete signed decision.
    rid = hashlib.sha256(json.dumps(packet, sort_keys=True, separators=(",", ":"),
                                   allow_nan=False).encode("ascii")).hexdigest()[:32]
    request = {"version": VERSION, "id": rid, "model": req["model"], "prompt": req["prompt"]}
    check(body_of(request)["max_tokens"] <= req["max_output_tokens"])
    return request, {"worker_scope": req.get("worker_scope"), "principal": req["principal"], "agent": req["agent"],
                     "task": req["task_id"], "expires": expiry}


def submit(raw):
    """Only the vault owner receives a signed envelope through a local pipe."""
    check(os.geteuid() != 0)
    root = _root()
    packet = _decode(raw)
    request, proof = _checked(packet, root / "received.sqlite")
    folder = root / request["id"]
    folder.mkdir(mode=0o700)
    _write_once(folder / "decision.json", packet)
    return {"state": "awaiting_owner_review", "request_id": request["id"],
            "expires": proof["expires"]}


def review(request_id):
    check(isinstance(request_id, str) and re.fullmatch("[a-f0-9]{32}", request_id))
    root = _root()
    folder = root / request_id
    _private(folder, directory=True)
    check(not (folder / "started.json").exists())
    source = folder / "decision.json"
    _private(source, directory=False)
    with source.open("rb") as stream:
        packet = _decode(stream.read(65537))
    request, proof = _checked(packet, root / "reviewed.sqlite")
    check(request_id == request["id"])
    return folder, request, proof


def current(proof):
    check(time.time() < proof["expires"])


def run(submitting, *, status_only=False):
    import signal
    import stat
    from .kiros_cli_gate import main
    os.umask(0o077)
    signal.alarm(40 if submitting or status_only else 165)
    try:
        check(stat.S_ISFIFO(os.fstat(sys.stdin.fileno()).st_mode))
        if status_only:
            print(json.dumps(status(_decode(sys.stdin.buffer.read(4097)))), flush=True)
        elif submitting:
            print(json.dumps(submit(sys.stdin.buffer.read(65537))), flush=True)
        else:
            main(worker=True)
    except Exception:
        print('{"state":"blocked"}', flush=True)
        raise SystemExit(1) from None


def _task_file(folder, task, suffix):
    check(re.fullmatch(r"[a-zA-Z0-9_.:-]{1,128}", task))
    return folder.parent / (hashlib.sha256(task.encode()).hexdigest() + suffix)


def mark_task_started(folder, proof, request_id):
    # A second signature/attempt for the same task cannot cause a second send.
    _write_once(_task_file(folder, proof["task"], ".started"), {"request_id": request_id})


def worker_identity(folder, identity, proof, request, quote):
    from dataclasses import replace
    from tollgate.workflow_control import WorkflowScope
    from .kiros_cli_gate import ACTOR, CONSUMER, PROJECT, WORKFLOW, _read, digest

    lane = _read(_task_file(folder, proof["task"], ".json"))
    check(set(lane) == {"task_id", "actor", "workflow", "principal", "agent", "model", "body_hash"})
    check(lane["task_id"] == proof["task"] and lane["principal"] == proof["principal"])
    check(lane["agent"] == proof["agent"] and lane["model"] == request["model"])
    check(lane["body_hash"] == digest(body_of(request)) == identity.request_hash)
    check(lane["actor"] != ACTOR and lane["workflow"] != WORKFLOW)
    check(proof.get("worker_scope") == dict(
        project_id=PROJECT, workflow_id=lane["workflow"], actor_id=lane["actor"],
        account_id=quote.target_id, consumer_id=CONSUMER))
    return replace(identity, scope=WorkflowScope(PROJECT, lane["workflow"]),
                   task_id=proof["task"], actor_id=lane["actor"]), lane


def status(query):
    """Read an existing result only. Never review, consume a nonce, authorize or dispatch."""
    from . import installed_issuer as trust
    from .cap1 import CapabilityClaims
    from .kiros_cli_gate import PROJECT, _read, digest, reviewed_request

    check(type(query) is dict and set(query) == {"request_id", "task_id", "attempt_id"})
    rid = query["request_id"]
    check(re.fullmatch("[0-9a-f]{32}", rid))
    folder = _root() / rid
    _private(folder, directory=True)
    source = folder / "decision.json"
    _private(source, directory=False)
    with source.open("rb") as stream:
        packet = _decode(stream.read(65537))
    canonical = json.dumps(packet, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("ascii")
    check(hashlib.sha256(canonical).hexdigest()[:32] == rid)
    req = packet["request"]
    check(req["task_id"] == query["task_id"] and req["attempt_id"] == query["attempt_id"])
    # Authenticate the stored decision even after its dispatch deadline. No new grant.
    pin = trust.installed_verifier(lambda *_: False)
    claims = CapabilityClaims(**packet["claims"])
    check(claims.v == pin.expected_version and claims.aud == pin.expected_audience)
    check(claims.capability_id == pin.issuer_ref == req["issuer"])
    check(claims.grant_ref == req["attempt_id"] and claims.principal == req["principal"])
    payload = json.dumps(req, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("ascii")
    check(claims.request_hash == hashlib.sha256(payload).hexdigest())
    check(pin.verify_signature(claims.signing_bytes(), bytes.fromhex(packet["signature"])))
    start = folder / "started.json"
    receipt = folder / "receipt.json"
    task_start = _task_file(folder, req["task_id"], ".started")
    if not start.exists():
        if task_start.exists():
            check(_read(task_start) == {"request_id": rid})
            return {"state": "outcome_unconfirmed"}
        if time.time() >= claims.expires_at:
            return {"state": "blocked"}
        return {"state": "awaiting_owner_review"}
    check(_read(start) == _read(task_start) == {"request_id": rid})
    if not receipt.exists():
        return {"state": "outcome_unconfirmed"}
    result = _read(receipt)
    check(result["request_id"] == rid and result["state"] == "settled")
    check(result["model"] == req["model"] and result["model"].endswith(":free"))
    check(type(result["cost_microusd"]) is int and result["cost_microusd"] == 0)
    check(re.fullmatch(r"gen-[A-Za-z0-9-]{1,96}", result["generation"]))
    answer = result["answer"]
    check(isinstance(answer, str) and answer.strip() and len(answer.encode()) <= 4096)
    check("sk-" not in answer and not any(ord(c) < 32 and c not in "\n\t" for c in answer))
    root = folder.parent.parent
    src = root / "tollgate-src"
    _private(src, directory=True)
    sys.path.insert(0, str(src))
    from contextlib import closing
    from tollgate.accounting import accounts, db
    from tollgate.workflow_control import WorkflowControl

    cfg = _read(root / "profile.json")
    with closing(db.connect()) as conn:
        ref = accounts.openrouter_vault_reference(conn, cfg["account_id"])
    request = dict(version=VERSION, id=rid, model=req["model"], prompt=req["prompt"])
    identity, quote, _ = reviewed_request(request, digest({"request": request, "account": ref}),
                                          cfg["account_id"], ref)
    identity, _ = worker_identity(folder, identity, dict(task=req["task_id"],
        agent=req["agent"], principal=req["principal"], worker_scope=req.get("worker_scope")), request, quote)
    check(identity.request_hash == result["request_hash"])
    ctrl = WorkflowControl()
    check(ctrl.project_status(PROJECT)["journal_id"] == cfg["project_journal_id"])
    with ctrl._transaction(identity.scope) as (_, data):
        row = ctrl._existing(data, identity, quote)
        check(row["state"] == "SETTLED" and row["reason_code"] == "OK" and row["held"] == 0)
        check(row["settlement"] == dict(settlement_id=result["generation"],
              evidence_ref="4ap." + digest([identity.request_hash, result["generation"], answer]),
              actual_microusd=0))
    return {**query, "project_id": identity.scope.project_id,
            "workflow_id": identity.scope.workflow_id, "actor_id": identity.actor_id,
            "account_id": quote.target_id, **{k: result[k] for k in ("state", "model", "answer", "generation",
                                               "cost_microusd", "request_hash")}}
