# Security boundary (implementation)

**Status:** Implemented (this file). Highest authority for “what runs.”  
**Companion to:** `crypto-protocol.md`, `vault-revision.md`, `webauthn-prf.md`, `threat-model.md`  
**Date:** 2026-10-20 (AP-02 streamed-body repair; released packages remain separately pinned)
**Index:** [README.md](README.md)

This document describes what the **running backend + PWA / local app** actually enforce.
It does not restate the crypto protocol. If a sentence here disagrees with
`packages/crypto`, the library and its tests win.

**Standing rules**

1. The server stores the vault. The client owns the vault.
2. Machine-facing raw-secret handoffs are disabled, including after human Allow. No protected production executor is connected. Human vault/import/autofill/recovery remain separate. Previously disclosed credentials are not recalled.
3. Identity is shared (later: MAIP). Authorization stays local. **Today** `application: "n8n"` is **not** cryptographic identity.
4. Small core, strict guarantees, optional extensions.

| Component | Plaintext secrets? | Vault Key? | Own policy? |
|---|---|---|---|
| Desktop client | yes (after unlock) | yes (after unlock) | yes |
| Mobile client | later | later | later |
| Browser extension | limited (unlocked fill) | local only | host match |
| Vault server | no | no | storage auth only |
| Hosting provider | no | no | no (placement only; **no Hosted SKU today**) |
| Agent | no new material through the changed broker path; historical releases copied raw material | no | no |
| Tollgate / Gnom-Hub / MCP | no | no | their domain only; they do not unwrap VK |

Public copy must not exceed this file: **Local-first. Sync optional. Server deiner Wahl.** Desktop = client. Self-host = placement.

---

## 1. Three different proofs

| Proof | Question it answers | Mechanism |
|---|---|---|
| **Authentication** | “This is account X.” | Email + account password → revocable Bearer session |
| **Authorization** | “Account X owns vault Y / device Z.” | Server-side `get_owned_vault`; foreign ids are 404 |
| **Crypto** | “This snapshot is authentic and only an authorized client can decrypt it.” | Client-side AES-GCM, envelopes, sealed manifest |

Authentication is **not** vault decryption. The account password cannot unwrap
a Vault Key **when it differs from the vault password**. Login still sends the
account password to the server (plaintext over HTTPS, then hashed). Creating a
vault refuses an exact match; unlocking an existing vault with a match still
works and warns. A valid session token only authorizes *storage* operations.

**Hosted PWA vs bundled desktop.** A malicious storage operator who also
serves the decrypting JavaScript (same origin `/` + `/api`) can read the vault
password before Argon2id. That is not “the operator does not have the Master
Password.” The desktop app decrypts with **bundled** `frontendDist`; the
sidecar on `:8788` is API. The active-server Zero-Knowledge claim applies to
that bundled client, not to a server-delivered PWA.

The server must never receive or derive: Master Password, Vault Key (VK),
Device Key (DK), Device Wrapping Key (DWK), WebAuthn PRF output, or plaintext
entries / notes / credentials. Request schemas do not accept those fields.

---

## 2. Sessions (Bearer is retained)

The optional Showbox reads public files through a separate GET-only route.
It accepts the two fixed 4AllPass channels. The backend constructs the
upstream request to one pinned HTTPS origin and passes only public media and
manifest types. The player verifies package digests before handing verified
media bytes to browser image and video elements. The feature uses no vault
payload, account headers or account identifiers. The WebView keeps its
existing `connect-src` policy. See [ADR-017](architecture/adr/ADR-017-showbox-content.md).

New central account registrations require 15–256 Unicode code points and a
whole-password check against a pinned, offline common-password snapshot plus
expected whole service/account values. Policy failures return fixed codes,
never the submitted password; the UI explains them in DE/EN. Existing account
login (including older short or listed passwords), local bootstrap and vault
passwords are unchanged. No periodic reset, composition rule, hash migration or
online password lookup is introduced. See [H1 policy/provenance](account-password-policy.md).
This bounded change is not an overall NIST-conformance claim.

The browser sends `Authorization: Bearer <token>` and `X-Device-Id`. The token
is a `secrets.token_urlsafe(32)` value. Redis (or the in-memory test store)
keeps only `HMAC-SHA256(session_secret, token)` → `{user_id, email, device_id}`
with a TTL (default 14 days). Logout deletes that key. Tokens are never logged.

Login and register refuse to mint a session without a well-formed `X-Device-Id`.
`get_current_user` rejects a valid token presented with a different device id.
`X-Device-Id` is **client-asserted** — it is not a WebAuthn proof. A thief who
has both the token and the id can still use the session. A thief who has only
the token cannot.

`DELETE /devices/{id}` revokes every session bound to that device id except the
calling token, so a hard rotate on this device can still commit snapshot `N+1`.

Concurrent logins create independent tokens, each bound to the device id sent
at mint time. Logging out one does not revoke the others. There is no session
fixation: login always mints a new token.

**Why not HttpOnly cookies?**

- The PWA already talks to a same-origin `/api/v1` via a Bearer header.
- A custom `Authorization` header is not sent by a cross-site form POST, so
  classic cookie CSRF does not apply to this design.
- Sessions are already server-revocable (logout / TTL / `is_active`).
- Moving to cookies would require a CSRF token (or equivalent) and a rewrite
  of the client store. That is a later milestone, not a hardening of the
  current boundary.

`sessionStorage` still means XSS can read the account token. That is accepted
in `threat-model.md` (malicious client). The token still cannot decrypt the
vault.

**CSRF:** Bearer authentication is not cookie-authenticated, so CSRF
protection is “the browser will not attach `Authorization` to a foreign form
POST.” SameSite is therefore not the CSRF control here. If cookies are
introduced later, CSRF tokens become mandatory; SameSite alone is not enough.

Production (`profile=server`) refuses to start if `FOURALLPASS_SESSION_SECRET`
is still the insecure default. The **local** profile writes a random secret
into the data directory (`session.secret`, mode 0600) and uses memory sessions.
That secret still cannot unwrap a Vault Key.

**Local profile** (`python -m app.local` / `npm run app`): one origin
`http://127.0.0.1:8788` serves the UI and `/api/v1`. SQLite file in
`~/Library/Application Support/4AllPass/` (macOS), `%APPDATA%\4AllPass\`
(Windows), `~/.local/share/4allpass/` (Linux). Bind is loopback only.
The process still never sees master password, VK, DK, DWK, PRF, or plaintext
entries. FastAPI still has no `/v1/access` token route. Local responses send
`Content-Security-Policy` with `connect-src` equal to this process's loopback
origin (not `http://127.0.0.1:*`). The **desktop webview does not navigate**
to the sidecar. UI is the bundled `frontendDist`. Tauri IPC is not granted to
`http://127.0.0.1:8788/**`. If 8788 is already bound before spawn, the app
refuses to start (foreign process). After spawn, TCP-up on 8788 is not trust:
the listener must be the child we spawned (or a descendant). A bind that wins
the window between the free-port check and our listen is the same refuse.
Own Tauri commands use an explicit AppManifest in normal builds. The `main`
window has the eight human-app commands; `access-prompt` has only `access_decide`.
Other local windows have no own-command permission; no remote capability is
configured. Prompt JS cannot call sidecar/import or emit decision events itself.
The actual prompt submits its decision through Rust. This is a window boundary,
not a device/unlock proof or OS isolation. See [desktop command boundary](desktop-command-boundary.md)
for the matrix, isolated native checks and remaining H2/H4/package limits.

The sidecar is the local API only. Local
Host headers must be loopback (`127.0.0.1` / `localhost` / `::1`).

The bundled desktop's production `connect-src` permits only its own origin,
explicit Tauri IPC schemes and HTTP127.0.0.1:8788; arbitrary loopback ports and
WebSockets are denied. Its main-only native API command separately checks the
parsed, normalized fixed-host/core-port API target and refuses redirects.
Query data and normal encoded credential/endpoint parameters remain supported;
raw/encoded path escapes and fragments are rejected before a connection.
Generic native remote/selfhost storage and HIBP are not accepted by this local
profile; existing HTTPS blocking is not removed. Browser PWA, optional broker
CORS, normal startup, package and H4 entitlements require separate acceptance.
See [the exact H2 profile and isolated checks](desktop-network-boundary.md).

The macOS source profile removes three broad code-signing exceptions after a
private actual WKWebView journey with runtime-signed parent and core. The
package gate checks effective runtime flags and exceptions on both final
executables. This does not upgrade historical adhoc installations or establish
notarization/OS isolation. See [H4 evidence and limits](desktop-runtime-boundary.md).

Local first-run in a **normal browser** skips email and account password.
`POST /api/v1/auth/local` mints a storage session for a singleton row
(`local@127.0.0.1`, no account password hash). That is **authentication for the
blob store**, not vault unlock. The UI never shows that address. Server profile
returns 404 for this route. The **desktop window** does not call that route
(`isTauriShell`): Auth is first, then Create or Unlock. Account password still
cannot unwrap a Vault Key. There is no Welcome screen. Empty vault →
CreateVaultPage (`Ich habe einen Tresor` → restore). Existing vault →
UnlockPage. Access-grant UI shows application / provider / TTL only — not the
secret or a prefix of it.

**I have a vault** on first-run opens a `4allpass-share-v1` file with its share
key, then creates a **new** local vault (new VK, new recovery key) and commits
the decrypted entries under that VK. The share key is not the recovery key.
A printed recovery key without the encrypted blobs cannot recreate the store.

**Streamed request ceiling (AP-02, 20 October 2026).** The body middleware
counts ASGI request bytes before JSON parsing. After the ceiling is exceeded it
sends the fixed 413 response immediately, without awaiting another body frame
or passing the request to the application. HTTP/1.0 and HTTP/1.1 rejections ask
the server to close the unread connection; HTTP/2 receives no hop-by-hop
Connection header. The real local h11 test leaves a chunked upload incomplete
and observes 413 plus EOF within two seconds. Accepted multichunk requests and
transport disconnects retain their existing behavior. Idle/rate limits and
other deployed server/proxy profiles require their own operational checks.
This source repair does not update historical release or installed package bytes.

---

## 3. WebAuthn trust boundary

`POST /vaults/{vault_id}/devices` and `POST …/credentials` store **client-asserted
metadata**. The PWA asks the server for a one-time `publicKey.challenge`
(`POST …/webauthn/challenges`) and consumes it after the ceremony. The server
stores `SHA-256(challenge)`, never the raw bytes after issue, and never sees
PRF output. Consume also checks the `deviceId` the challenge was issued for,
when one was bound. That is ceremony hygiene, not a Vault-Key proof. A failed
consume is `console.warn`’d without challenge bytes, vault ids, or API detail;
unlock still proceeds.

The server still does **not**:

- treat `prfSupported: true` as proof of possession
- mix the challenge into HKDF / DWK
- verify PRF output (it never sees it)

When the PWA posts a registration response (`clientDataJSON` + `attestationObject`
+ the create challenge), the server verifies `fmt=none` attestation, stores the
COSE public key, and sets `verification: "cose_verified"`. A later `consume` of
an assertion verifies the signature against that key and the issued challenge,
and bumps `signCount`.

For a signed assertion, both the server-stored challenge device binding and
any explicitly supplied consume device selector must match the credential's
stored device. Otherwise the route returns the existing 404 before updating
usage. Unbound legacy assertions and unsigned hygiene consumes remain supported;
a 204 alone is not a device-admission receipt. No team-device admission state,
fresh person reauthentication or operation-bound team authorization is added.
See [device assertion binding](device-assertion-binding.md).

`fmt=none` is not hardware attestation. `cose_verified` means **ceremony
integrity**, not “the server unlocked the vault” and not “PRF was checked.”
Rows posted without an attestation remain `client_asserted` / `serverVerified:
false`.

The COSE verifier enforces the same-origin ceremony policy in
`webauthn-prf.md` §2.5. A domain containing `localhost` is never rewritten into
another allowed origin. Only local/development/testing profiles derive literal
HTTP(S) loopback aliases; other server environments use the exact configured
origins and RP ID. Cross-origin iframe ceremonies and foreign `topOrigin` are
rejected for registration and assertion, even with otherwise valid software
signatures. Same-origin responses, including older clients omitting
`crossOrigin` and clients reporting the matching `topOrigin`, remain supported.
These checks are not PRF verification or an enrollment/ownership proof.

`serverVerified` is `true` only when a COSE public key was stored after a
verified registration. It is not a passkey-login proof.

Vault unlock still requires the real authenticator on the client
(`packages/webauthn` + `docs/webauthn-prf.md`). A fabricated
`prf_supported` flag cannot produce a DWK.

---

## 4. Device revocation (do not over-claim)

`DELETE /vaults/{vault_id}/devices/{device_id}` sets `revoked_at` on the device
and its credentials. The response says `revocation: "metadata_only"`.

That is **not** cryptographic erase.

| What DELETE does | What DELETE does not do |
|---|---|
| Sets `revoked_at` | Remove the device envelope from the active snapshot by itself |
| Blocks GET/PUT of the Device-Key Envelope mirror | Increment `vault_key_version` |
| Blocks new credential metadata on that row | Invalidate an already-unwrapped VK cached in a browser |
| Leaves `hasDeviceEnvelope` reflecting the snapshot until the client commits | Bind the account session to a WebAuthn credential |
| Revokes other sessions bound to that device id | Kill the calling session (so rotate can still commit) |

The PWA implements both layers:

| Path | Client | Crypto effect |
|---|---|---|
| **Soft** `revokeDevice` | Metadata DELETE, then commit revision N+1 **without** that device envelope, **same** `vaultKeyVersion` | Device can no longer unwrap via sync; a client that already holds VK still can |
| **Hard** `hardRevokeDevice` | Verify master (+ recovery if present) → VK+1 → re-encrypt entries → rebuild master/recovery **with the same recovery key** (kit still trusted) → omit target → sealed manifest → **CAS commit**, then metadata DELETE | Snapshot N+1 is sealed under VK₂; holders of VK₁ cannot decrypt it |
| **Compromised recovery** `rotateCompromisedRecovery` | Verify master → VK+1 → **new** recovery key → re-encrypt → CAS | Stolen print unwraps VK₁ only; it must not wrap VK₂ |
| **Trusted kit replace** `replaceTrustedRecoveryKey` | Old key must unwrap current recovery envelope → new print, **same** VK | Convenience; not for a stolen kit |

A hard-revoke CAS acknowledged and verified by this client returns a local
`CommittedHardRevoke` receipt before any metadata DELETE/GET. The previous VK
is zeroized; self-revoke also wipes both unlocked entry sets and locks the
returned vault. Local device-record removal is best-effort hygiene. The
productive caller adopts the new vault (or self-locks) before metadata I/O and
clears the rotation form. A metadata failure leaves a fixed DE/EN partial-success
banner visible even while locked. Its check action retries only DELETE/GET;
after an acknowledged DELETE, only GET is repeated. Another hard rotation is
blocked while that reconciliation is pending. Account clear invalidates pending
callbacks; a changed/locked vault context is never reopened by the receipt.
This reconciliation intent is in-memory only and cleared on sign-out/reload;
it is not a durable task or a guarantee for a lost/unverified CAS response.
DELETE remains metadata-only and cannot erase earlier snapshots or copied keys.

Foreign Device Keys are never available to the acting client. This device’s DK is
only rewrapped when it is already recoverable from local material (no new
WebAuthn `get` inside hard revoke). Otherwise the rotated snapshot has no
device envelopes and every device — including this one — re-enrols with the
master password via `enableDeviceUnlockForVault`.

Sessions for the revoked device id are dropped except the caller’s token.
`X-Device-Id` is client-asserted and is **not** a substitute for Vault Key
rotation. A stolen token plus stolen device id can still use the account
session; it cannot decrypt a snapshot sealed under VK₂.

Re-POSTing the same `deviceId` clears `revoked_at`. That is metadata
re-enrolment only. It does not put an envelope back. The server also rejects
commits that re-attach a revoked device’s envelope (HTTP 422).

---

### Recovery after a lost master password

Actual recovery-key unlock immediately offers a new master password (two fields,
Create’s existing mismatch/account-password separation rules) and explicit device
re-enrolment. Writing requires a fresh kit confirmation that unwraps to the current
verified VK; no old master password is needed and a mode flag is not sufficient.
The existing KDF parameters are validated/reused with a fresh salt. The normalized
returned master envelope is cross-checked with the new master key before pin/cache
adoption. This is CAS revision N→N+1 with the same VK/VKversion and unchanged kit/
device envelopes. A separate result buffer prevents stale callback cleanup from
wiping another live key object. Vault/account changes or lock cannot reopen the UI.
No new password/kit/VK is sent to the backend or persisted in offer state.

The device offer only opens existing Devices UI; it issues no automatic ceremony
or revocation. Password replacement does **not** revoke previous VK holders, even
for future snapshots under the unchanged VK. Old snapshots/passwords can still
recover that VK. Kit/key compromise needs the separate rotation path. Lost CAS
responses, physical authenticator/PRF, native package acceptance and complete P05
remain separate. See [recovery lifecycle](recovery.md#pwa-continuation-after-kit-unlock).

## 5. Snapshot atomicity

`POST /vaults/{vault_id}/snapshots`:

1. Serialize writers. Postgres: `SELECT … FOR UPDATE` on the vault row.
   SQLite (local app / default pytest): the engine opens `BEGIN IMMEDIATE`.
   The CAS comparison is the same on both.
2. Compare `expectedRevision` / `revision` against the active snapshot.
3. Reject `vaultKeyVersion` decreases.
4. When `current_revision >= 1`, require `sealedManifest` (stored opaque; not decrypted).
5. Reject any `type == device` envelope whose `device_id` has `revoked_at` set.
6. Insert a new immutable snapshot row (envelopes + entries + sealed
   manifest), then flip `active_snapshot_id`.
7. A unique `(vault_id, revision)` constraint is the last line of defence.
   A colliding write becomes HTTP 409 `revision conflict`, not 500.

Two clients both at revision 10 → 11: exactly one wins; the loser gets 409
with `currentRevision`.

**Reading superseded revisions.** Because step 6 never overwrites, the rows a
commit replaced are still there. `GET /vaults/{vault_id}/revisions` lists them
(`revision`, `vaultKeyVersion`, `createdAt`, `entryCount`, `isActive` — metadata
only; no envelopes, entries, or manifest leave that route), and
`GET /vaults/{vault_id}/revisions/{revision}` returns one of them byte-for-byte.
Both go through `get_owned_vault`, so another account's vault is 404, as is an
unknown revision (`test_history_is_owner_scoped`,
`test_unknown_revision_and_unknown_vault_are_404`).

These are reads, not a second write path. They do not move
`active_snapshot_id` (`test_reading_an_old_revision_does_not_move_the_pointer`)
and the client must not treat one as an advance for its freshness pin —
`assertFreshSnapshot` still refuses an older revision on the normal open path,
which is what stops rollback. **Restoring is a normal forward commit**: the
client re-commits the recovered content as revision N+1 under the current Vault
Key; re-sending the old revision number is the usual 409
(`test_restore_is_a_forward_commit_not_a_rewind`). Nothing is deleted by a
restore — the revision that was live stays stored like every other one.

The server still cannot read any of it. A revision sealed under an earlier
`vault_key_version` is returned as ciphertext nobody holding only the current
Vault Key can open; that is why `vaultKeyVersion` is in the listing
(`test_rotated_revisions_keep_their_own_vault_key_version`), so a client can say
so plainly instead of failing with a decryption error. This exposes no plaintext
that a session could not already fetch from the active snapshot.

The PWA surfaces this under **Einstellungen → Sicherheit → Frühere Stände**
(`docs/ui-map.md` V7.3), not on the desk. `openHistoricEntries` is deliberately
not `openSnapshot`: it verifies the sealed manifest bound to that older
revision, but never calls `savePin` and never writes the offline cache, so
reading history cannot become the rollback `assertFreshSnapshot` exists to
refuse — including when the read fails
(`vault-session.history.test.ts`). The preview lists titles and usernames only;
passwords are never rendered there. Restore goes through the ordinary
`commitEntries` path, so it is revision N+1 under the current VK.

Same serialization when the two payloads differ in `vaultKeyVersion` (a normal
same-VK commit vs a hard-revoke VK++ on the same `expectedRevision`). Measured
in `test_concurrent_same_vk_commit_and_hard_revoke_one_wins`: statuses are
`{200, 409}`; the live head is whichever payload held the lock — either VK₁
with both device envelopes, or VK₂ without the revoked device’s envelope. There
is no mixed-version snapshot. The loser retries on `currentRevision` and must
send `vaultKeyVersion >=` the live value (a same-VK retry after a VK++ win is
HTTP 422). The server still does not open envelopes; “rebuild under VK₂” is a
client duty.

A Device-Key Envelope mirror PUT with `expectedRevision: N` racing a snapshot
`N→N+1` is the same CAS pointer: the PUT is 200 only if it still sees revision
N, otherwise 409 (`test_concurrent_snapshot_commit_and_stale_mirror_put`).
After an omit-envelope commit, GET of that mirror is 404 and PUT at the new
head is 409 (`test_concurrent_omit_envelope_commit_and_mirror_put`). The PWA
order (commit, then PUT) is the one that lands a mirror on the live head.

The server does not open the sealed manifest. It stores the client-supplied
object and returns it unchanged. The client verifies it under VK
(`verifySnapshotManifest`) before pinning `revisionFromManifest`.

The PWA saves that prepared pin only after the complete entry integrity pass,
plaintext decoding and sorting succeed. A failed open does not advance the
revision or manifest digest and does not prevent retrying the previous honest
state. The digest comes from the exact verified manifest result; the content
pass uses its verified record copies. Valid higher states still advance the pin
and actual rollback remains refused. The final local freshness check is not an
atomic cross-tab compare-and-set.

Once the local pin stores a `manifestDigest`, a later `GET` that omits
`sealedManifest` is `IntegrityError` — even if the claimed `revision` is
higher. That is not an advance. The pin is not rewritten. Unlock decrypts the
records `verifySnapshotManifest` returned, not a second copy of the GET
payload. A first pin without a digest (legacy snapshot, no manifest yet) still
pins the server integers only after successful content opening; those legacy
integers are not cryptographically authenticated. After the first verified
manifest that path is closed. History does not write the pin; cache persistence
still follows successful opening and remains best-effort.

---

## 6. Remaining limitations (honest)

- WebAuthn COSE verification is ceremony integrity (`fmt=none` + assertion
  signature). It is not PRF verification and does not wrap a Vault Key.
  A challenge issued before hard-revoke does not survive metadata DELETE:
  delayed `POST …/challenges/{id}/consume` is HTTP 404 (`credential not found`)
  once `device.revoked_at` or `credential.revoked_at` is set
  (`test_assert_after_hard_revoke_is_not_found`). Between the VK++ snapshot
  commit and that DELETE there is a window where consume can still return 204;
  that is still not unwrap of VK₂.
- Hard revoke does not rewrap foreign device envelopes (or this device’s when
  the DK needs a WebAuthn ceremony); those devices re-enrol after master unlock.
- Account session is bound to a client-asserted `X-Device-Id`, not to a
  WebAuthn credential. Stolen token + stolen device id still works. A VK++
  snapshot alone does **not** drop other sessions; metadata `DELETE /devices`
  does (`test_hard_revoke_snapshot_does_not_kill_sessions_until_metadata_delete`).
  Re-POSTing the same `deviceId` after revoke is one row (`uq_devices_vault_device_id`);
  two concurrent re-enrols both 200 (`test_concurrent_reenrol_same_device_id_one_row`).
- Device-Key Envelope mirror is gated on the active snapshot: PUT requires
  `expectedRevision` and a matching device envelope; GET refuses a missing
  envelope (404) or a stale `deviceKeyVersion` (409). The PWA commits the
  snapshot first, then PUTs the mirror with that revision.
- Bearer token lives in `sessionStorage` (XSS = account takeover, not vault
  plaintext by itself).
- Rate limits are per-IP counters, not a full abuse platform.
- Soft `DELETE` remains `metadata_only` — it is not cryptographic erase.
  **Interim write guard (AP-E03-P04):** a session whose device id has a revoked
  `Device` row in the addressed vault may still read (snapshot, revisions,
  recovery) but receives HTTP 403 for every mutation: snapshot commit, device
  POST (including its own re-enrol), device DELETE, credentials POST,
  Device-Key-Envelope PUT, and both WebAuthn challenge routes. Ownership stays
  first: foreign vaults are 404. A device revoked in vault A can still write
  vault B, and a device without a row (legacy or newly claimed id) still writes
  — the bearer-only gap and ADR-015 §3 (signed writes) remain open. An active
  device may still re-enrol a revoked id; only the revoked device itself is
  blocked. The guard takes the vault row lock before the revoked check
  (`backend/app/db/locking.py`; Postgres `SELECT … FOR UPDATE`, SQLite
  `BEGIN IMMEDIATE`), so revoke and admitted mutations serialize instead of a
  get-then-act window. `POST /local/adopt-local-vault` locks all local vaults in
  sorted order and checks the session device for a revoked row in any of them
  before transferring ownership; a row whose owner changed under the lock
  produces 409 `local_vault_changed` and no partial transfer. The write guard
  also re-reads the owner under the lock, so an old-owner session that waited
  while a transfer committed gets 404 instead of writing a stale-owned row.
  Session revocation itself remains user+device-global: revoking in vault A
  invalidates the device's existing sessions for vault B too; login and a fresh
  vault-B write still work because the write guard is vault-scoped. Covered by
  `backend/tests/security/test_revoked_device_writes.py` and
  `backend/tests/test_local.py`.

  Deutsch: Ein `DELETE /devices/{id}` bleibt reine Metadaten-Revokation, kein
  kryptografisches Löschen. Als Zwischenschritt darf eine Session, deren
  Geräte-ID im betroffenen Vault eine revozierte `Device`-Zeile hat, weiterhin
  **lesen** (Snapshot, Revisionen, Recovery), aber **keine Mutation** mehr
  ausführen: Snapshot-Commit, Device-POST (auch das eigene Re-Enrol), Device-
  DELETE, Credential-POST, Device-Key-Envelope-PUT und beide WebAuthn-Challenge-
  Routen antworten mit 403. Fremde Vaults bleiben 404. Ein in Vault A
  revoziertes Gerät darf Vault B weiter beschreiben; ein Gerät ohne Zeile
  (Legacy oder neu behauptete ID) schreibt weiter — diese Bearer-Lücke und
  ADR-015 §3 (signierte Writes) bleiben offen. Ein aktives Gerät darf eine
  revozierte ID weiterhin neu einschreiben; nur das revozierte Gerät selbst ist
  blockiert. Belegt durch `backend/tests/security/test_revoked_device_writes.py`.
- The PWA caches the last **verified wire** snapshot in IndexedDB for offline
  unlock. The pin still applies. Plaintext and the Vault Key are not cached.
  Snapshot-cache and device-unlock-record loads, saves and removals succeed
  only after the IndexedDB transaction completes. A successful request alone
  is not a commit: transaction aborts and errors reject the store operation.
  Online unlock still treats snapshot-cache saves as best-effort; a cache
  failure does not invalidate an already verified online snapshot. Failed
  offline loads do not return a snapshot. This is a transaction-completion
  guarantee, not protection against browser eviction, disk loss or power failure.
  Device records keep their existing PRF/largeBlob/UV-local security rank.
  See `scripts/verify-indexeddb-transactions.mjs` for the isolated real-browser
  commit/abort probe; it does not perform an authenticator ceremony.
- The Chromium, Firefox, and **macOS Safari** extension decrypts on-device via
  `@4allpass/crypto`. Unlock uses the same open order as the PWA: freshness pin
  (`chrome.storage.local`) → unwrap → sealed manifest → decrypt the records
  verification returned. Unlocked entries sit in service-worker memory until
  Lock, 5 minutes idle, or worker eviction — not in extension storage. Closing
  the popup does not lock (shortcut fill still works until idle). Fill matching
  uses the entry URL host first, then a high-confidence provider bridge from
  the stored URL (a `providerId` tag cannot override a conflicting host). A
  TLD-only saved host (`https://com`) does not suffix-match. Shared-parent
  hosts (`github.io`, `vercel.app`, …) do not suffix-match either. An HTTPS
  vault URL is not filled into `http://` of the same host (loopback HTTP is
  allowed). The content script refuses a fill whose `expectedOrigin` is not
  `location.origin`, so a tab that navigated after matching does not receive
  the password. The popup may show a provider/kind **suggestion** from URL +
  field *names* + title (`detectSetup` in `@4allpass/providers`). Field values
  are not inputs. A single env-style name (`OPENAI_API_KEY`) is not high
  confidence. Filling still requires **Auswählen / Fill**. API-key fill needs
  the page host itself to resolve to the provider at `detectSetup` confidence
  ≥ 0.95 (`domainHit`), not only a field name, and uses only vault rows with
  `kind: "api"` for that provider, into the named field, still with
  `expectedOrigin`. A suggestion is bound to the tab, exact URL and host where
  it was shown; `accept-suggestion` refuses a tab switch or navigation. A
  field-only `openai_api_key` on a foreign origin is never filled. Privileged
  extension messages (`unlock`,
  `fill-tab`, `suggest-active`, `accept-suggestion`, …) from a content-script
  sender (`sender.tab`) are rejected. After a successful
  fill, the page JavaScript can read the input (`input.value`, listeners).
  That is the **final autofill trust boundary**, not a 4AllPass bug — the
  website never receives the vault, only field values in its own DOM.
  DevicesPanel treats missing `getClientCapabilities` PRF as unproven, not as
  “PRF exists” because `PublicKeyCredential` is present. JavaScript cannot
  securely zeroize strings. iOS Safari Web Extension and system Password
  AutoFill are not shipped.
- Native browser import copies Login Data / key4.db into an owner-only temp
  dir (`0700`), removes the copy tree without following symbolic links or
  overwriting hardlink targets, and zeroizes Keychain /
  Firefox key material after use. `BrowserLogin` Debug prints `***` for the
  password. JavaScript still receives plaintext passwords over Tauri IPC for
  the import-review UI (no password column in the list). Temporary-tree removal
  is best-effort, not physical secure erasure. It uses `std::fs::remove_dir_all`
  instead of a custom path-following overwrite walk; same-user manipulation is
  not an OS isolation boundary.
- CSV file import reads complete logical records before building its review.
  Quoted line breaks, escaped quotes and significant password whitespace remain
  field content. Malformed quotes or records with a different column count
  refuse the entire file with fixed DE/EN feedback that does not echo input;
  an accepted prefix is not offered as a partial import. Byte-size ceilings and
  actual native browser-profile import acceptance remain separate P06 work.
- AES-GCM nonce budget (`SEALS_PER_KEY_MAX` ≈ 2^32) is **policy**, not a
  persistent per-VK counter. Human-scale edits are far below it. Automated
  high-volume writers must rotate the Vault Key themselves (F-25).
- Copied passwords and recovery keys go to the OS clipboard. The PWA overwrites
  that clipboard after 30s and on lock **if** it still matches. Other apps may
  already have read it. No clipboard-read permission → no overwrite.
- After unlock, the vault desk may check passwords against Have I Been Pwned
  range API: only the first 5 hex chars of SHA-1(password), with `Add-Padding`.
  The 4AllPass server never receives the password or the hash. Offline, the
  “leaked” category is skipped. This is not a cryptographic proof.
- Earlier-state review and forward restore are available under **Settings →
  Security → Earlier states** (§5) while the vault is unlocked. The preview
  shows titles and usernames, never passwords; restoring writes revision N+1
  and preserves previous snapshots. A revision sealed under a different Vault
  Key cannot be opened with the current key; the panel reports it as unreadable.
  This panel is separate from the damaged-head recovery action below.
- A stolen **account session** (Bearer token) can wipe access to a vault
  without ever knowing the vault password. `POST …/snapshots` (§5) requires
  `sealedManifest` to be *present*, but the server stores it opaque and
  never verifies it was actually sealed under the real VK — only the client
  does that, on open (`verifySnapshotManifest`). So a token thief who cannot
  decrypt anything can still commit a syntactically valid, garbage/empty
  snapshot and CAS-flip `active_snapshot_id` to it. The legitimate owner's
  next open then correctly fails closed (`IntegrityError`, §6 above) rather
  than showing tampered data. After a failed master-password unlock, the
  Unlock page offers an explicit search for an intact older state, using
  that state's own master envelope. The user must separately accept recovery,
  which writes a new revision above the damaged head (ADR-015 §2), without
  silently rewinding the freshness pin. This needs valid account/owner access,
  an available intact revision decryptable with the entered master password,
  and an accepted forward commit. Missing history or keys, a higher head
  `vaultKeyVersion`, or a concurrent head change can prevent recovery. This
  mitigates the impact; it does not by itself prevent token-authorized writes or
  guarantee restoration. Closing the write-authorization gap needs cryptographic
  proof tied to the VK, not just a well-formed request from a valid session.
  **ADR-015 §3 (signed writes, update 2026-11-13):** that proof now exists in
  code for *some* routes on a v2 vault — an Ed25519 keypair derived from the
  VK (`HKDF-SHA256(VK, …)`), with only the **public** key registered
  server-side. Snapshot commit, device POST/bootstrap/rotation, credentials
  POST and the Device-Key-Envelope PUT carry a detached signature over the
  canonical request bytes (vaultId, route, revision, `vaultKeyVersion`,
  `sealedManifestDigest`); the server verifies it before accepting the write
  and rejects a syntactically valid but wrongly/un-signed commit with
  `write_signature_invalid` —
  `backend/tests/test_signed_writes.py::test_negative_signature_nonce_and_grant`
  is exactly the attack from this section, for those routes. Device DELETE
  (revoke) and both WebAuthn challenge routes stay **unsigned by design**
  (ADR-015, PR #291) — `test_self_revoke_keep_token_blocks_write_and_replay`
  shows an unsigned v2 device DELETE still succeeds on a bearer token alone,
  so a stolen session can still revoke a device/its sessions without VK
  possession even with the flag on. It is gated behind
  `FOURALLPASS_SIGNED_WRITES_ENABLED` (default **off**) and only applies to
  newly created v2 vaults (PR #291); existing v1 vaults — the default for
  every vault today — are still exactly as described above: the server does
  not verify `sealedManifest` on any route. The client half (deriving and using that
  Ed25519 key in the PWA/desktop) is drafted but not merged (PR #293, #296):
  a real WKWebView PKCS#8-seed import does not round-trip
  (`tools/wk-ed25519-probe-evidence.json` in that draft), so v2 stays
  fail-closed on that runtime rather than shipping a silently-broken signer.
  Until that is resolved and the flag defaults on, treat this section as
  still accurate for the vaults real users have.
  The local recovery selection binds the requested vault/revision, key generation
  and the digest of its verified historic manifest. Confirmation checks the
  refetched revision against that selection, verifies the old manifest and all
  entry contents again, then copies the verifier's normalized envelopes/entries
  into the forward commit. A missing/changed selected manifest or tampered record
  is rejected before writing; rejected checks do not move the pin/cache. Legacy history
  without a manifest keeps its existing per-entry checks and has no authenticated
  complete record-set commitment. No server write proof or new crypto is added.
- Selective item share is a portable snapshot (`4allpass-share-v1`) plus a
  recovery-encoded share key. It is not uploaded. It does not wrap to a foreign
  Device Key. A copy already given cannot be remotely revoked. See
  [`docs/sharing.md`](sharing.md).

Hard Vault Key rotation in the PWA is implemented (`hardRevokeDevice`) and
exposed as “Rotate vault key” on the devices panel. The Device-Key Envelope
mirror is CAS-tied to `active_revision`. WebAuthn challenges are server-issued
and single-use. Assertions and `fmt=none` registrations are COSE-verified
against that challenge when the PWA sends the authenticator response. That is
ceremony integrity, not a replacement for client-side PRF.

The desktop app (`src-tauri/`, `docs/desktop.md`) loads the same frontend in
a Tauri WKWebView. Measured on macOS 15.7 / this build
(`GET /api/v1/local/webview-caps` after UI boot): `PublicKeyCredential` and
`credentials.create` exist; `isUserVerifyingPlatformAuthenticatorAvailable`
is **false**; `prf` is **null** (no `getClientCapabilities` report). That is
not a successful PRF ceremony. Master-password and recovery-key unlock are
the supported paths in `4AllPass.app`. Do not claim Touch ID / passkey unlock
until a ceremony returns PRF. No new wrap protocol (no “Tauri biometrics
envelope”). Hiding the window to the tray does **not** lock the vault (the
access broker still needs the unlocked process). Inactivity auto-lock does
**not** run in the desktop app. **Launch at login** (Settings, default off)
starts the process hidden in the tray. It does not unwrap the Vault Key, does
not skip the password, and does not auto-allow. A cold start after login is
LOCKED until the user unlocks. The desktop vault locks on **manual Lock** and
on **system sleep**. Screen lock, tray hide, inactivity, and switching to the
browser do **not** lock. A >5s wall-clock stall used to emit `desktop-lock`;
macOS App Nap suspends the process while Chrome is in front, so that path
zeroized the Vault Key by mistake and is gone. Sleep instead uses the OS
signal itself: `src-tauri/src/sleep.rs` observes
`NSWorkspaceWillSleepNotification` (macOS only — Windows
`WM_POWERBROADCAST` and Linux logind `PrepareForSleep` are not wired) and
emits `desktop-lock`, which `modules/app-shell` turns into the normal lock.
The UI calls the same lock path and zeroizes the in-process Vault Key as well as
JS allows. A pending access prompt is denied. That is not FileVault and not
hibernation-safe: the event has to reach the WKWebView process, and if the
machine suspends first the lock lands on wake instead — before the vault is
usable again, but after VK has spent the sleep in RAM. Sleep-lock raises the
bar for a stolen sleeping laptop; it does not defeat a RAM attack on one.
Historically, a v1 access request opened a small always-on-top Allow / Deny
prompt containing only application / provider / scope / TTL; the unlocked main
webview then issued material. That is not the current source behavior. Current
machine requests are denied before a credential request can enter the queue
(§7); the remaining historical prompt is not a protected executor.

---

### Desktop OpenRouter key check

The native batch checker refuses a mismatch between the OpenRouter prefix
and the selected provider before any network call. It never switches providers
automatically. A prefix alone does not establish validity.

After an explicit check in the unlocked desktop vault, the native client sends
the selected key as a Bearer header to the [OpenRouter key endpoint](https://openrouter.ai/docs/api_reference/limits)
using `GET https://openrouter.ai/api/v1/key`. Redirects are disabled. The check
uses the HTTP status only and discards the body. A 200 confirms acceptance at
that moment. It establishes no remaining credits, expiry, model access or
budget authorization. The check does not create an agent grant.

## 7. Machine access: fail closed

In this source, both the Python sidecar and Node development relay deny
`POST /v1/access/request` with `handoff_unavailable` after existing token/origin
checks. Omitted, `raw_secret` and `mediated` requests cannot queue a credential
handoff. The core policy exposes no available handoff mode. `issueGrant`
refuses to mint a grant for any mode outside that set. Parser and policy share
one omitted default (`mediated`), so an omitted handoff cannot become
`raw_secret` if a mode is reopened later. The frontend grant adapter never reads
`entry.password`; reading or approving even a stale grant returns a denial. A
stale UI decision is projected to a fixed denial before relay output, and the
access client rejects old `approved`/`access_token` responses.
The Access tab explains this blocked state in DE/EN. Human copying/autofill is
not silently converted into an agent access channel.

The historical v1 implementation attached the actual vault entry password as
`access_token`. This was not a newly minted short-lived provider token. TTL only
limited later handoffs; neither this change nor TTL revokes a provider copy or
session already issued. Public v0.1.2-rc.2 artifacts are pinned to `60eef0a` and
still contain that historical implementation. This source change is not a new
release or evidence that installed copies have changed.

### Protected executor building block (not a running product connection)

`protected_executor/` implements one fixed synthetic `demo.quota.read` contract,
G-01 project/workflow/task/actor/consumer/attempt/content binding, private grant
expiry/revocation checks, a real TollGate local dispatch adapter and a strict
positive response schema. No caller URL, headers, method, export, echo or generic
provider payload is accepted. Only bounded integer `remaining` and enum `window`
can leave the core; redirect/unknown/duplicate fields and unbounded bodies fail.
Transport exceptions and provider bodies never become general tool errors.
It has no production HTTP/CLI/server entry point, credential file or vault bridge.

**Additional binding-core hardening (source only):** Normal ExecutorCore calls
without a supported host now fail `protected_host_unavailable` before lookup.
There is no production host. Only an explicit fixed-secret SyntheticHostCapability
can run synthetic tests. Metadata-only versioned ProtectedGrant/UseRequest bind
consumer, configured origin/principal references, exact target/operation,
request hash, grant version, consent reference and lifecycle. Version/time types
are strict; nonfinite/bool timestamps are refused before expiry comparisons.
All binding/hash/lifetime checks repeat at actual dispatch; a duplicate callback
cannot send twice. Public DTOs/trust flags/old material callbacks cannot activate
a host. The synthetic nominal type is not OS isolation or authenticated identity;
no real secret enters it. See [DE/EN contract](../protected_executor/README.md).

**Unmet production prerequisite:** a secret execution boundary inaccessible to
the connected agent, including its file, shell, process/debug and descendant
paths, plus a trusted vault-to-executor transfer and KB-C02 origin binding. The
current local runtime shares the human macOS UID and grants shell/project access;
a second process or a mode-0600 file under that UID does not prove isolation.
No new OS account, sudo, broad permission change or plaintext backend store was
created. The normal opaque vault backend still never decrypts entries.

The actual TollGate core orders dispatch with its persistent workflow stop and
reservations. Its zero-cost quote here is exclusively synthetic, not a paid
provider budget promise. A disconnected gate denies before reading material.
Dummy tests prove this limited building block, not protected browser login or
production secret isolation. Browser/DOM/cookie/session export protection FP-C03
remains unimplemented; do not give an agent an unrestricted browser with secrets.

See [the cause and acceptance record](PROTECTED-ACCESS-20261018.md).

### Optional broker client status — 20 October 2026

The existing optional frontend poll helper starts `connecting`, and reports
`live` only after a successful empty 204 or a 200 response with the existing
request envelope. Failed HTTP/malformed responses report an error; a successful
retry clears it. Disconnect/reconnect suppresses old in-flight deliveries,
including synchronous disconnect by a status subscriber. The existing component
uses DE/EN connection guidance rather than displaying raw transport exceptions.

This is transport availability from the last accepted poll, not fresh peer,
model, person, device or vault-unlock authentication. A later stalled request
has no freshness lease here; this state cannot authorize a suite connection
ring or unlock pulse. It grants no access and does not replace the currently
blocked machine-access surface with a connection recipe.

### Package release guard — source preparation, 19 October 2026

The existing `scripts/check-release-license.py --sidecar` startup check now also
requires eight actual loopback requests to the started candidate: omitted,
`raw_secret`, and `mediated` handoffs must return only the fixed
`denied` / `handoff_unavailable` response. Missing/wrong pairing tokens and
foreign, `null`, or same-origin browser origins must remain rejected. Additional
fields, material, redirects and malformed/oversized responses fail the check;
provider bodies and exception text are not printed. Requests bypass environment
proxies and use bounded reads/deadlines, a fixed synthetic pairing token, minimal
child environment and temporary data directory/cwd, not a user's `.env` or keys.

`packaged_machine_handoff_deny_v1=true` and all eight named checks are recorded
only after the probe succeeds. Reused evidence must match source, binary and
LICENSE hashes **and** contain this new check; old health/UI/favicon-only records
do not qualify. This guard is not itself a freshly built/released artifact,
protected login, OS isolation, human autofill/recovery test or third-party audit.
Historical release records are retained. Public `v0.1.2-rc.2` / `60eef0a` does not
gain this behavior from a source change. See the [current short check](two-minute-demo.md).

### Storage destination and session scope

A storage session is scoped to the requesting transport and API base. The local desktop
bridge and an explicitly configured HTTP endpoint have distinct scopes. The client
ignores legacy unbound values, rejects late sign-in results after a destination change,
and refuses HTTP redirects. Switching servers waits for the previous logout. Failed
logout clears the in-memory session but does not prove remote revocation.
Desktop storage remains persistent. This change does not erase historical copies.

### Device revocation after restart

Only after an acknowledged rotation does the client record the target device ID and pending phase. A digest partitions the local record by storage origin, account, vault and current device. It is not proof of identity. Recovery requires user interaction and a matching current server device record with no device envelope before any outstanding DELETE. Already revoked devices require readback only. No passwords, keys, or session data are journaled. Loss of local storage, a crash before the receipt is recorded, or an unconfirmed rotation requires separate reconciliation. Revocation does not erase existing copies.

A successful owner-initiated OpenRouter check offers a TollGate account selector derived only from provider, vault ID, revision and entry ID. Its scope ends with the revision. It conveys no access, key material, budget or authority to call a model.

### OpenCode 2 on macOS
The owner can explicitly import the unique active OpenRouter key from the private local OpenCode database in Security settings. Only the main desktop window can invoke this fixed-source reader. The native check contacts OpenRouter directly and checks for rotation before returning the value to the local vault view. The ordinary encrypted save checks the original unlocked snapshot. Existing entries including trash are preserved. No clipboard or export file is involved. A successful status check alone does not grant model access.

### Dedicated KirOS catalog review in macOS source
The old HTTP broker and its pairing token still never release credentials. This separate
main-window integration uses two native commands and private child pipes. Only the owner
can select a validated OpenRouter entry from the unlocked snapshot. A native offer sends
its public versioned reference to the embedded supervisor. The Debian KirOS process uses
its own verified KiraBridge session on the configured SSH host. Its task is bound to the
Berlin date, stable task ID, model and one of two fixed prompts about price differences.
No arbitrary text, tools, URLs or provider selection come from the remote worker.

The main webview checks the same unlocked object, selection and revision again before
supplying the key to native code. An offer expires after 12 seconds and is consumed once.
The embedded supervisor reserves 500 micro-USD in the existing TollGate workflow, verifies
the project journal, and writes the dispatch request only from inside the real dispatch
callback. Native code independently reconstructs the exact allowed request. Only native
4AllPass contacts OpenRouter, with redirects disabled, no provider fallback, 128 completion
tokens and fixed price ceilings. The reservation is an application control, not a provider
billing guarantee. A dispatch already authorized can finish after lock or pause.

Only selected answer, generation, model, token and cost fields return over the private
pipe. Generation ID, model and cost must match the independent generation lookup.
The journal rounds up to whole micro-USD. A missing receipt never authorizes replay.
Inspect the local order directory and the original TollGate attempt after a failure.
A missing final cost holds the reservation. Preserve the journal and reconcile manually.
The remote worker receives the short answer and evidence only after settlement.
The desktop stores neither a plaintext vault key nor an API credential in its job files.

The owner controls the Mac runtime, Python environment, SSH configuration, TollGate
source and journal. These are trusted local components. This does not isolate a malicious
process with the same OS identity or debugging privileges. Only use a trusted owner host.
No API keys in the gate configuration. See protected_executor/KIROS.md for prerequisites.
An installed release without both native commands cannot use this connection.

### Development candidate after PR 353

The local account, vault, device and recovery APIs require a per-launch desktop capability.
The desktop passes it over a private child pipe. Legacy local browser clients cannot use
these APIs. Public health and campaign metadata remain separate. The broker retains its
own authentication. A process credential is no proof of device integrity or user presence.
The candidate restricts fill to an explicit URL origin and credential class. Production
registration requires FOURALLPASS_REGISTRATION_ENABLED=true. Interactive schema docs
are disabled under FOURALLPASS_ENVIRONMENT=production.

The server learns opaque entry IDs that are currently in trash, the expiry timestamp,
and suppression IDs after cleanup. Erasure modifies previously sealed history only through
a separate coordinated operation. Older descriptions of immutable snapshots apply
outside that operation. The service can advance an authorized schedule without
an unlocked client. A malicious storage operator could retain previous data or
apply a supplied successor early. The server clock, durable writes, scheduler
availability and backup custody remain trusted operational boundaries.
Current credentials, access digest and the selected historical digest must
verify before forward repair. See [retention, migration and limits](trash-and-recovery.md).
