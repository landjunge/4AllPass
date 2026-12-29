"""Real TollGate journal; all provider results are fixtures."""
import unittest
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

from protected_executor import kiros_cli_gate as gate
try:
    from tollgate.accounting import accounts, db
    from tollgate.workflow_control import VAULT_CHAT, WorkflowControl
except ImportError:
    WorkflowControl = None


@unittest.skipIf(WorkflowControl is None, "requires compatible TollGate")
class CLIGate(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.ref = "4allpass:" + "a" * 64
        with closing(db.connect(root=self.root)) as con:
            accounts.add_account(con, "acct", "openrouter", "api", credential_ref=self.ref)
        self.request = {
            "version": gate.VERSION, "id": "1" * 32,
            "model": sorted(gate.MODELS)[0], "prompt": "Hello",
        }
        self.approval = gate.digest({"request": self.request, "account": self.ref})
        self.identity, self.quote, self.body = gate.reviewed_request(
            self.request, self.approval, "acct", self.ref
        )
        self.ctrl = WorkflowControl(
            root=self.root, admission=lambda *_: True,
            registered_quotes={VAULT_CHAT: self.quote},
        )
        self.journal = self.ctrl.configure_project_budget(gate.PROJECT, 0)
        self.ctrl.configure_budget(self.identity.scope, gate.ACTOR, gate.CONSUMER, 0)
        self.calls = 0

    def exchange(self, body):
        self.calls += 1
        self.assertEqual(body, self.body)
        return {
            "id": "gen-fixture", "generation": "gen-fixture", "model": body["model"],
            "resolved": body["model"], "total_cost": 0, "cost": 0, "answer": "Hi",
        }

    def run_once(self, callback=None):
        return gate.transact(
            self.ctrl, self.identity, self.quote, self.journal, self.body,
            callback or self.exchange,
        )

    def test_exact_owner_approval(self):
        for changed in (
            dict(self.request, prompt="changed"),
            dict(self.request, model="deepseek/deepseek-v4.1-flash"),
            dict(self.request, tools=True),
        ):
            with self.assertRaises(ValueError):
                gate.reviewed_request(changed, self.approval, "acct", self.ref)
        with self.assertRaises(ValueError):
            gate.reviewed_request(self.request, self.approval, "acct", "4allpass:" + "b" * 64)
        self.assertEqual(self.calls, 0)

    def test_zero_project_blocks_flash_before_dispatch(self):
        request = dict(self.request, version=gate.FLASH_VERSION, model=gate.FLASH)
        approval = gate.digest({"request": request, "account": self.ref})
        identity, quote, body = gate.reviewed_request(request, approval, "acct", self.ref)
        ctrl = WorkflowControl(
            root=self.root, admission=lambda *_: True,
            registered_quotes={VAULT_CHAT: quote},
        )
        with self.assertRaises(ValueError):
            gate.transact(ctrl, identity, quote, self.journal, body, self.exchange)
        self.assertEqual(self.calls, 0)
        self.assertEqual(ctrl.status(identity.scope)["attempts"], [])
        self.assertEqual(ctrl.project_status(gate.PROJECT)["reserved"], 0)
        self.assertEqual(self.run_once()["cost_microusd"], 0)
        self.assertEqual(self.calls, 1)

    def test_exhausted_project_still_accepts_free_request(self):
        self.ctrl.configure_project_budget(gate.PROJECT, gate.FLASH_CAP, authorize_increase=True)
        self.ctrl.configure_budget(
            self.identity.scope, gate.ACTOR, gate.CONSUMER, gate.FLASH_CAP,
            authorize_increase=True,
        )
        request = dict(self.request, version=gate.FLASH_VERSION, id="2" * 32, model=gate.FLASH)
        approval = gate.digest({"request": request, "account": self.ref})
        identity, quote, body = gate.reviewed_request(request, approval, "acct", self.ref)
        paid = WorkflowControl(
            root=self.root, admission=lambda *_: True,
            registered_quotes={VAULT_CHAT: quote},
        )
        self.assertEqual(paid.reserve(identity, quote)["state"], "RESERVED")
        paid.dispatch(identity, lambda: None)
        paid.settle(identity, gate.FLASH_CAP, "gen-paid", "openrouter.gen-paid")
        self.assertEqual(self.run_once()["cost_microusd"], 0)
        self.assertEqual(paid.project_status(gate.PROJECT)["spent"], gate.FLASH_CAP)
        self.assertEqual(self.calls, 1)

    def test_settle_once(self):
        self.assertEqual(self.run_once()["answer"], "Hi")
        with self.assertRaises(ValueError):
            self.run_once()
        self.assertEqual(self.calls, 1)

    def test_blank_answer_never_confirms_or_replays(self):
        with self.assertRaises(ValueError):
            self.run_once(lambda body: dict(self.exchange(body), answer="  "))
        with self.assertRaises(ValueError):
            self.run_once()
        self.assertEqual(self.calls, 1)

    def test_unexpected_cost_is_not_released(self):
        def paid(body):
            return dict(self.exchange(body), cost="0.000001", total_cost="0.000001")
        with self.assertRaises(ValueError):
            self.run_once(paid)
        with self.assertRaises(ValueError):
            self.run_once()
        self.assertEqual(self.calls, 1)

    def test_wrong_generation_is_not_released(self):
        def wrong(body):
            return dict(self.exchange(body), generation="gen-other")
        with self.assertRaises(ValueError):
            self.run_once(wrong)
        with self.assertRaises(ValueError):
            self.run_once()
        self.assertEqual(self.calls, 1)
