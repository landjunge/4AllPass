# Owner-reviewed KirOS CLI

Separate from the fixed daily housekeeper broker. The owner selects an exact
model and submits one bounded text-only request. The envelope contains no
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
a separately approved project `kiros-cli-owner` and workflow
`owner-reviewed-chat`, actor `kiros-cli-owner` and consumer `kiros`.
The designated TollGate account's OpenRouter vault reference must match the
current verified 4AllPass entry. Nothing in this route creates a grant, changes
a budget or uses the housekeeper account assignment. Missing configuration
fails closed. Runtime trust is the local OS owner and unlocked native vault;
the request folder is not a cross-user network API.

## Funding and model selection

The project and actor limits are ceilings. Both a zero and a positive
ceiling permit a zero-cost request. A paid Flash request reserves 500
micro-USD in the same journal before dispatch. The provider price limits
are USD 0.05 and 0.24 per million input and output tokens. Output is
limited to 128 tokens and fallback is disabled. Choose Flash with
`kiros vault request --model deepseek/deepseek-v4.1-flash`.

The desktop checks the selected key's limit and available account credits
before a paid dispatch. A key without permission to view account credits
cannot run the paid offer. [OpenRouter limits](https://openrouter.ai/docs/api_reference/limits)
describe the difference. Free requests do not need a credit lookup.
A freeze, incident, stopped workflow, stale vault revision, missing binding
or unconfirmed dispatch still prevents a new request as applicable.
The client never tops up an account or changes project limits.

## Request and review

`printf 'Hello' | kiros vault request --model particle-ai/particle-1:free`
returns a request ID and pending state. At the verified OpenRouter entry in
4AllPass, choose KirOS CLI – Einzelauftrag, enter that ID and inspect the
exact prompt/model. Explicitly approve only that single request. Locking or
editing the vault invalidates the displayed approval. Approval expires.
`kiros vault status ID` reads the receipt; a dispatched, unconfirmed request
is never replayed. A model-specific cap, disabled fallback and fixed HTTPS provider
endpoint are enforced natively; independent generation evidence is required
before a response is released. Unexpected cost is recorded as a TollGate
incident, not accepted as a successful response.

## Acceptance

Subprocess fixture exercises the actual CLI launcher, embedded gate protocol
and real isolated TollGate journal using fictitious provider responses. It
asserts no dispatch without approval, exact payload and a correlated receipt.
For live acceptance, compare the CLI receipt to the matching journal entry.
Record the model, charge, settlement and whether the expected answer arrived.
Keep keys and vault references out of logs. Do not retry an uncertain call.
