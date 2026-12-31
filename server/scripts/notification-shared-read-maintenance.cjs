// Explicit, guarded maintenance. Offline plan by default; no environment autoload.
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const { targetFor, verifyRelease, verifyBackup } = require('./admin-notifications-maintenance.cjs');
const { sharedReadIndexes, inspectSharedReadMigration, migrateSharedNotificationReads } = require('../dist/services/adminNotifications/sharedReadMigration');
const { withMaintenanceAuthorization } = require('../dist/config/maintenanceAuthorization');
const fail = code => { throw Error(code); };
function argumentsFor(argv) {
    const args = { action: argv[0] ?? 'plan' };
    if (!['plan', 'dry-run', 'apply'].includes(args.action)) fail('EXPLICIT_MAINTENANCE_ACTION_REQUIRED');
    const flags = new Set(['local', 'production', 'old-servers-drained']);
    const values = new Set(['expected-database', 'uri-fingerprint', 'env-file', 'confirm', 'backup-manifest', 'release-sha', 'plan-sha256']);
    for (let i = 1; i < argv.length; i++) {
        const key = argv[i].replace(/^--/, '');
        if (!argv[i].startsWith('--') || args[key] !== undefined) fail('INVALID_OR_DUPLICATE_ARGUMENT');
        if (flags.has(key)) args[key] = true;
        else if (values.has(key) && argv[i + 1] && !argv[i + 1].startsWith('--')) args[key] = argv[++i];
        else fail('UNKNOWN_MAINTENANCE_ARGUMENT');
    }
    if (args.local && args.production) fail('AMBIGUOUS_MAINTENANCE_TARGET');
    return args;
}
async function run(argv = process.argv.slice(2)) {
    const args = argumentsFor(argv);
    const body = { schemaVersion: 3, readMode: 'shared', policy: 'read-by-any-admin', auditCollection: 'adminnotificationreadactions', indexes: sharedReadIndexes(), deleteLegacyHistory: false };
    const plan = { ...body, planSha256: crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex') };
    if (args.action === 'plan') return { action: 'plan', databaseConnection: false, writes: 0, plan };
    const target = targetFor(args);
    if (args.action === 'apply') {
        if (args.confirm !== 'MIGRATE_SHARED_NOTIFICATION_READS_V1' || args['plan-sha256'] !== plan.planSha256 || !args['old-servers-drained']) fail('EXPLICIT_SHARED_READ_CUTOVER_APPROVAL_REQUIRED');
        if (target.environment.ADMIN_NOTIFICATIONS_ENABLED === 'true') fail('PAUSE_NOTIFICATIONS_BEFORE_READ_MIGRATION');
        if (target.production) {
            verifyRelease(args);
            const cwd = path.resolve(__dirname, '../..');
            try {
                execFileSync('git', ['ls-files', '--error-unmatch', 'server/scripts/notification-shared-read-maintenance.cjs'], { cwd, stdio: 'ignore' });
                execFileSync('git', ['diff', '--quiet', 'HEAD', '--', 'server/scripts/notification-shared-read-maintenance.cjs'], { cwd, stdio: 'ignore' });
            } catch { fail('SHARED_READ_MAINTENANCE_SOURCE_NOT_PINNED'); }
            verifyBackup(args, target);
        }
    }
    mongoose.set('autoCreate', false); mongoose.set('autoIndex', false);
    try {
        await mongoose.connect(target.uri, { dbName: target.database, autoCreate: false, autoIndex: false });
        if (target.managed) {
            const marker = await mongoose.connection.db.collection('__runtime_identity').findOne({ _id: 'managed-runtime' });
            const status = await mongoose.connection.db.admin().command({ serverStatus: 1 });
            if (marker?.nonce !== target.managed.nonce || status.pid !== target.managed.mongoPid) fail('LOCAL_PROCESS_IDENTITY_MISMATCH');
        }
        const auth = await mongoose.connection.db.collection('adminauthcontrols').findOne({ _id: 'admin-auth' });
        if (auth?.mode !== 'accounts') fail('PERSONAL_ACCOUNTS_MODE_REQUIRED');
        const hello = await mongoose.connection.db.admin().command({ hello: 1 });
        if (!(hello.setName || hello.msg === 'isdbgrid') || hello.logicalSessionTimeoutMinutes == null || hello.maxWireVersion < 7) fail('TRANSACTIONS_REQUIRED');
        const probe = await mongoose.startSession();
        try { probe.startTransaction({ readConcern: { level: 'snapshot' } }); await mongoose.connection.db.collection('adminnotificationcontrols').findOne({ _id: 'feed' }, { session: probe }); await probe.abortTransaction(); }
        finally { await probe.endSession(); }
        const before = await inspectSharedReadMigration();
        if (args.action === 'dry-run') return { action: 'dry-run', writes: 0, production: target.production, plan, ...before };
        if (before.blockers.length) fail('SHARED_READ_MIGRATION_PREFLIGHT_FAILED');
        // Only this local process changes its copy of the setting; never remote variables.
        process.env.ADMIN_NOTIFICATIONS_ENABLED = target.environment.ADMIN_NOTIFICATIONS_ENABLED ?? 'false';
        const result = await withMaintenanceAuthorization(migrateSharedNotificationReads);
        const after = await inspectSharedReadMigration();
        if (!after.alreadyMigrated || after.blockers.length) fail('SHARED_READ_MIGRATION_POSTCHECK_FAILED');
        return { action: 'apply', production: target.production, planSha256: plan.planSha256, ...result, schemaVersion: 3, legacyHistoryPreserved: true };
    } finally { await mongoose.disconnect(); }
}
if (require.main === module) run().then(value => console.log(JSON.stringify(value, null, 2))).catch(error => {
    console.error(JSON.stringify({ error: /^[A-Z0-9_]+$/.test(error.message) ? error.message : 'SHARED_READ_MAINTENANCE_FAILED', driverDetailsRedacted: true })); process.exitCode = 1;
});
module.exports = { run, argumentsFor };
