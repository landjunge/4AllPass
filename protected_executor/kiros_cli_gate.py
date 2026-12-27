"""Owner-reviewed CLI chat contract, separate from the housekeeper gate.

This module has no key access or provider transport. The trusted vault host must
present the exact prompt/model for explicit approval and supply the bounded
exchange callback. Never connect this to an unattended housekeeper grant.
"""
import hashlib
import json
import re
from decimal import Decimal, ROUND_CEILING
from hmac import compare_digest

MODELS = frozenset({
    "nvidia/nemotron-3-ultra-550b-a55b:free",
    "particle-ai/particle-1:free",
})
PROJECT = "kiros-cli-owner"
WORKFLOW = "owner-reviewed-chat"
ACTOR = "kiros-cli-owner"
CONSUMER = "kiros"
VERSION = "kiros-cli-owner-v1"


def check(ok):
    if not ok:
        raise ValueError("CLI_GATE_DENIED")


def digest(value):
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()
    ).hexdigest()


def body_of(request):
    check(type(request) is dict and set(request) == {"version", "id", "model", "prompt"})
    check(request["version"] == VERSION)
    check(isinstance(request["id"], str) and re.fullmatch("[0-9a-f]{32}", request["id"]))
    check(isinstance(request["model"], str) and request["model"] in MODELS)
    prompt = request["prompt"]
    check(isinstance(prompt, str) and 0 < len(prompt.encode()) <= 4096 and prompt.strip())
    check(not any(ord(c) < 32 and c not in "\n\t" for c in prompt))
    return {
        "model": request["model"],
        "messages": [{"role": "user", "content": prompt}],
        "max_tokens": 128,
        "provider": {
            "allow_fallbacks": False,
            "max_price": {"prompt": 0, "completion": 0, "request": 0},
        },
    }


def reviewed_request(request, approval_digest, account_id, reference):
    """Documented digest is a binding, not permission; trusted UI must approve."""
    from tollgate.workflow_control import VAULT_CHAT, AttemptIdentity, Quote, WorkflowScope

    body = body_of(request)
    check(isinstance(reference, str) and re.fullmatch("4allpass:[0-9a-f]{64}", reference))
    check(isinstance(approval_digest, str) and compare_digest(
        approval_digest, digest({"request": request, "account": reference})
    ))
    scope = WorkflowScope(PROJECT, WORKFLOW)
    identity = AttemptIdentity(
        scope, "cli-" + request["id"], ACTOR, CONSUMER, request["id"], digest(body)
    )
    quote = Quote(
        VAULT_CHAT, "openrouter", "chat", account_id, 0, "free-text-v1",
        hashlib.sha256(reference.encode()).hexdigest(),
    )
    return identity, quote, body


def transact(ctrl, identity, quote, journal, body, exchange):
    """Reservation, one bounded dispatch, independent evidence, then receipt.

    Exchange belongs to the trusted native host. It must return independently
    checked generation evidence; it never receives a vault credential here.
    """
    check(identity.scope.project_id == PROJECT and identity.scope.workflow_id == WORKFLOW)
    check(identity.actor_id == ACTOR and identity.consumer_id == CONSUMER)
    check(identity.request_hash == digest(body) and quote.max_cost_microusd == 0)
    check(body == body_of({
        "version": VERSION, "id": identity.attempt_id, "model": body["model"],
        "prompt": body["messages"][0]["content"],
    }))
    check(identity.task_id == "cli-" + identity.attempt_id)
    check(quote.adapter_id == "4allpass-openrouter-chat-v1" and quote.provider == "openrouter")
    check(quote.operation == "chat" and quote.price_basis == "free-text-v1")
    project = ctrl.project_status(PROJECT)
    lane = ctrl.status(identity.scope)
    check(project["limit"] == 0 and not project["blocked"] and not lane["stopped"])
    budgets = [row for row in lane["budgets"] if row["actor_id"] == ACTOR]
    check(len(budgets) == 1 and budgets[0]["consumer_id"] == CONSUMER)
    check(budgets[0]["limit"] == 0 and not budgets[0]["incident"])
    check(not any(row["state"] in {"DISPATCH_ATTEMPTED", "OUTCOME_UNKNOWN"}
                  for row in lane["attempts"]))
    check(ctrl.reserve(identity, quote, expected_project_journal_id=journal)["state"] == "RESERVED")
    outcome = []

    def send():
        result = exchange(body)
        check(isinstance(result, dict))
        gen = result["id"]
        check(isinstance(gen, str) and re.fullmatch("gen-[A-Za-z0-9-]{1,96}", gen))
        check(result["generation"] == gen)
        check(result["model"] == body["model"] and result["resolved"] == body["model"])
        cost = Decimal(str(result["total_cost"]))
        check(cost.is_finite() and cost >= 0 and cost == Decimal(str(result["cost"])))
        amount = int((cost * 1000000).to_integral_value(rounding=ROUND_CEILING))
        outcome.append((result, amount))

    dispatched = ctrl.dispatch(identity, send, expected_project_journal_id=journal)
    check(dispatched["reason_code"] == "AWAITING_FINAL_EVIDENCE" and len(outcome) == 1)
    result, amount = outcome[0]
    settled = ctrl.settle(identity, amount, result["id"], "openrouter." + result["id"])
    check(settled["state"] == "SETTLED" and settled["reason_code"] == "OK" and amount == 0)
    answer = result["answer"]
    check(isinstance(answer, str) and 0 < len(answer.encode()) <= 4096 and "sk-" not in answer)
    check(not any(ord(c) < 32 and c not in "\n\t" for c in answer))
    return {
        "request_id": identity.attempt_id, "state": "settled", "model": body["model"],
        "generation": result["id"], "cost_microusd": amount, "answer": answer,
        "request_hash": identity.request_hash,
    }


def _private(path, *, directory):
    import os
    import stat
    info = path.lstat()
    check(path.resolve() == path and info.st_uid == os.getuid() and not info.st_mode & 0o077)
    check(stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode))


def _read(path):
    _private(path, directory=False)
    with path.open() as stream:
        raw = stream.read(16385)
    check(len(raw) <= 16384)
    return json.loads(raw)


def _line(stream):
    raw = stream.readline(16385)
    check(raw.endswith("\n") and len(raw) <= 16384)
    return json.loads(raw)


def _emit(value):
    print(json.dumps(value, ensure_ascii=True), flush=True)


def _write_once(path, value):
    import os
    # Exclusive publication is intentional: an interrupted operation is never retried.
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(fd, "w") as stream:
        json.dump(value, stream)
        stream.flush()
        os.fsync(stream.fileno())


def main():
    """Private stdio session with the native 4AllPass main window."""
    import os
    import signal
    import sys
    from contextlib import closing
    from pathlib import Path

    os.umask(0o077)
    signal.alarm(300)
    root = Path.home() / ".local/share/kiros/cli-gate"
    _private(root, directory=True)
    src = root / "tollgate-src"
    _private(src, directory=True)
    sys.path.insert(0, str(src))
    from tollgate.accounting import accounts, db
    from tollgate.workflow_control import VAULT_CHAT, WorkflowControl

    cfg = _read(root / "profile.json")
    check(set(cfg) == {"version", "account_id", "project_journal_id"})
    check(cfg["version"] == VERSION)
    first = _line(sys.stdin)
    check(set(first) == {"account", "request_id"})
    request_id, ref = first["request_id"], first["account"]
    check(isinstance(request_id, str) and re.fullmatch("[0-9a-f]{32}", request_id))
    pending = root / "requests"
    _private(pending, directory=True)
    folder = pending / request_id
    _private(folder, directory=True)
    check(not (folder / "started.json").exists())
    request = _read(folder / "request.json")
    check(request["id"] == request_id)
    body = body_of(request)
    with closing(db.connect()) as conn:
        check(accounts.openrouter_vault_reference(conn, cfg["account_id"]) == ref)
    approval = digest({"request": request, "account": ref})
    identity, quote, _ = reviewed_request(request, approval, cfg["account_id"], ref)
    ctrl = WorkflowControl(registered_quotes={VAULT_CHAT: quote})
    project = ctrl.project_status(PROJECT)
    lane = ctrl.status(identity.scope)
    check(project["limit"] == 0 and not project["blocked"] and not lane["stopped"])
    check(project["journal_id"] == cfg["project_journal_id"])
    _emit({"state": "ready", "request": request, "binding": approval})
    check(_line(sys.stdin) == {"confirm": approval})
    # Persist before reservation and irreversible dispatch; never remove this marker.
    _write_once(folder / "started.json", {"request_id": request_id})
    def exchange(expected):
        _emit({"dispatch": expected})
        return _line(sys.stdin)
    receipt = transact(ctrl, identity, quote, cfg["project_journal_id"], body, exchange)
    _write_once(folder / "receipt.json", receipt)
    _emit({"state": "settled", "request_id": request_id})


if __name__ == "__main__":
    try:
        main()
    except Exception:
        _emit({"state": "blocked"})
