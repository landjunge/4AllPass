# KirOS and 4AllPass daily review

This connection requires the matching 4AllPass shell and frontend, the KirOS
scripts/housekeeper role on Debian and an existing owner-approved TollGate budget.
No release is installed by these sources.

The owner directory `~/.local/share/kiros/housekeeper-gate` must be a real private
directory (0700). It contains a trusted Python 3.11+ environment at
`venv/bin/python`, a pinned compatible TollGate tree under `tollgate-src/tollgate`
(VAULT_CHAT and the project journal API), and private `profile.json` copied from
the owner's existing KirOS role with the SSH alias added. Required fields:

- `ssh_alias` is a preconfigured SSH alias with pinned host verification and
  unattended access. The supervisor clears inherited environment variables.
- `project`, `workflow`, `project_journal_id`, `actor`, `consumer`, `account_id`,
  `limit_microusd` must match the existing approved lane. No budget is created here.
- `role` is housekeeper, `session` is the issued kiros-hausmeister identity.
  `provider` is openrouter, `model` is deepseek/deepseek-v4.1-flash.
- The TollGate account must point to the exact public reference shown by 4AllPass.
  Recheck and explicitly rebind after changing the vault. Never substitute a raw key.

The Mac checks for offers while explicitly enabled, every 15 minutes until completion,
then hourly. Only the latest observation from today is considered. No backlog replay.
The owner can pause in the vault or withdraw future offers on Debian. A new unlock
requires renewed selection. A helper exit, stale selection or missing receipt pauses the UI.
Successful orders retain a minimized generation record, settlement, reply and KirOS receipt
under the private daily folder. Never remove this folder to force another attempt.

The optional ignored native test `live_owner_offer` takes the public account reference
in KIROS_TEST_REFERENCE. It checks the real offer and discards it without confirmation.
No model key is supplied. Synthetic journal tests require a compatible TollGate import.
