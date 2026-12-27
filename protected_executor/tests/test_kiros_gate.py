"""No keys, HTTP or real billing. Use TollGate's real journal in an isolated root."""

import unittest
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

from protected_executor import kiros_gate as gate

try:
    from tollgate.accounting import accounts, db
    from tollgate.workflow_control import (
        VAULT_CHAT,
        AttemptIdentity,
        Quote,
        WorkflowControl,
        WorkflowScope,
    )
except ImportError:
    WorkflowControl = None


class Protocol(unittest.TestCase):
    def test_scope(self):
        cfg = {"session": "kiros-hausmeister#1"}
        day = "20261227"
        oid, prompt = gate.daily(day, True)
        tid = "kiros-order-" + gate.digest(("local\0" + oid).encode())
        args = {
            "cwd": "/home/fixture/.local/state/kiros/hausmeister-490",
            "agent": "openrouter",
            "model": gate.MODEL,
            "prompt": prompt,
            "housekeeper_order": oid,
            "timeout": 300,
        }
        msg = {
            "assignment": {
                "session_id": cfg["session"],
                "principal": "local",
                "role": "housekeeper",
                "scope": "global",
                "agent": "kiros-hausmeister",
            },
            "difference": True,
            "request": {
                "task_id": tid,
                "idempotency_key": tid,
                "operation": "agent.execute",
                "arguments": args,
            },
        }
        self.assertEqual(gate.bind(cfg, day, msg), (tid, gate.payload(prompt)))
        for field in ["prompt", "agent", "model", "housekeeper_order", "tools", "url"]:
            old = args.get(field)
            args[field] = "other"
            with self.assertRaises(ValueError):
                gate.bind(cfg, day, msg)
            if old is None:
                del args[field]
            else:
                args[field] = old
        cfg["session"] = "other#1"
        with self.assertRaises(ValueError):
            gate.bind(cfg, day, msg)
        with self.assertRaises(ValueError):
            gate.daily(day, "true")


@unittest.skipIf(WorkflowControl is None, "requires compatible TollGate")
class Journal(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        ref = "4allpass:" + "a" * 64
        with closing(db.connect(root=self.root)) as con:
            accounts.add_account(con, "acct", "openrouter", "api", credential_ref=ref)
        self.scope = WorkflowScope("project", "workflow")
        self.quote = Quote(
            VAULT_CHAT,
            "openrouter",
            "chat",
            "acct",
            500,
            "test",
            gate.digest(ref.encode()),
        )
        self.ctrl = WorkflowControl(
            root=self.root,
            admission=lambda *_: True,
            registered_quotes={VAULT_CHAT: self.quote},
        )
        self.journal = self.ctrl.configure_project_budget("project", 500)
        self.ctrl.configure_budget(self.scope, "worker", "kiros", 500)
        self.identity = AttemptIdentity(
            self.scope, "test", "worker", "kiros", "once", "b" * 64
        )
        self.calls = 0
        self.response = {
            "id": "gen-test",
            "generation": "gen-test",
            "model": gate.MODEL,
            "resolved": gate.MODEL,
            "answer": "OK",
            "input": 42,
            "output": 3,
            "cost": 0.00001294,
            "total_cost": 0.00001294,
        }

    def exchange(self, body):
        self.calls += 1
        return self.response

    def submit(self):
        return gate.transact(
            self.ctrl,
            self.identity,
            self.quote,
            self.journal,
            {},
            self.exchange,
            self.root,
        )

    def test_once(self):
        self.submit()
        with self.assertRaises(ValueError):
            self.submit()
        self.assertEqual(self.calls, 1)
        self.assertEqual(self.ctrl.project_status("project")["spent"], 13)

    def test_changed_ref(self):
        with closing(db.connect(root=self.root)) as con:
            accounts.update_account(con, "acct", credential_ref="4allpass:" + "b" * 64)
        with self.assertRaises(ValueError):
            self.submit()
        self.assertEqual(self.calls, 0)

    def test_stop(self):
        self.ctrl.stop(self.scope, "stop")
        with self.assertRaises(ValueError):
            self.submit()
        self.assertEqual(self.calls, 0)

    def test_over_budget(self):
        self.ctrl.configure_project_budget("project", 499)
        with self.assertRaises(ValueError):
            self.submit()
        self.assertEqual(self.calls, 0)

    def test_unconfirmed(self):
        self.response["total_cost"] = 0
        with self.assertRaises(ValueError):
            self.submit()
        with self.assertRaises(ValueError):
            self.submit()
        self.assertEqual(self.calls, 1)
        self.assertEqual(self.ctrl.project_status("project")["reserved"], 500)
