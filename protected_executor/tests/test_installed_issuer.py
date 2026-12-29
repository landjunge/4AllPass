"""Disposable identities and an isolated stand-in for the administrator-owned directory."""

import hashlib
import json
import os
import subprocess
import sys
import time
from dataclasses import asdict

import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from protected_executor import installed_issuer as trust
from protected_executor.cap1 import CapabilityClaims
from protected_executor.contracts import Rejected
from protected_executor.replay import ConsumedNonces


def canonical(record):
    return json.dumps(record, sort_keys=True, separators=(",", ":")).encode("ascii")


def descriptor(key, installation):
    data = canonical(
        {
            "schema": "kirabridge-issuer-v1",
            "installation_id": installation,
            "public_key_hex": key.public_key().public_bytes_raw().hex(),
        }
    )
    return data, hashlib.sha256(data).hexdigest()


def packet(key, installation, attempt):
    req = {
        "issuer": installation,
        "audience": "4allpass-local-openrouter-worker",
        "principal": "local",
        "task_id": "task-1",
        "attempt_id": attempt,
        "task_request_sha256": "a" * 64,
        "grant_ref": attempt,
        "operation": "agent.execute",
        "agent": "test",
        "provider": "openrouter",
        "model": "fixture/free",
        "prompt": "synthetic",
        "max_input_bytes": 64,
        "max_output_tokens": 8,
    }
    now = int(time.time())
    c = CapabilityClaims(
        installation,
        attempt,
        "local",
        hashlib.sha256(canonical(req)).hexdigest(),
        req["audience"],
        hashlib.sha256(attempt.encode()).hexdigest()[:32],
        now,
        now + 30,
        "4AP-KB-1",
    )
    return {
        "request": req,
        "claims": asdict(c),
        "signature": key.sign(c.signing_bytes()).hex(),
    }


def worker(root, signed):
    proc = subprocess.run(
        [
            sys.executable,
            "-m",
            "protected_executor.tests.test_installed_issuer",
            str(root),
        ],
        input=json.dumps(signed),
        text=True,
        capture_output=True,
        check=True,
        timeout=10,
    )
    return proc.stdout.strip()


def test_pinned_installation_survives_restart_and_rejects_foreign_key(tmp_path):
    first, other = Ed25519PrivateKey.generate(), Ed25519PrivateKey.generate()
    fd = os.open(tmp_path, os.O_DIRECTORY)
    try:
        record, fingerprint = descriptor(first, "test-A")
        with pytest.raises(Rejected, match="fingerprint_mismatch"):
            trust._enroll(fd, os.getuid(), record, "0" * 64)
        assert not list(tmp_path.iterdir())
        trust._enroll(fd, os.getuid(), record, fingerprint)
        trust._enroll(fd, os.getuid(), record, fingerprint)
        with pytest.raises(Rejected, match="already_enrolled"):
            trust._enroll(fd, os.getuid(), *descriptor(other, "test-B"))
    finally:
        os.close(fd)
    a = packet(first, "test-A", "a")
    assert worker(tmp_path, a) == "ok"
    assert worker(tmp_path, packet(first, "test-A", "b")) == "ok"
    assert (
        worker(tmp_path, packet(other, "test-A", "c")) == "capability_signature_invalid"
    )
    assert worker(tmp_path, packet(other, "test-B", "c")) == "invalid_installed_task"
    assert worker(tmp_path, a) == "capability_nonce_used"


def test_refuse_replaceable_pin(tmp_path):
    fd = os.open(tmp_path, os.O_DIRECTORY)
    try:
        raw, fp = descriptor(Ed25519PrivateKey.generate(), "test-A")
        trust._enroll(fd, os.getuid(), raw, fp)
        (tmp_path / trust._PIN).chmod(0o666)
        with pytest.raises(Rejected, match="untrusted_issuer_location"):
            trust._verifier(fd, os.getuid(), lambda *_: True)
    finally:
        os.close(fd)


if __name__ == "__main__":
    from pathlib import Path

    root = Path(sys.argv[1])
    directory = os.open(root, os.O_DIRECTORY)
    try:
        verifier = trust._verifier(
            directory, os.getuid(), ConsumedNonces(root / "nonce.db").consume
        )
        trust._claim(json.load(sys.stdin), verifier)
    except Rejected as exc:
        print(str(exc))
    else:
        print("ok")
    finally:
        os.close(directory)


def test_actual_admission_and_installation_pin(tmp_path, monkeypatch):
    from pathlib import Path

    source = os.environ.get("KIRABRIDGE_SOURCE")
    if not source:
        pytest.skip(
            "Set KIRABRIDGE_SOURCE to the matching installation issuer checkout"
        )
    monkeypatch.syspath_prepend(str(Path(source) / "src"))
    from kirabridge.agent_manager.worker_issuer import (
        enrollment_fingerprint,
        issue_accepted_openrouter,
        public_enrollment,
    )
    from kirabridge.bridge_core.bridge import Bridge
    from kirabridge.bridge_core.config import AgentConfig, Config, PrincipalConfig
    from kirabridge.bridge_core.models import TaskRequest
    from kirabridge.openrouter_models import OPENROUTER_DEFAULT_MODEL

    key = Ed25519PrivateKey.generate()
    record = public_enrollment("local-installation", key.public_key())
    directory = os.open(tmp_path, os.O_DIRECTORY)
    try:
        trust._enroll(
            directory, os.getuid(), canonical(record), enrollment_fingerprint(record)
        )
    finally:
        os.close(directory)
    config = Config(
        data_dir=str(tmp_path / "state"),
        agents={"worker": AgentConfig(kind="openrouter_api")},
        principals={
            "local": PrincipalConfig(
                capabilities=["agent.execute"], agents=["worker"], roots=[str(tmp_path)]
            )
        },
    )
    bridge = Bridge(config)
    try:
        for number in range(2):
            task_id = f"test-{number}"
            request = TaskRequest(
                operation="agent.execute",
                idempotency_key=task_id,
                task_id=task_id,
                arguments={
                    "agent": "worker",
                    "model": OPENROUTER_DEFAULT_MODEL,
                    "prompt": "synthetic",
                    "cwd": str(tmp_path),
                },
            )
            bridge.submit("local", request, bridge.security.grant("local", request))
            bridge.store.claim_exact("test-worker", 60, task_id)
            signed = issue_accepted_openrouter(
                config,
                bridge.store.db,
                "local",
                task_id,
                "test-worker",
                "local-installation",
                key,
            )
            assert worker(tmp_path, signed) == "ok"
    finally:
        bridge.store.close()


def test_enrolled_verifier_refuses_fixture_protocol_and_mutated_request(tmp_path):
    key = Ed25519PrivateKey.generate()
    directory = os.open(tmp_path, os.O_DIRECTORY)
    try:
        trust._enroll(directory, os.getuid(), *descriptor(key, "test-A"))
    finally:
        os.close(directory)
    signed = packet(key, "test-A", "attempt")
    legacy = CapabilityClaims(**{**signed["claims"], "v": "4AP-CAP-1"})
    foreign_protocol = {
        **signed,
        "claims": asdict(legacy),
        "signature": key.sign(legacy.signing_bytes()).hex(),
    }
    assert worker(tmp_path, foreign_protocol) == "invalid_capability"
    modified = {**signed, "request": {**signed["request"], "prompt": "modified"}}
    assert worker(tmp_path, modified) == "capability_binding_mismatch"
    assert worker(tmp_path, signed) == "ok"
