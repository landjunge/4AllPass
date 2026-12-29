"""One installation pin, provisioned by machine administration. No per-task trust decisions."""

from __future__ import annotations

import argparse
import hashlib
import hmac
import json
import os
import re
import secrets
import stat
import sys
import time
from contextlib import contextmanager

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

from .cap1 import CapabilityClaims, LocalCapabilityVerifier, SignedCapability
from .contracts import Binding, Rejected, UseRequest

_PIN = "4allpass-kirabridge-issuer-v1.json"
_AUDIENCE = "4allpass-local-openrouter-worker"
_MAX = 512


def _descriptor(raw):
    try:
        pairs = json.loads(raw, object_pairs_hook=tuple)
        if type(pairs) is not tuple or len(pairs) != 3:
            raise ValueError
        record = dict(pairs)
        if (
            record.keys() != {"schema", "installation_id", "public_key_hex"}
            or record["schema"] != "kirabridge-issuer-v1"
            or not re.fullmatch(r"[A-Za-z0-9_.:-]{1,128}", record["installation_id"])
            or not re.fullmatch(r"[a-f0-9]{64}", record["public_key_hex"])
        ):
            raise ValueError
        return record
    except (ValueError, TypeError, UnicodeError):
        raise Rejected("invalid_issuer_descriptor") from None


def _validate_inode(fd, owner, kind):
    info = os.fstat(fd)
    if not kind(info.st_mode) or info.st_uid != owner or info.st_mode & 0o022:
        raise Rejected("untrusted_issuer_location")


@contextmanager
def _system_dir():
    # /etc is a symlink on macOS. Walk the physical root-owned directories by FD.
    if sys.platform != "darwin":
        raise Rejected("unsupported_installation_platform")
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    fd = os.open("/", flags)
    try:
        for part in ("private", "etc"):
            _validate_inode(fd, 0, stat.S_ISDIR)
            child = os.open(part, flags, dir_fd=fd)
            os.close(fd)
            fd = child
        _validate_inode(fd, 0, stat.S_ISDIR)
        yield fd
    finally:
        os.close(fd)


def _read_pin(directory, owner):
    _validate_inode(directory, owner, stat.S_ISDIR)
    fd = os.open(_PIN, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory)
    with os.fdopen(fd, "rb") as stream:
        _validate_inode(fd, owner, stat.S_ISREG)
        raw = stream.read(_MAX + 1)
        if len(raw) > _MAX:
            raise Rejected("invalid_issuer_descriptor")
        return _descriptor(raw)


def _enroll(directory, owner, raw, confirmed_fingerprint):
    _validate_inode(directory, owner, stat.S_ISDIR)
    if len(raw) > _MAX:
        raise Rejected("invalid_issuer_descriptor")
    record = _descriptor(raw)
    canonical = json.dumps(record, sort_keys=True, separators=(",", ":")).encode(
        "ascii"
    )
    if not hmac.compare_digest(
        hashlib.sha256(canonical).hexdigest(), confirmed_fingerprint
    ):
        raise Rejected("issuer_fingerprint_mismatch")
    tmp = ".issuer-" + secrets.token_hex(16)
    fd = os.open(
        tmp,
        os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW,
        0o600,
        dir_fd=directory,
    )
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(canonical)
            stream.flush()
            os.fchmod(fd, 0o644)
            os.fsync(fd)
        try:
            os.link(
                tmp,
                _PIN,
                src_dir_fd=directory,
                dst_dir_fd=directory,
                follow_symlinks=False,
            )
        except FileExistsError:
            if _read_pin(directory, owner) != record:
                raise Rejected("different_issuer_already_enrolled") from None
        os.fsync(directory)
    finally:
        os.unlink(tmp, dir_fd=directory)


def enroll_local_installation(descriptor, fingerprint):
    """Called only on explicit pairing in trusted machine setup using the local issuer's public key."""
    if os.geteuid() != 0:
        raise Rejected("administrator_required")
    with _system_dir() as directory:
        _enroll(directory, 0, json.dumps(descriptor).encode("ascii"), fingerprint)


def installation_status():
    """Return only public identification metadata, independent of vault state."""
    try:
        with _system_dir() as directory:
            record = _read_pin(directory, 0)
    except (OSError, Rejected):
        return {"enrolled": False}
    canonical = json.dumps(record, sort_keys=True, separators=(",", ":")).encode(
        "ascii"
    )
    return {
        "enrolled": True,
        "installation_id": record["installation_id"],
        "fingerprint_sha256": hashlib.sha256(canonical).hexdigest(),
    }


def _verifier(directory, owner, consume_nonce):
    pin = _read_pin(directory, owner)
    key = Ed25519PublicKey.from_public_bytes(bytes.fromhex(pin["public_key_hex"]))

    def verify(message, signature):
        try:
            key.verify(signature, message)
        except InvalidSignature:
            return False
        return True

    return LocalCapabilityVerifier(
        _AUDIENCE,
        pin["installation_id"],
        verify,
        consume_nonce,
        expected_version="4AP-KB-1",
    )


def installed_verifier(consume_nonce):
    """Read only the fixed administrator-managed installation pin. No packet or env override."""
    try:
        with _system_dir() as directory:
            return _verifier(directory, 0, consume_nonce)
    except OSError:
        raise Rejected("installed_issuer_unavailable") from None


def claim_installed_task(packet, consume_nonce):
    """Authenticate an admitted task once; dispatch and vault access stay with their owners."""
    return _claim(packet, installed_verifier(consume_nonce))


def _claim(packet, verifier):
    try:
        if type(packet) is not dict or packet.keys() != {
            "request",
            "claims",
            "signature",
        }:
            raise ValueError
        req = dict(packet["request"])
        ids = {
            "issuer",
            "audience",
            "principal",
            "task_id",
            "attempt_id",
            "grant_ref",
            "agent",
        }
        extra = set()
        if "worker_scope" in req:
            scope = req["worker_scope"]
            if (type(scope) is not dict or set(scope) != {
                "project_id", "workflow_id", "actor_id", "account_id", "consumer_id"
            } or any(not re.fullmatch(r"[a-zA-Z0-9_.:-]{1,128}", value)
                     for value in scope.values())):
                raise ValueError
            extra.add("worker_scope")
        if req.keys() != ids | extra | {
            "provider",
            "operation",
            "model",
            "prompt",
            "max_input_bytes",
            "max_output_tokens",
            "task_request_sha256",
        }:
            raise ValueError
        if (
            any(not re.fullmatch(r"[A-Za-z0-9_.:-]{1,128}", req[k]) for k in ids)
            or req["issuer"] != verifier.issuer_ref
            or req["audience"] != verifier.expected_audience
            or req["grant_ref"] != req["attempt_id"]
            or req["provider"] != "openrouter"
            or req["operation"] != "agent.execute"
            or not re.fullmatch(r"[A-Za-z0-9_.:/-]{1,256}", req["model"])
            or not re.fullmatch(r"[0-9a-f]{64}", req["task_request_sha256"])
            or type(req["max_input_bytes"]) is not int
            or type(req["max_output_tokens"]) is not int
            or req["max_input_bytes"] <= 0
            or req["max_output_tokens"] <= 0
            or type(req["prompt"]) is not str
            or not 0 < len(req["prompt"].encode("utf-8")) <= req["max_input_bytes"]
        ):
            raise ValueError
        digest = hashlib.sha256(
            json.dumps(
                req, sort_keys=True, separators=(",", ":"), allow_nan=False
            ).encode("ascii")
        ).hexdigest()
        claim = CapabilityClaims(**packet["claims"])
        nonce = hashlib.sha256(req["attempt_id"].encode("ascii")).hexdigest()[:32]
        if claim.nonce != nonce or claim.expires_at - claim.iat > 30:
            raise ValueError
        proof = SignedCapability(claim, bytes.fromhex(packet["signature"]))
        use = UseRequest(
            Binding(
                "local",
                "worker",
                req["task_id"],
                req["principal"],
                req["agent"],
                req["attempt_id"],
                digest,
            ),
            req["grant_ref"],
            operation=req["operation"],
            target_id=req["model"],
            principal_ref=req["principal"],
        )
    except (ValueError, KeyError, TypeError, UnicodeError):
        raise Rejected("invalid_installed_task") from None
    _, expires = verifier.claim(use, proof, time.time())
    return req, expires


def main():
    parser = argparse.ArgumentParser(
        description="Enroll a verified public KiraBridge descriptor from stdin"
    )
    parser.add_argument("--confirmed-fingerprint", required=True)
    args = parser.parse_args()
    if os.geteuid() != 0:
        parser.exit(1, "machine administrator required\n")
    if not re.fullmatch(r"[0-9a-f]{64}", args.confirmed_fingerprint):
        parser.exit(1, "invalid fingerprint\n")
    try:
        with _system_dir() as directory:
            _enroll(
                directory,
                0,
                sys.stdin.buffer.read(_MAX + 1),
                args.confirmed_fingerprint,
            )
    except (OSError, Rejected):
        parser.exit(1, "issuer enrollment refused\n")
    print("KiraBridge issuer enrolled")


if __name__ == "__main__":
    main()
