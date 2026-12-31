# Central admin notifications: release and maintenance

Deployment, production writes and remote variable changes require explicit site-owner approval. A local release commit and a read-only target inspection do not authorize those actions.

## Release scope

The notification runtime, shared UI, source event adapters, normal regression tests and maintenance tools are the release scope. Local demo seeds, browser fixture runners, generated screenshots, database dumps, runtime manifests, credentials and private readiness evidence are not release material. The existing lint exception is documented in [lint-baseline-waiver.md](lint-baseline-waiver.md).

All notification flags default off and require the exact string `true`. `ADMIN_NOTIFICATIONS_PAYMENTS`, `ADMIN_NOTIFICATIONS_INFANT` and `ADMIN_NOTIFICATIONS_HANUKKAH` must remain absent or false. The maintenance tool rejects those modules and refuses apply when any of these three flags is enabled. It never changes flags, payment logic, business statuses or authentication configuration.

## Cumulative preparation waves

| Wave | Notification modules added | Cumulative source indexes |
|---|---|---:|
| pilot | letters, shifra, registration | 10 |
| community | families, surveys | 15 |
| cases | enrollment, onboarding | 21 |
| documents | agreement, health, pickup | 24 |
| bids | maftir | 26 |
| daycare-finance | tuition, donations | 30 |

The first wave includes the onboarding-origin lookup index needed by the registration counter. Five notification collections and eight explicit indexes are shared across waves. Seven source indexes belonging to the excluded modules are not prepared. Required business collections and unique indexes must already exist: this tool reports their absence and never creates or migrates them.

## Safe maintenance entry point

Build the reviewed server first. The default command is offline and opens no database connection:

```sh
node server/scripts/admin-notifications-maintenance.cjs plan --wave pilot
```

For an approved target inspection, supply credentials through the existing environment or a private regular file with mode 0600. Never pass the URI or passwords in argv. The expected database and previously verified URI fingerprint must be explicit; do not infer a target from a default database name.

```text
node server/scripts/admin-notifications-maintenance.cjs dry-run --production --wave pilot --expected-database <approved-database> --uri-fingerprint <verified-sha256> [--env-file <private-file>]
```

`dry-run` performs only metadata reads, counts, index inspection and a snapshot transaction read followed by abort. It prints proposed DDL, blockers and a deterministic plan digest, without credentials or business payloads. Re-run it before each wave. Any blocker stops preparation.

After separate write approval, `apply` additionally requires all of:

- Production environment `NODE_ENV=production` and `PRODUCTION_DATABASE_APPROVAL=ALLOW_PRODUCTION_CONNECTION`; no SAFE local manifest.
- The approved release SHA matching the checked-out commit or Railway's release metadata. Local maintenance/server source must match that commit. The production-mode CLI rejects loopback targets and managed local database names.
- `--confirm PREPARE_ADMIN_NOTIFICATIONS_V2` and `--plan-sha256` matching the reviewed plan for that exact cumulative wave.
- `--backup-manifest` pointing to a private, fresh, restore-verified backup proof bound to the target and release. The archive checksum is verified before any database write.
- The central notification flag paused while there is new DDL to apply. Business forms remain operational; requests during a disabled notification period do not receive retroactive notifications later.

```text
node server/scripts/admin-notifications-maintenance.cjs apply --production --wave <approved-wave> --expected-database <approved-database> --uri-fingerprint <verified-sha256> --release-sha <approved-40-character-sha> --plan-sha256 <reviewed-plan-sha256> --backup-manifest <private-proof-file> --confirm PREPARE_ADMIN_NOTIFICATIONS_V2 [--env-file <private-file>]
```

Apply creates only missing notification collections and approved indexes. It writes the feed readiness marker last, preserves sequence, and checks the result. It refuses incompatible indexes, legacy/orphan read state, non-accounts authentication and unsupported topology. A failed partial DDL run is stopped and inspected; there is no automatic drop, data rollback or fallback target. Repeating an approved successful wave adds no indexes or alerts.

## Backup gate

Take a new backup immediately before the approved deployment window, then verify it by restoring to a fresh owned local database without starting the application. Include the current personal-auth collections. A pre-auth backup is not an accounts-compatible rollback backup. No production restore is part of notification deployment.

The private proof format consumed by apply has version 1 and these fields: `createdAt`, `database`, `uriFingerprint`, `releaseSha`, `authMode: "accounts"`, `collections` (all backed-up names), `archiveFile` (relative to the proof), `archiveSha256`, and `restore: { pass: true, contentAndIndexesMatch: true, sourceStableDuringDump: true, verifiedAt }`. The six personal-auth collections are mandatory. Proof/archive files must be private regular files, and the archive must stay within the proof directory. Maximum backup age is 24 hours; pin the fresh proof to the approved release SHA. Do not fabricate proof flags: record them only from successful backup/restore verification.

Use existing local database tools and private storage; no new paid service is required. Existing provider egress/storage charges depend on the account and must be checked before choosing additional cloud backup products. Do not enable subscriptions or cloud backup schedules as part of this runbook.

## Approved deployment sequence

1. Verify target, fresh backup/restore proof and the reviewed pilot dry-run; apply only the pilot preparation after write approval.
2. Deploy the pinned backend and matching client with every notification flag off. A push to the connected production branch can itself trigger Railway deployment; Netlify publishing controls must be handled explicitly.
3. Verify public forms, personal login/logout, CSRF, private files and existing business flows.
4. Enable only the central flag plus letters/shifra/registration after activation approval.
5. Check exact links, account-specific reads, shared work counts, idle session behavior, privacy, duplicates and backlog. Proposed monitoring target: sync p95 below 500ms at concurrency 10; collect a meaningful sample for at least 15 minutes.
6. For each later allowed wave: pause the central flag, inspect/apply its cumulative plan, verify indexes, then resume the already approved flags plus the new wave. Keep the three exclusions off.
7. Verify all enabled modules together and record the known-good server/client deployment IDs and actual flags. Stop expansion on any unresolved business, privacy, authentication or availability regression.

## Rollback

Prefer disabling the affected module or the central flag in the same release and restarting. Preserve inquiries, source envelopes, Outbox, receipts, watermarks and sequence. If code rollback is necessary, restore a matched, known-good accounts-capable server/client pair and retain the same signing/encryption secrets and database mode `accounts`. Never return to the pre-personal-auth release, restore the old pre-auth archive, reset counters or delete notification collections as a code rollback. Verify artifact availability immediately before deployment and include rollback authorization in the approved release window.

## Local maintenance verification

`node server/scripts/test-notification-maintenance.cjs` owns a new loopback replica set and removes it afterward. It exercises read-only inspection, fail-closed guards, all six idempotent waves, exclusions and backup-integrity checks without production credentials or application/demo records.
