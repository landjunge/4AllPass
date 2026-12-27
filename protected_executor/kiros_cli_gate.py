"""Owner-reviewed CLI chat contract, separate from the housekeeper gate.

This module has no key access or provider transport. The trusted vault host must
present the exact prompt/model for explicit approval and supply the bounded
exchange callback. Never connect this to an unattended housekeeper grant.
"""
import hashlib
import json
import re
from decimal import Decimal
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
        from decimal import ROUND_CEILING
        amount = int((cost * 1000000).to_integral_value(rounding=ROUND_CEILING))
        outcome.append((result, amount))

    dispatched = ctrl.dispatch(identity, send, expected_project_journal_id=journal)
    check(dispatched["reason_code"] == "AWAITING_FINAL_EVIDENCE" and len(outcome) == 1)
    result, amount = outcome[0]
    settled = ctrl.settle(identity, amount, result["id"], "openrouter." + result["id"])
    check(settled["state"] == "SETTLED" and settled["reason_code"] == "OK" and amount == 0)
    answer = result["answer"]
    check(isinstance(answer, str) and 0 < len(answer.encode()) <= 4096 and "sk-" not in answer)
    return {
        "request_id": identity.attempt_id, "state": "settled", "model": body["model"],
        "generation": result["id"], "cost_microusd": amount, "answer": answer,
    }
