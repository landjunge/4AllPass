"""Cross-repo subprocess fixture: actual CLI, vault gate and TollGate journal.

Requires sibling KirOS and TollGate checkout; no provider HTTP or real keys.
"""
import json
import os
import shutil
import subprocess
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from protected_executor import kiros_cli_gate as gate

REPOS = Path(__file__).resolve().parents[3]
KIROS = Path(os.environ.get("KIROS_SOURCE", REPOS / "KirOS")) / "src"
TG = Path(os.environ.get("TOLLGATE_SOURCE", REPOS / "TollGate")) / "src"


@unittest.skipUnless(KIROS.is_dir() and TG.is_dir(), "requires sibling fixture repos")
class ProtectedJourney(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        home = Path(tmp.name).resolve()
        self.root = home / ".local/share/kiros/cli-gate"
        self.root.mkdir(parents=True, mode=0o700)
        (self.root / "requests").mkdir(mode=0o700)
        shutil.copytree(TG, self.root / "tollgate-src", ignore=shutil.ignore_patterns("__pycache__"))
        (self.root / "tollgate-src").chmod(0o700)
        self.env = {
            "HOME": str(home), "PATH": os.environ.get("PATH", ""),
            "PYTHONPATH": str(TG),
        }
        self.ref = "4allpass:" + "a" * 64
        # Real TollGate isolated configuration. No real grant/account.
        code = '''
from tollgate.accounting import accounts, db
from tollgate.workflow_control import WorkflowControl, WorkflowScope
from contextlib import closing
import json
with closing(db.connect()) as con:
    accounts.add_account(con, "acct", "openrouter", "api", credential_ref="4allpass:"+"a"*64)
ctrl=WorkflowControl()
journal=ctrl.configure_project_budget("kiros-cli-owner", 1000)
ctrl.configure_budget(WorkflowScope("kiros-cli-owner", "owner-reviewed-chat"),
                      "kiros-cli-owner", "kiros", 1000)
print(json.dumps({"version":"kiros-cli-owner-v1","account_id":"acct","project_journal_id":journal}))
'''
        result = subprocess.run([sys.executable, "-B", "-c", code], env=self.env,
                                check=True, text=True, capture_output=True, timeout=15)
        profile = self.root / "profile.json"
        profile.write_text(result.stdout)
        profile.chmod(0o600)

    def cli(self, *args, prompt=""):
        env = dict(self.env, PYTHONPATH=str(KIROS))
        return json.loads(subprocess.run(
            [sys.executable, "-B", "-c", "from kiros.launcher import main; raise SystemExit(main())",
             "vault", *args], env=env, input=prompt, text=True, capture_output=True,
            check=True, timeout=10,
        ).stdout)

    def offer(self, request_id):
        # The test is the native host stand-in. Only fixture generation evidence is supplied.
        code = Path(gate.__file__).read_text()
        child = subprocess.Popen(
            [sys.executable, "-I", "-B", "-c", code], env=self.env,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        )
        def cleanup():
            child.kill()
            child.communicate()
        self.addCleanup(cleanup)
        self.send(child, {"account": self.ref, "request_id": request_id})
        first = json.loads(child.stdout.readline())
        self.assertEqual(first["state"], "ready", first)
        return child, first

    @staticmethod
    def send(child, value):
        child.stdin.write(json.dumps(value) + "\n")
        child.stdin.flush()

    def test_owner_review_and_receipt(self):
        self.journey(sorted(gate.MODELS)[0], 0)

    def test_particle_receipt(self):
        self.journey("particle-ai/particle-1:free", 0)

    def cli_models(self):
        result = subprocess.run(
            [sys.executable, "-B", "-c",
             "from kiros.vault_request import MODELS;import json;print(json.dumps(MODELS))"],
            env=dict(self.env, PYTHONPATH=str(KIROS)), check=True, text=True, capture_output=True, timeout=10,
        )
        return json.loads(result.stdout)

    def test_cli_paid_contract(self):
        if gate.FLASH in self.cli_models():
            self.journey(gate.FLASH, 0.0000123)
            return
        # A free-only KirOS must reject rather than substitute another route.
        with self.assertRaises(subprocess.CalledProcessError) as rejected:
            self.cli("request", "--model", gate.FLASH, prompt="Hello")
        self.assertEqual(rejected.exception.returncode, 2)
        self.assertIn("invalid choice", rejected.exception.stderr)
        self.assertFalse(list((self.root / "requests").iterdir()))

    def test_paid_v2_gate_and_journal_without_cli(self):
        # Independent contract fixture. This does not certify a paid CLI journey.
        rid = "b" * 32
        folder = self.root / "requests" / rid
        folder.mkdir(mode=0o700)
        request = {"version": gate.FLASH_VERSION, "id": rid, "model": gate.FLASH, "prompt": "Hello"}
        path = folder / "request.json"
        path.write_text(json.dumps(request))
        path.chmod(0o600)
        child, review = self.offer(rid)
        self.assertEqual(review["request"], request)
        self.assertFalse((folder / "started.json").exists())
        self.send(child, {"confirm": review["binding"]})
        self.assertEqual(json.loads(child.stdout.readline()), {"dispatch": gate.body_of(request)})
        self.send(child, {
            "id": "gen-fixture", "generation": "gen-fixture", "model": gate.FLASH,
            "resolved": gate.FLASH, "total_cost": 0.0000123, "cost": 0.0000123, "answer": "Hi",
        })
        self.assertEqual(json.loads(child.stdout.readline()), {"state": "settled", "request_id": rid})
        self.assertEqual(child.wait(timeout=10), 0)
        receipt = json.loads((folder / "receipt.json").read_text())
        self.assertEqual(receipt["cost_microusd"], 13)
        self.assertEqual(receipt["answer"], "Hi")

    def journey(self, model, cost):
        request = self.cli("request", "--model", model, prompt="Hello")
        rid = request["request_id"]
        self.assertEqual(self.cli("status", rid)["state"], "awaiting_owner_review")
        child, review = self.offer(rid)
        self.assertEqual(review["request"]["prompt"], "Hello")
        # No reservation or dispatch before user approval.
        self.assertEqual(self.cli("status", rid)["state"], "awaiting_owner_review")
        self.send(child, {"confirm": review["binding"]})
        dispatch = json.loads(child.stdout.readline())
        self.assertEqual(dispatch, {"dispatch": gate.body_of(review["request"])})
        self.assertEqual(self.cli("status", rid)["state"], "outcome_unconfirmed")
        self.send(child, {
            "id": "gen-fixture", "generation": "gen-fixture", "model": model,
            "resolved": model, "total_cost": cost, "cost": cost, "answer": "Hi",
        })
        result = json.loads(child.stdout.readline())
        self.assertEqual(result, {"state": "settled", "request_id": rid})
        receipt = self.cli("status", rid)
        self.assertEqual(receipt["answer"], "Hi")
        self.assertEqual(receipt["cost_microusd"], 13 if cost else 0)
        child.wait(timeout=10)

    def test_no_approval_no_dispatch(self):
        rid = self.cli("request", "--model", sorted(gate.MODELS)[0], prompt="No")["request_id"]
        child, _ = self.offer(rid)
        self.send(child, {"confirm": "wrong"})
        self.assertEqual(json.loads(child.stdout.readline()), {"state": "blocked"})
        self.assertEqual(self.cli("status", rid)["state"], "awaiting_owner_review")
        child.wait(timeout=10)


if __name__ == "__main__":
    unittest.main()
