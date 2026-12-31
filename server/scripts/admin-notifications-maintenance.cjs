// Standalone maintenance entry point. Default is offline; dry-run never writes.
// No application startup, provider calls, automatic schema creation or env-file autoload.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { MongoClient } = require('mongodb');
const { buildPlan, excludedModules } = require('./notification-maintenance-plan.cjs');
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const fail = code => { throw Error(code); };
function parseArgs(argv) {
    const args = { action: argv[0] ?? 'plan' };
    if (!['plan', 'dry-run', 'apply'].includes(args.action)) fail('EXPLICIT_MAINTENANCE_ACTION_REQUIRED');
    const switches = new Set(['production', 'local']);
    const values = new Set(['wave', 'expected-database', 'uri-fingerprint', 'env-file', 'confirm', 'backup-manifest', 'release-sha', 'plan-sha256']);
    for (let i = 1; i < argv.length; i++) {
        const key = argv[i].replace(/^--/, '');
        if (!argv[i].startsWith('--') || args[key] !== undefined) fail('INVALID_OR_DUPLICATE_ARGUMENT');
        if (switches.has(key)) args[key] = true;
        else if (values.has(key) && argv[i + 1] && !argv[i + 1].startsWith('--')) args[key] = argv[++i];
        else fail('UNKNOWN_MAINTENANCE_ARGUMENT');
    }
    args.wave ??= 'pilot';
    if (args.production && args.local) fail('AMBIGUOUS_MAINTENANCE_TARGET');
    return args;
}
function privateFile(file) {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0) fail('PRIVATE_REGULAR_FILE_REQUIRED');
    return fs.readFileSync(file);
}
function targetFor(args) {
    if (args.local) {
        if (args['env-file'] || process.env.NODE_ENV === 'production' || process.env.MONGO_URI) fail('LOCAL_TARGET_REFUSED');
        const { mongoConnectionPolicy } = require('../dist/config/mongoSafety');
        const policy = mongoConnectionPolicy();
        if (!policy.managed) fail('ATTESTED_LOCAL_TARGET_REQUIRED');
        return { uri: policy.uri, database: policy.managed.database, managed: policy.managed, environment: process.env, production: false };
    }
    if (!args.production || process.env.SAFE_MONGO_MANIFEST) fail('EXPLICIT_PRODUCTION_TARGET_REQUIRED');
    const environment = args['env-file'] ? require('dotenv').parse(privateFile(path.resolve(args['env-file']))) : process.env;
    const database = args['expected-database'], uri = environment.MONGO_URI;
    if (!database || !/^[A-Za-z0-9_-]+$/.test(database) || ['admin', 'config', 'local'].includes(database) || /^chabad_(dev|test)_/.test(database) || !uri) fail('EXPLICIT_PRODUCTION_DATABASE_REQUIRED');
    let url; try { url = new URL(uri); } catch { fail('INVALID_PRODUCTION_TARGET'); }
    if (!['mongodb:', 'mongodb+srv:'].includes(url.protocol) || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || !['', '/', '/' + database].includes(url.pathname) || environment.PRODUCTION_MONGO_DATABASE && environment.PRODUCTION_MONGO_DATABASE !== database) fail('PRODUCTION_TARGET_MISMATCH');
    if (!/^[a-f0-9]{64}$/.test(args['uri-fingerprint'] ?? '') || sha256(uri) !== args['uri-fingerprint']) fail('PRODUCTION_URI_FINGERPRINT_MISMATCH');
    if (args.action === 'apply' && (environment.NODE_ENV !== 'production' || environment.PRODUCTION_DATABASE_APPROVAL !== 'ALLOW_PRODUCTION_CONNECTION')) fail('PRODUCTION_WRITE_INVOCATION_REFUSED');
    return { uri, database, environment, production: true, fingerprint: sha256(uri) };
}
function verifyBackup(args, target, now = Date.now()) {
    const file = path.resolve(args['backup-manifest'] ?? '');
    if (!args['backup-manifest']) fail('VERIFIED_FRESH_BACKUP_REQUIRED');
    const proof = JSON.parse(privateFile(file));
    const age = now - Date.parse(proof.createdAt);
    if (proof.version !== 1 || proof.database !== target.database || proof.uriFingerprint !== target.fingerprint || proof.releaseSha !== args['release-sha'] || !(age >= -300000 && age <= 86400000) || proof.authMode !== 'accounts' || proof.restore?.pass !== true || proof.restore?.contentAndIndexesMatch !== true || proof.restore?.sourceStableDuringDump !== true || !(Date.parse(proof.restore.verifiedAt) >= Date.parse(proof.createdAt))) fail('BACKUP_PROOF_NOT_CURRENT_OR_COMPATIBLE');
    const names = new Set(proof.collections);
    if (!['adminusers', 'adminsessions', 'admincredentialtokens', 'authratelimits', 'adminsecurityevents', 'adminauthcontrols'].every(name => names.has(name))) fail('BACKUP_MISSING_PERSONAL_AUTH_COLLECTIONS');
    const archive = path.resolve(path.dirname(file), proof.archiveFile ?? '');
    if (!archive.startsWith(path.dirname(file) + path.sep) || !/^[a-f0-9]{64}$/.test(proof.archiveSha256 ?? '') || sha256(privateFile(archive)) !== proof.archiveSha256) fail('BACKUP_ARCHIVE_INTEGRITY_FAILED');
    return { ageHours: +(age / 3600000).toFixed(2), restoreVerified: true };
}
function verifyRelease(args) {
    if (!/^[a-f0-9]{40}$/.test(args['release-sha'] ?? '')) fail('PINNED_RELEASE_SHA_REQUIRED');
    let actual = process.env.RAILWAY_GIT_COMMIT_SHA;
    if (!actual) { try { actual = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: path.resolve(__dirname, '../..'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { fail('RELEASE_SHA_UNVERIFIABLE'); } }
    if (actual !== args['release-sha']) fail('RELEASE_SHA_MISMATCH');
    if (!process.env.RAILWAY_GIT_COMMIT_SHA) {
        const options = { cwd: path.resolve(__dirname, '../..'), stdio: 'ignore' };
        try {
            execFileSync('git', ['ls-files', '--error-unmatch', 'server/scripts/admin-notifications-maintenance.cjs', 'server/scripts/notification-maintenance-plan.cjs'], options);
            execFileSync('git', ['diff', '--quiet', 'HEAD', '--', 'server/src', 'server/scripts/admin-notifications-maintenance.cjs', 'server/scripts/notification-maintenance-plan.cjs'], options);
        } catch { fail('MAINTENANCE_SOURCE_NOT_AT_PINNED_COMMIT'); }
    }
}
function sameIndex(actual, expected) {
    const options = expected.options ?? {};
    return equal(actual.key, expected.key) && Boolean(actual.unique) === Boolean(options.unique) && Boolean(actual.sparse) === Boolean(options.sparse) && equal(actual.partialFilterExpression, options.partialFilterExpression) && actual.expireAfterSeconds === options.expireAfterSeconds;
}
async function inspect(client, target, plan) {
    const db = client.db(target.database), hello = await db.admin().command({ hello: 1 });
    if (target.managed) {
        const identity = await db.collection('__runtime_identity').findOne({ _id: 'managed-runtime' });
        const status = await db.admin().command({ serverStatus: 1 });
        if (identity?.nonce !== target.managed.nonce || status.pid !== target.managed.mongoPid) fail('LOCAL_PROCESS_IDENTITY_MISMATCH');
    }
    const blockers = [], commands = [];
    const transactions = Boolean((hello.setName || hello.msg === 'isdbgrid') && hello.logicalSessionTimeoutMinutes != null && hello.maxWireVersion >= 7);
    if (!transactions) blockers.push('TRANSACTIONS_REQUIRED');
    else {
        const session = client.startSession();
        try { session.startTransaction({ readConcern: { level: 'snapshot' } }); await db.collection('adminauthcontrols').findOne({ _id: 'admin-auth' }, { session, projection: { _id: 1 } }); await session.abortTransaction(); }
        finally { await session.endSession(); }
    }
    const names = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(item => item.name));
    const indexes = new Map();
    const allNames = new Set([...plan.collections.map(item => item.name), ...plan.sourceIndexes.map(item => item.collection), ...plan.requiredBusinessIndexes.map(item => item.collection)]);
    for (const name of allNames) indexes.set(name, names.has(name) ? await db.collection(name).indexes() : []);
    const auth = names.has('adminauthcontrols') ? await db.collection('adminauthcontrols').findOne({ _id: 'admin-auth' }, { projection: { mode: 1 } }) : null;
    if (auth?.mode !== 'accounts') blockers.push('PERSONAL_ACCOUNTS_MODE_REQUIRED');
    if (excludedModules.some(module => target.environment['ADMIN_NOTIFICATIONS_' + module.toUpperCase()] === 'true')) blockers.push('EXCLUDED_NOTIFICATION_FLAG_ENABLED');
    function indexOperation(collection, expected) {
        const actual = indexes.get(collection) ?? [];
        if (actual.some(index => sameIndex(index, expected))) return;
        if (actual.some(index => index.name === expected.options.name || equal(index.key, expected.key))) blockers.push('INDEX_CONFLICT:' + collection + ':' + expected.options.name);
        else commands.push({ action: 'createIndex', collection, ...expected });
    }
    for (const collection of plan.collections) {
        if (!names.has(collection.name)) commands.push({ action: 'createCollection', collection: collection.name });
        for (const index of collection.indexes) indexOperation(collection.name, index);
    }
    for (const index of plan.sourceIndexes) {
        if (!names.has(index.collection)) blockers.push('BUSINESS_COLLECTION_MISSING:' + index.collection);
        else indexOperation(index.collection, index);
    }
    for (const index of plan.requiredBusinessIndexes) if (!(indexes.get(index.collection) ?? []).some(actual => sameIndex(actual, index))) blockers.push('BUSINESS_UNIQUE_INDEX_MISSING:' + index.collection + ':' + Object.keys(index.key).join(','));
    const control = names.has('adminnotificationcontrols') ? await db.collection('adminnotificationcontrols').findOne({ _id: 'feed' }) : null;
    const alerts = names.has('adminnotifications') ? await db.collection('adminnotifications').countDocuments({}, { maxTimeMS: 10000 }) : 0;
    if (!control) {
        for (const name of ['adminnotificationreads', 'adminnotificationreadthroughs']) if (names.has(name) && await db.collection(name).countDocuments({}, { maxTimeMS: 10000 })) blockers.push('ORPHANED_READ_STATE_REQUIRES_REVIEW');
        if (names.has('adminnotificationoutboxes') && await db.collection('adminnotificationoutboxes').countDocuments({ status: 'published' }, { maxTimeMS: 10000 })) blockers.push('PUBLISHED_OUTBOX_WITHOUT_CONTROL');
    }
    if (alerts && (!control || !Number.isSafeInteger(control.sequence) || control.schemaVersion !== 2)) blockers.push('EXISTING_FEED_REQUIRES_COMPATIBILITY_REVIEW');
    if (control && (!Number.isSafeInteger(control.sequence) || control.sequence < 0 || control.schemaVersion != null && control.schemaVersion !== 2)) blockers.push('INVALID_EXISTING_FEED_CONTROL');
    if (names.has('adminnotificationreads') && await db.collection('adminnotificationreads').countDocuments({ $or: [{ sequence: { $exists: false } }, { module: { $exists: false } }] }, { maxTimeMS: 10000 })) blockers.push('LEGACY_RECEIPTS_REQUIRE_SEPARATE_REVIEW');
    return { checkedAt: new Date().toISOString(), transactionsReadProbe: transactions, authMode: auth?.mode, excludedModules, blockers: [...new Set(blockers)], commands, controlReady: control?.schemaVersion === 2 && Boolean(control.preparedAt), planSha256: plan.planSha256, sourceIndexCount: plan.sourceIndexes.length, infrastructureCollections: plan.collections.length, notificationCount: alerts };
}
async function run(argv = process.argv.slice(2)) {
    const args = parseArgs(argv), plan = buildPlan(args.wave);
    if (args.action === 'plan') return { action: 'plan', databaseConnection: false, writes: 0, plan };
    const target = targetFor(args);
    if (args.action === 'apply') {
        if (args.confirm !== 'PREPARE_ADMIN_NOTIFICATIONS_V2' || args['plan-sha256'] !== plan.planSha256) fail('EXPLICIT_MATCHING_PLAN_APPROVAL_REQUIRED');
        if (target.production) { verifyRelease(args); verifyBackup(args, target); }
    }
    const client = new MongoClient(target.uri, { dbName: target.database, retryWrites: false, maxPoolSize: 2, serverSelectionTimeoutMS: 15000, appName: 'admin-notifications-' + args.action });
    try {
        await client.connect();
        const preflight = await inspect(client, target, plan);
        if (args.action === 'dry-run') return { action: 'dry-run', production: target.production, writes: 0, requiresFreshBackupBeforeApply: target.production, wave: plan.wave, ...preflight };
        if (preflight.blockers.length) fail('MAINTENANCE_PREFLIGHT_BLOCKED');
        // New DDL is forbidden while any notification producer is active. Between
        // waves use the central flag as the reversible maintenance pause.
        if (preflight.commands.length && target.environment.ADMIN_NOTIFICATIONS_ENABLED === 'true') fail('PAUSE_NOTIFICATION_FLAG_BEFORE_DDL');
        const db = client.db(target.database);
        for (const command of preflight.commands) {
            if (command.action === 'createCollection') { try { await db.createCollection(command.collection); } catch (error) { if (error.code !== 48) throw error; } }
            else await db.collection(command.collection).createIndex(command.key, command.options);
        }
        await db.collection('adminnotificationcontrols').updateOne({ _id: 'feed' }, { $setOnInsert: { sequence: 0 }, $set: { schemaVersion: 2, preparedAt: new Date() } }, { upsert: true });
        const after = await inspect(client, target, plan);
        if (after.blockers.length || after.commands.length || !after.controlReady || after.notificationCount !== preflight.notificationCount) fail('MAINTENANCE_POSTCHECK_FAILED');
        return { action: 'apply', production: target.production, wave: plan.wave, appliedCommands: preflight.commands.length, controlReady: true, excludedModules, sourceStatusesChanged: false, historicalNotificationsCreated: 0 };
    } finally { await client.close(); }
}
if (require.main === module) run().then(result => console.log(JSON.stringify(result, null, 2))).catch(error => { console.error(JSON.stringify({ error: /^[A-Z0-9_]+$/.test(error.message) ? error.message : 'NOTIFICATION_MAINTENANCE_REFUSED_OR_FAILED', driverDetailsRedacted: true })); process.exitCode = 1; });
module.exports = { parseArgs, verifyBackup, verifyRelease, targetFor, sameIndex, inspect, run };
