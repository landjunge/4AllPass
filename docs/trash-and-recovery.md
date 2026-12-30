# Trash and recovery in the development candidate

Use a fresh profile and synthetic data for qualification. Keep installed releases and production databases separate. No migration of real data is approved.

## What users can do

In the locked vault chooser, load the vault trash. Check the full vault ID before confirming. A move hides that vault, including history, and creates a fresh ticket. Restore with that ticket before the deadline. Removing one vault or emptying the displayed selection permanently removes the corresponding database rows. If any selection changed, the transaction fails as a unit. The display must be refreshed after an unknown outcome.

In an open vault, move individual entries to trash. Restore an entry within 14 days, or request removal immediately. Emptying this trash affects only that vault. The paired local app confirms the selected action. Server accounts require the account password for a new schedule or immediate removal. Old unscheduled trash does not acquire a retroactive removal order. Review such entries separately, restore and move again if appropriate, or explicitly request removal.

## Data and failure boundaries

The server records 336 hours from the first accepted move. At expiry it refuses restore. Whole vault cleanup runs on service startup and in batches while running. Only protocol v1 is supported. Server time controls eligibility. The local deletion date is informational. Restore remains a request to the service, which checks its clock under lock. A locked or disconnected client need not return for a newly scheduled removal. While running, the service polls every 30 seconds in batches of 32 vaults. If stopped, it catches up on startup. It refuses to release overdue queued entry bodies while cleanup is outstanding. An invalid plan stays unconfirmed. Its transaction is rolled back and retried after five minutes, independently of other vaults.

### Selective history updates

On a new order the client verifies every affected manifest, including older generations with a separately supplied former credential. It prepares the sealed replacements and successor for each deadline in order. It sends no entry plaintext, old password, recovery key or vault key. The server stores the opaque chain separately from the active snapshot. A normal edit must extend the chain without replacing prior instructions. Restoring the most recent singleton may retain the earlier chain. Changing intersecting selections can require another proof of previous access. A user who lacks an affected generation cannot authorize a new rewrite of that history.

At expiry, or immediately on a confirmed manual removal, the service compares the head and the exact affected revision set, checks the expected manifests, removes the selected ciphertext rows, records suppression IDs, and publishes the successor in one transaction. Other entries retain their original historical ciphertext and envelopes. A stale selection needs a new review. Schedules use space proportional to affected revisions and deadline groups. Limits include 32 MiB requests, 10,000 replacements per group or targets, and 1,000 vaults per batch. A failed operation must not be reported as completed.

Forward recovery verifies current access separately. The current master must open the current key generation and the current manifest must cover every active envelope. Repair of missing envelopes requires an exact match to the independently pinned cached head. A superseded kit cannot become active by adopting a historical snapshot. A lock cancels further dispatches. Once a request has been sent, reconcile the actual head before retrying.

### Copies and backups

New backup exports authenticate a filtered snapshot without trashed records. Partial restores skip suppressed IDs and retain unrelated destination entries. A head containing trash is removed from the local live cache on acceptance. This disables offline opening from that cache while pending. The separate pre-migration backup is retained until explicit whole-vault cleanup. SQLite secure_delete is checked on connection. This setting does not cover WAL, snapshots of the volume, or PostgreSQL storage.

The server is an opaque store. It cannot verify the cryptographic correctness of a replacement from a compromised authorized client. A normal recovery commit cannot drop pending IDs or reintroduce a removed ID. The portable copy workflow checks the signed-in owner's suppression records before assigning new IDs. It cannot identify independently copied or renamed secrets on a different account. A server or account switch changes the authority for these records.

A database receipt covers the active database only. Other devices, offline caches, legacy migration material, WAL, snapshots, exported files and backup media may retain recoverable ciphertext. Keep unverified backups quarantined. Never describe removal as secure erasure of every copy. Restoring a database from before an erasure requires reconciling an independently maintained deletion record before allowing use. This candidate has no independent global erasure authority.

## Operator checks

Use Alembic revision f91a20d541ac on an isolated server clone. Local SQLite creates the new tables on startup. Clients must understand the new deadline fields and pairing before use. Downgrade refuses to discard pending or removed IDs. Stop writes and isolate the candidate if checks fail. Preserve remaining versions and suppression records. Do not start an old service against current data.

### Isolated restore comparison

In the backend directory, run the following only on isolated, quiescent test clones. Record a fresh reference from the authoritative state in a separately protected inventory at the recovery cutover. Bind it to the database identity, software revision, schema, backup identifier and time. A checksum supplied with the candidate copy cannot establish that it is the latest approved state.

```sh
python restore_guard.py --sqlite "$TRUSTED_TEST_COPY" --reference
python restore_guard.py --sqlite "$RESTORED_TEST_COPY" --check "$INDEPENDENT_REFERENCE"
```

For PostgreSQL, use `--postgres` in place of the SQLite argument and supply a restricted connection to each isolated clone through `FOURALLPASS_RESTORE_TEST_URL`. The guard streams registered application tables in a consistent read transaction. It rejects a mismatch, an expired order or a pending entry without a queue. It cannot verify reference freshness, an unregistered table, the physical schema or cryptographic readability. Keep the restored database isolated on failure. Reconcile against current suppression records, repeat the comparison, then test opening all surviving revisions and revoked access in isolation before any separately authorized switch. No automatic import, installer hook or physical erasure is implied.

### Packaging

Desktop builds use a hash lock for Python 3.12. Intel macOS uses the three hash-verified source packages listed in desktop.yml with a separate build backend lock, no dynamic Python build isolation and fixed package versions. Native compiler, operating system and container image provenance require separate evidence. Publication requires a successful desktop run for the main commit matching the release tag, exact artifact manifests, per-file checksums and platform checks for macOS and Windows. An isolated test success does not authorize distribution.
