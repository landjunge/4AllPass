# Owner-reviewed KirOS CLI (source contract only)

Separate from the fixed daily housekeeper broker. The owner selects an exact
free model and submits one bounded text-only request. The envelope contains no
key, URL, account, budget grant, tools or authorization. The owner must see and
explicitly approve its exact prompt/model and selected vault account in the
unlocked native 4AllPass UI; only the trusted host may invoke the gate. The
digest is a binding, not authorization.

The separate TollGate project/workflow/actor require an independently configured
owner-approved budget and exact account vault reference. No grant is created by
this code. Price cap is zero with fallback disabled. Gate fixtures use genuine
TollGate isolated journal and simulated provider outcomes; paid or unresolved
outcomes never produce a success receipt. No key is supplied to the gate. A
trusted native transport must independently verify model, generation and cost
before settlement. Attempt replay is denied by the journal.

**Not a production route**: native UI and transport are not yet integrated.
Do not enable a dispatcher or use the housekeeper grant. No actual provider call,
credentials, budget or installation was used in these tests.
