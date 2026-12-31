# Shared notification reads: implementation and release procedure

Local implementation only. Production writes, flag changes, Push and Deploy require separate approval. The daycare current-cycle fix is the preceding, independent commit. This change does not alter authentication, roles, business statuses, pending-work rules or stylesheets.

## Stored state and audit

The existing notification/history and Outbox collections are unchanged. The existing receipt and watermark collections acquire explicit `scope: shared` state:

- One shared receipt per notification, with the first actual `actorId` and `readAt`. New shared records have no fictitious `userId`; historical personal records keep their original user IDs.
- One shared watermark per module. A higher cutoff advances atomically with its actor/time. An older request cannot replace those fields. Legacy aggregate cutoffs retain `legacyThrough`; they do not pretend to have an original first-reader timestamp.
- One immutable bulk-action audit row per actor/action ID in `adminnotificationreadactions`. It records cutoff, modules, actor and time, not one copy per notification or per administrator. Concurrent retries use the same unique key. Already-loaded older clients without actionId receive a deterministic key derived from actor/cutoff/module set.
- `adminnotificationcontrols/feed` changes from schema version 2 (personal) to version 3 (shared), adding `readMode`, monotonic `readRevision`, and migration metadata. Publication sequence is preserved.

All read mutations and publication acquire the same control document in transactions. A single read preserves the winning receipt. Bulk reads never cover notifications above the client-confirmed cutoff; a concurrent publication remains unread. Repeated no-op read requests may advance the invalidation revision, but never change the original receipt or move a watermark backward. GET/poll requests do not update the revision or admin sessions.

The additional explicit indexes are two shared-receipt indexes, one partial unique shared-watermark index, and two action-audit indexes. Original indexes are retained. The audit collection also receives its automatic `_id` index. Run the offline plan to obtain the exact JSON definitions and deterministic plan digest; do not copy an obsolete digest from an earlier release.

`readAttributions` returns bounded attribution for visible rows only. No audit-history dump is loaded on every poll. Deleted/unavailable actors retain their stored IDs in audit and display a generic manager label; email, passwords and session tokens are never returned. An unknown historical first-reader/time is presented as legacy, not fabricated. Existing legacy createdAt/updatedAt, if present, are preserved; a document update timestamp is not claimed to be the first read time of every notification it covers.

## Migration policy and idempotence

`notification-shared-read-maintenance.cjs` defaults to offline plan. It reuses the existing production target, release-pinning and restore-verified backup gates, also pins its own script, and never loads an env file implicitly. Apply requires the master notification flag off and explicit acknowledgement that old servers have drained. The database must support transactions; dry-run probes a snapshot transaction then aborts it.

The migration:

1. Validates all historical receipt references/modules/sequences/read times and personal watermark bounds. Unexpected partial shared state or index problems stop the run.
2. Creates the audit collection and explicit additional indexes. It never drops indexes or collections.
3. In one transaction, promotes the earliest existing individual receipt per notification by adding shared scope and actor metadata. All original fields, original timestamps and other personal receipts remain unchanged.
4. Creates a shared watermark for each historical module using the maximum personal cutoff. Original personal watermarks remain unchanged. `migratedAt` is migration time, not invented read time.
5. Preserves sequence and changes the control document to schema 3/shared last, in the same transaction.

A notification read by any administrator therefore stays read for everyone. A notification no one read remains unread. A newly added administrator inherits the same state without any per-user read-state copy. Re-running an already completed migration performs no data conversion and verifies the shared indexes. A failed transaction does not leave promoted receipts behind; additive DDL may remain and is inspected before retry.

Offline plan:

```sh
node server/scripts/notification-shared-read-maintenance.cjs plan
```

Read-only inspection, using an existing private regular env file with mode 0600:

```text
node server/scripts/notification-shared-read-maintenance.cjs dry-run --production --expected-database <approved-database> --uri-fingerprint <verified-hash> --env-file <private-file>
```

Only after separate write approval, a fresh verified backup bound to the new release, and the drain checks below:

```text
node server/scripts/notification-shared-read-maintenance.cjs apply --production --expected-database <approved-database> --uri-fingerprint <verified-hash> --env-file <private-file> --release-sha <approved-new-release> --backup-manifest <fresh-private-proof> --plan-sha256 <reviewed-plan-hash> --confirm MIGRATE_SHARED_NOTIFICATION_READS_V1 --old-servers-drained
```

The CLI does not modify remote environment variables. The acknowledgement is an operational precondition, not an automatic Railway inventory: the operator must first inspect actual deployment/replica state. Never provide the acknowledgement based only on the configured variable values.

## Release sequence: do not mix personal and shared writers

1. Obtain approval for the deployment window, backup and notification-only migration. Verify the two separate commits, the active pilot modules and excluded flags. Take a current stable/restore-verified backup containing all notification and personal-auth collections.
2. Set only the master notification flag false and apply a server redeployment. Wait until **every active replica uses the disabled setting and every previous enabled replica and in-flight request has drained**. Verify no new notification read writes are occurring. Public forms and the rest of admin remain available; submissions during the disabled interval do not receive retroactive notification events.
3. Deploy the new server with notifications still disabled. Its initial database mode remains version 2/personal: startup never migrates automatically. Wait for **all** old-code deployments/replicas to terminate. Confirm exact release SHA and disabled settings on the running replicas, not just Railway's variables page. Freeze other deployments for the window.
4. Publish the matching client while notifications are disabled. Existing open client bundles remain API-compatible, including mark-all without actionId. Ask active administrators to refresh. Personal authentication stays unchanged.
5. Run the new CLI dry-run and review the plan digest, backup gate and historical-state counts. Apply only after the explicit production-write approval and drain acknowledgement. Verify schema 3/shared, all indexes, unchanged notification sequence/history/source data, and repeated dry-run.
6. While master is still disabled, verify all active server instances are the shared-capable release. Do not re-enable if an old instance is present. An old server's readiness check rejects schema 3; this is a fail-closed fallback, not a substitute for draining it (older readiness caches can exist briefly).
7. Re-enable only the master plus the three previously approved pilot flags. Keep the other 13 off. Verify both personal accounts, a new account on local data, shared counts/read actions, audit, passive-session behavior, exact record links, public forms, logs and unchanged business statuses. Do not submit production test forms or create production accounts without approval.
8. Stop at the pilot; do not activate other modules. Preserve rollback artifacts and the migration report.

The cutover is database-controlled and happens only after no old writers remain. Neither client build timing nor a client-side flag chooses personal/shared semantics.

## Rollback

- Before migration: keep master off and restore the previous matched server/client release if needed. Database mode is still personal.
- If DDL or migration fails: keep master off, stop, inspect the actual metadata and transaction result. No automatic retry, drop, rollback of business records or whole-database restore. Complete only the reviewed missing steps after approval.
- After schema-3 cutover: first set master false and apply it to every replica; preserve all receipts, watermarks, audit, sequence and history. Prefer fixing forward on the shared-capable server. The current-cycle counter fix remains independent in its first commit.
- Reverting only the shared-read code commit is a **code rollback**, not a conversion back to personal semantics. Older code rejects schema 3 and notifications must stay disabled. Returning to personal reads requires a separately reviewed reverse migration that projects post-cutover shared reads to the intended personal state without losing new audit/history. It is not implemented or silently triggered here.
- Do not restore the pre-cutover database archive to production: that would lose legitimate new inquiries. Do not flip schemaVersion back to 2 or delete scope fields to force old code to run.

## Reproducing local verification

```sh
npm --prefix server run test:notifications:shared
node server/scripts/test-notification-maintenance.cjs
```

The shared-read runner owns a fresh loopback replica set, validates its PID, and removes it afterward. `SHARED_READ_TEST_ARCHIVE` may name a private existing mongodump archive; it is restored only to the newly owned random local database. `SHARED_READ_BROWSER_MODULE` may point to an already installed Playwright module to exercise Chromium and WebKit with actual cookies, two accounts, tabs and separate contexts/devices. `SHARED_READ_TEST_REPORT` saves a local result containing no credentials or personal records.

Fixtures cover legacy history union, missing historical action metadata, repeat migration and CLI gates; parallel single/bulk reads; reversed request completion; publication/read-all transaction races; first actor/time and bulk audit deduplication; a newly created local manager; existing authentication/CSRF and no session extension by polling; browser invalidation and cross-context polling; and a 2,000-notification history with bounded pages. The restored business data and original indexes are compared before and after. No production connection is used by these tests.
