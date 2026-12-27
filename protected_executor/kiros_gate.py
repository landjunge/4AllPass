"""Embedded supervisor. Private stdio only, no provider credentials or arbitrary commands."""

import hashlib
import json
import os
import re
import signal
import subprocess
import sys
import time
from contextlib import closing
from datetime import datetime
from decimal import ROUND_CEILING, Decimal
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path.home() / ".local/share/kiros/housekeeper-gate"
MODEL = "deepseek/deepseek-v4.1-flash"
CAP = 500
PREFIX = "TollGate-Katalogvergleich. "
SUFFIX = " Antworte in einem deutschen Satz mit der nächsten Prüfung. Keine Änderung."


def check(ok):
    if not ok:
        raise ValueError("denied")


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def get_line(pipe):
    raw = pipe.readline(8192)
    check(raw.endswith("\n"))
    return json.loads(raw)


def emit(data):
    print(json.dumps(data), flush=True)


def write(path, data):
    with path.open("x") as out:
        json.dump(data, out)
        out.flush()
        os.fsync(out.fileno())


def daily(day, changed):
    check(type(changed) is bool and re.fullmatch("[0-9]{8}", day))
    return "housekeeper-" + day, PREFIX + (
        "Preise weichen ab." if changed else "Preise stimmen überein."
    ) + SUFFIX


def payload(prompt):
    return {
        "model": MODEL,
        "messages": [{"role": "user", "content": prompt}],
        "max_tokens": 128,
        "reasoning": {"enabled": False},
        "provider": {
            "allow_fallbacks": False,
            "max_price": {"prompt": 0.05, "completion": 0.24, "request": 0},
        },
    }


def bind(cfg, day, message):
    oid, prompt = daily(day, message["difference"])
    task = "kiros-order-" + digest(("local\0" + oid).encode())
    check(
        message["assignment"]
        == {
            "session_id": cfg["session"],
            "principal": "local",
            "role": "housekeeper",
            "scope": "global",
            "agent": cfg["session"].split("#")[0],
        }
    )
    r = message["request"]
    check(
        r["task_id"] == r["idempotency_key"] == task
        and r["operation"] == "agent.execute"
    )
    args = dict(r["arguments"])
    check(args.pop("cwd").endswith("/.local/state/kiros/hausmeister-490"))
    check(
        args
        == {
            "agent": "openrouter",
            "model": MODEL,
            "prompt": prompt,
            "housekeeper_order": oid,
            "timeout": 300,
        }
    )
    return task, payload(prompt)


def cost_of(r):
    check(re.fullmatch("gen-[A-Za-z0-9-]{1,96}", r["id"]) and r["model"] == MODEL)
    check(
        r["generation"] == r["id"]
        and (
            r["resolved"] == MODEL
            or re.fullmatch(re.escape(MODEL) + "-[0-9]{8}", r["resolved"])
        )
    )
    cost = Decimal(str(r["total_cost"]))
    check(cost.is_finite() and cost > 0 and cost == Decimal(str(r["cost"])))
    return int((cost * 1000000).to_integral_value(rounding=ROUND_CEILING))


def transact(ctrl, identity, quote, journal, body, exchange, folder):
    check(
        ctrl.reserve(identity, quote, expected_project_journal_id=journal)["state"]
        == "RESERVED"
    )
    outcome = []

    def send():
        r = exchange(body)
        cost = cost_of(r)
        write(
            folder / "generation.json",
            {
                k: r[k]
                for k in ("id", "model", "resolved", "input", "output", "total_cost")
            },
        )
        outcome.append((r, cost))

    dispatched = ctrl.dispatch(identity, send, expected_project_journal_id=journal)
    check(dispatched["reason_code"] == "AWAITING_FINAL_EVIDENCE" and len(outcome) == 1)
    r, cost = outcome[0]
    settled = ctrl.settle(identity, cost, r["id"], "openrouter." + r["id"])
    write(folder / "settlement.json", settled)
    check(
        settled["state"] == "SETTLED" and settled["reason_code"] == "OK" and cost <= CAP
    )
    check(
        isinstance(r["answer"], str)
        and 0 < len(r["answer"]) <= 1024
        and "sk-" not in r["answer"]
    )
    return r


def exchange(body):
    emit({"dispatch": body})
    return get_line(sys.stdin)


def main():
    os.umask(0o077)
    signal.alarm(165)
    check(
        ROOT.is_dir()
        and ROOT.resolve() == ROOT
        and ROOT.stat().st_uid == os.getuid()
        and not ROOT.stat().st_mode & 0o077
    )
    sys.path.insert(0, str(ROOT / "tollgate-src"))
    from tollgate.accounting import accounts, db
    from tollgate.workflow_control import (
        VAULT_CHAT,
        AttemptIdentity,
        Quote,
        WorkflowControl,
        WorkflowScope,
    )

    cfg = json.loads((ROOT / "profile.json").read_text())
    check(
        cfg["model"] == MODEL
        and cfg["consumer"] == "kiros"
        and cfg["role"] == "housekeeper"
        and cfg["provider"] == "openrouter"
    )
    check(re.fullmatch("[a-zA-Z0-9][a-zA-Z0-9.-]{0,62}", cfg["ssh_alias"]))
    check(re.fullmatch("kiros-hausmeister#[1-9][0-9]{0,6}", cfg["session"]))
    check(cfg["actor"] == cfg["session"].replace("#", "-"))
    ref = get_line(sys.stdin)["account"]
    check(re.fullmatch("4allpass:[0-9a-f]{64}", ref))
    with closing(db.connect()) as conn:
        check(accounts.openrouter_vault_reference(conn, cfg["account_id"]) == ref)
    scope = WorkflowScope(cfg["project"], cfg["workflow"])
    quote = Quote(
        VAULT_CHAT,
        "openrouter",
        "chat",
        cfg["account_id"],
        CAP,
        "flash-005-024-max128",
        digest(ref.encode()),
    )
    ctrl = WorkflowControl(registered_quotes={VAULT_CHAT: quote})
    project = ctrl.project_status(scope.project_id)
    lane = ctrl.status(scope)
    check(
        not lane["stopped"]
        and not project["blocked"]
        and project["journal_id"] == cfg["project_journal_id"]
    )
    check(
        0 < project["limit"] <= cfg["limit_microusd"] <= 5000000
        and project["spent"] + project["reserved"] + CAP <= project["limit"]
    )
    day = datetime.now(ZoneInfo("Europe/Berlin")).strftime("%Y%m%d")
    folder = ROOT / ("order-" + day)
    if folder.exists():
        emit({"state": "done" if (folder / "receipt.json").exists() else "unconfirmed"})
        return
    cmd = [
        "/usr/bin/ssh",
        "-oBatchMode=yes",
        "-oStrictHostKeyChecking=yes",
        "-oConnectTimeout=6",
        "-oClearAllForwardings=yes",
        "-oForwardAgent=no",
        cfg["ssh_alias"],
        "cd ~/.local/state/kiros/hausmeister-490 && exec ./kiros-python -B daily.py",
    ]
    with subprocess.Popen(
        cmd,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        text=True,
    ) as worker:
        message = get_line(worker.stdout)
        if message == {"state": "idle"}:
            emit(message)
            return
        task, body = bind(cfg, day, message)
        identity = AttemptIdentity(
            scope,
            task,
            cfg["actor"],
            cfg["consumer"],
            "daily-" + day,
            digest(json.dumps(body, sort_keys=True).encode()),
        )
        start = time.monotonic()
        emit({"state": "ready", "difference": message["difference"]})
        check(
            get_line(sys.stdin) == {"confirm": True} and time.monotonic() - start < 15
        )
        folder.mkdir(mode=0o700)
        write(
            folder / "binding.json",
            {
                "task": task,
                "session": cfg["session"],
                "project": cfg["project"],
                "attempt": identity.attempt_id,
            },
        )
        r = transact(
            ctrl, identity, quote, cfg["project_journal_id"], body, exchange, folder
        )
        ev = {
            "selected_model": MODEL,
            "prompt_tokens": r["input"],
            "completion_tokens": r["output"],
            "reported_cost_usd": str(r["total_cost"]),
            "tool_call_count": 0,
            "tollgate": {"decision": "SETTLED"},
            "generation": r["id"],
        }
        result = {
            "id": task,
            "state": "completed",
            "result": {"text": r["answer"], "success": True, "evidence": ev},
        }
        write(folder / "reply.json", result)
        print(json.dumps(result), file=worker.stdin, flush=True)
        receipt = get_line(worker.stdout)
        check(
            receipt["success"] is True
            and receipt["task_id"] == task
            and receipt["text"] == r["answer"]
            and receipt["evidence"]["tollgate_decision"] == "SETTLED"
            and worker.wait(timeout=10) == 0
        )
        write(folder / "receipt.json", receipt)
        emit({"state": "settled"})


if __name__ == "__main__":
    try:
        main()
    except Exception:  # noqa: BLE001 - never echo subprocess or provider details
        sys.exit(2)
