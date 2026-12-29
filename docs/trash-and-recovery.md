# Trash and recovery in the development candidate

Use a fresh profile and synthetic data for qualification. Keep installed releases and production databases separate. No migration of real data is approved.

## What users can do

In the locked vault chooser, load the vault trash. Check the full vault ID before confirming. A move hides that vault, including history, and creates a fresh ticket. Restore with that ticket before the deadline. Removing one vault or emptying the displayed selection permanently removes the corresponding database rows. If any selection changed, the transaction fails as a unit. The display must be refreshed after an unknown outcome.

In an open vault, move individual entries to trash. Restore an entry within 14 days, or request removal immediately. Emptying this trash affects only that vault. The paired local client checks deadlines while the vault is open. An account requires explicit password confirmation to clean up. Items already in legacy trash receive no retroactive automatic deletion. Check older trash manually.

## Data and failure boundaries

The server records 336 hours from the first accepted move. At expiry it refuses restore. Whole vault cleanup runs on service startup and in batches while running. Only protocol v1 is supported. Server time controls eligibility. Entry displays use the client clock, so a client with incorrect time can report a different deadline. Expired entry removal requires an unlocked client. Offline, locked or unavailable clients cannot complete it on schedule.

Entry removal compares the expected head and original manifests in one transaction. The client verifies each affected revision, retains the encrypted sibling records and envelopes, re-seals the manifest with the original revision number, and advances the current head. An inaccessible earlier key generation, missing integrity data, stale head, incomplete set or size limit stops removal. Limits include 32 MiB requests, 10,000 replacements or targets and 1,000 vaults per batch. A stale selection needs a new review. A failed automatic attempt can retry with a fresh history check.

The server is an opaque store. It cannot verify the cryptographic correctness of a replacement from a compromised authorized client. A normal recovery commit cannot drop pending IDs or reintroduce a removed ID. The portable copy workflow checks the signed-in owner's suppression records before assigning new IDs. It cannot identify independently copied or renamed secrets on a different account. A server or account switch changes the authority for these records.

A database receipt covers the active database only. Other devices, offline caches, legacy migration material, WAL, snapshots, exported files and backup media may retain recoverable ciphertext. Keep unverified backups quarantined. Never describe removal as secure erasure of every copy. Restoring a database from before an erasure requires reconciling an independently maintained deletion record before allowing use. This candidate has no independent global erasure authority.

## Operator checks

Use Alembic revision f812082d91cd on an isolated server clone. Local SQLite creates the new tables on startup. Clients must understand the new deadline fields and pairing before use. Downgrade refuses to discard pending or removed IDs. Stop writes and isolate the candidate if checks fail. Preserve remaining versions and suppression records. Do not start an old service against current data.

Desktop builds use a hash lock for Python 3.12. Intel macOS uses the three hash-verified source packages listed in desktop.yml with a separate build backend lock, no dynamic Python build isolation and fixed package versions. Native compiler, operating system and container image provenance require separate evidence. Publication requires a successful desktop run for the main commit matching the release tag, exact artifact manifests, per-file checksums and platform checks for macOS and Windows. An isolated test success does not authorize distribution.
