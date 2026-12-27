# Owner-reviewed KirOS CLI (native source, not packaged)

Separate from the fixed daily housekeeper broker. The owner selects an exact
free model and submits one bounded text-only request. The envelope contains no
key, URL, account, budget grant, tools or authorization. The unlocked native
4AllPass UI displays the prompt/model for explicit single-request owner approval.
Only the trusted main window may invoke the new commands. The native offer
holds the exact request and account; the gate's digest binds it independently.
No daily permission is inherited.

## Separate owner provisioning

The installer/owner must provision a **private** macOS directory
`~/.local/share/kiros/cli-gate` (0700), containing:
- `requests` (0700)
- a compatible trusted TollGate Python source at `tollgate-src` (0700)
- a Python environment at `venv/bin/python`
- `profile.json` (0600), with exactly the fields `version` =
  `kiros-cli-owner-v1`, `account_id` = the designated TollGate account ID,
  and `project_journal_id` = the configured project's journal ID.

Use the existing TollGate controls, not this gate, to configure the account and
a separately approved **zero-dollar** project `kiros-cli-owner` and workflow
`owner-reviewed-chat`, actor `kiros-cli-owner` and consumer `kiros`.
The designated TollGate account's OpenRouter vault reference must match the
current verified 4AllPass entry. Nothing in this route creates a grant, changes
a budget or uses the housekeeper account assignment. Missing configuration
fails closed. Runtime trust is the local OS owner and unlocked native vault;
the request folder is not a cross-user network API.

## Request and review

`printf 'Hello' | kiros vault request --model particle-ai/particle-1:free`
returns a request ID and pending state. At the verified OpenRouter entry in
4AllPass, choose KirOS CLI – Einzelauftrag, enter that ID and inspect the
exact prompt/model. Explicitly approve only that single request. Locking or
editing the vault invalidates the displayed approval. Approval expires.
`kiros vault status ID` reads the receipt; a dispatched, unconfirmed request
is never replayed. A zero-cost cap, disabled fallback and fixed HTTPS provider
endpoint are enforced natively; independent generation evidence is required
before a response is released. Unexpected cost is recorded as a TollGate
incident, not accepted as a successful response.

## Acceptance

Subprocess fixture exercises the actual CLI launcher, embedded gate protocol
and real isolated TollGate journal using fictitious provider responses. It
asserts no dispatch without approval, exact payload and a correlated receipt.
Native source has been wired into the main-window ACL, but a package build and
actual macOS owner acceptance are still required. No real API key, provider
call, live grant, budget change or installation was used.
