// Fresh owned loopback replica set only. No .env, application startup or demo data.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const { MongoClient } = require('mongodb');
const { buildPlan, waves, excludedModules } = require('./notification-maintenance-plan.cjs');
const { inspect, verifyBackup } = require('./admin-notifications-maintenance.cjs');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const checks = [];
const pass = message => { checks.push(message); console.log('PASS', message); };
async function checkRegistrationCounters(uri, database) {
    const mongoose = require('mongoose');
    const { DAYCARE_OPENING } = require('../dist/config/daycareOpening');
    const { notificationModules } = require('../dist/services/adminNotifications/registry');
    const { calculateNotificationCounters, pendingWorkItems } = require('../dist/services/adminNotifications/counters');
    const flagNames = ['ADMIN_NOTIFICATIONS_ENABLED', ...notificationModules.map(module => 'ADMIN_NOTIFICATIONS_' + module.toUpperCase())];
    const previousFlags = flagNames.map(name => [name, process.env[name]]);
    const originalCycle = DAYCARE_OPENING.id;
    const adjacentCycle = offset => {
        const [year, month] = originalCycle.split('-').map(Number);
        return new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 7);
    };
    const flags = (...modules) => {
        for (const name of flagNames) process.env[name] = 'false';
        process.env.ADMIN_NOTIFICATIONS_ENABLED = 'true';
        for (const module of modules) process.env['ADMIN_NOTIFICATIONS_' + module.toUpperCase()] = 'true';
    };
    try {
        assert.match(database, /^chabad_test_[a-f0-9]{32}$/);
        assert.equal(new URL(uri).hostname, '127.0.0.1');
        mongoose.set('autoCreate', false); mongoose.set('autoIndex', false);
        await mongoose.connect(uri, { dbName: database, autoCreate: false, autoIndex: false });
        const db = mongoose.connection.db;
        const registrations = db.collection('daycareregistrations');
        const ids = Array.from({ length: 8 }, () => new mongoose.Types.ObjectId());
        await registrations.insertMany([
            { _id: ids[0], openingCycle: originalCycle, status: 'מתעניין' },
            { _id: ids[1], openingCycle: originalCycle, status: 'מתעניין' },
            { _id: ids[2], status: 'מתעניין' },
            { _id: ids[3], status: 'מתעניין' },
            { _id: ids[4], openingCycle: null, status: 'מתעניין' },
        ]);
        flags('registration');
        const expectQueue = async expected => {
            const counters = await calculateNotificationCounters();
            const queue = await pendingWorkItems('registration');
            assert.equal(counters.registration, expected.length);
            assert.equal(queue.hasMore, false);
            assert.deepEqual(queue.items.map(row => row.key).sort(), expected.map(String).sort());
            return queue;
        };
        const beforeRead = await registrations.find().sort({ _id: 1 }).toArray();
        await expectQueue([ids[0], ids[1]]);
        assert.deepEqual(await registrations.find().sort({ _id: 1 }).toArray(), beforeRead);
        assert.equal(await registrations.countDocuments({ status: 'מתעניין' }), 5);
        pass('registration sidebar and pending list show 2 of 5 inquiries; unassigned history remains unchanged');

        await registrations.insertMany([
            { _id: ids[5], openingCycle: adjacentCycle(-1), status: 'מתעניין' },
            { _id: ids[6], openingCycle: adjacentCycle(1), status: 'מתעניין' },
            { _id: ids[7], openingCycle: '', status: 'מתעניין' },
        ]);
        await expectQueue([ids[0], ids[1]]);
        DAYCARE_OPENING.id = adjacentCycle(1);
        await expectQueue([ids[6]]);
        DAYCARE_OPENING.id = originalCycle;
        await expectQueue([ids[0], ids[1]]);
        pass('cycle changes follow the existing shared configuration; previous, future, null, missing and empty cycles are excluded');

        for (const status of ['שיחה בוצעה', 'הגיע לראות', 'רוצה להירשם', 'נרשם', 'לא רלוונטי']) {
            await registrations.updateOne({ _id: ids[0] }, { $set: { status } });
            await expectQueue([ids[1]]);
        }
        await registrations.updateOne({ _id: ids[0] }, { $set: { status: 'מתעניין' } });
        await expectQueue([ids[0], ids[1]]);
        pass('business status changes affect both views together; only interested inquiries count');

        const caseId = new mongoose.Types.ObjectId();
        await db.collection('daycareonboardings').insertOne({
            _id: caseId, origin: { type: 'daycareRegistration', recordId: ids[1] },
            parentAccessTokenHash: crypto.randomBytes(32).toString('hex'),
            steps: [{ key: 'childAndGuardianDetails', status: 'pendingReview' }],
        });
        await expectQueue([ids[0], caseId]);
        flags('registration', 'onboarding');
        await expectQueue([ids[0], caseId]);
        const enrollmentId = new mongoose.Types.ObjectId(), enrollmentCaseId = new mongoose.Types.ObjectId();
        // Keep unrelated modules' existing rules, including a prior-year submitted enrollment.
        await db.collection('daycareenrollments').insertOne({ _id: enrollmentId, status: 'submitted', schoolYear: '2000-2001' });
        await db.collection('daycareonboardings').insertOne({
            _id: enrollmentCaseId, origin: { type: 'daycareEnrollment', recordId: enrollmentId },
            parentAccessTokenHash: crypto.randomBytes(32).toString('hex'),
            steps: [{ key: 'childAndGuardianDetails', status: 'pendingReview' }],
        });
        flags('registration', 'enrollment', 'onboarding');
        await expectQueue([ids[0], caseId, enrollmentCaseId]);
        flags('enrollment', 'onboarding');
        await expectQueue([caseId, enrollmentCaseId]);
        pass('linked inquiry/case and enrollment/case remain deduplicated; other modules retain their existing scope');

        flags('registration');
        const extra = Array.from({ length: 52 }, () => ({ _id: new mongoose.Types.ObjectId(), openingCycle: originalCycle, status: 'מתעניין' }));
        await registrations.insertMany(extra);
        const first = await pendingWorkItems('registration');
        assert.equal(first.items.length, 50); assert.equal(first.hasMore, true);
        const second = await pendingWorkItems('registration', first.next);
        const all = [...first.items, ...second.items].map(row => row.key);
        const counters = await calculateNotificationCounters();
        assert.equal(counters.registration, 54); assert.equal(all.length, 54);
        assert.equal(new Set(all).size, 54); assert.equal(second.hasMore, false);
        assert.deepEqual(all.sort(), [ids[0], caseId, ...extra.map(row => row._id)].map(String).sort());
        pass('pagination keeps the same cycle/status scope and matches the deduplicated sidebar total');
    } finally {
        DAYCARE_OPENING.id = originalCycle;
        for (const [name, value] of previousFlags) {
            if (value === undefined) delete process.env[name]; else process.env[name] = value;
        }
        await mongoose.disconnect();
    }
}
(async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'chabad-safe-'));
    let mongo, client;
    try {
        await fs.chmod(root, 0o700);
        const socket = net.createServer(); socket.listen(0, '127.0.0.1'); await once(socket, 'listening');
        const port = socket.address().port; await new Promise(resolve => socket.close(resolve));
        const dbpath = path.join(root, 'db'); await fs.mkdir(dbpath);
        mongo = spawn(process.env.MONGOD_BINARY || 'mongod', ['--bind_ip', '127.0.0.1', '--port', String(port), '--dbpath', dbpath, '--replSet', 'notificationmaintenance', '--logpath', path.join(root, 'mongo.log')], { stdio: 'ignore' });
        client = new MongoClient(`mongodb://127.0.0.1:${port}/`, { directConnection: true, serverSelectionTimeoutMS: 300, monitorCommands: true });
        let ready = false;
        for (let i = 0; i < 60; i++) { try { await client.connect(); ready = true; break; } catch { await delay(100); } }
        assert.ok(ready); assert.equal((await client.db('admin').command({ serverStatus: 1 })).pid, mongo.pid);
        await client.db('admin').command({ replSetInitiate: { _id: 'notificationmaintenance', members: [{ _id: 0, host: `127.0.0.1:${port}` }] } });
        ready = false;
        for (let i = 0; i < 100; i++) { if ((await client.db('admin').command({ hello: 1 })).isWritablePrimary) { ready = true; break; } await delay(100); }
        assert.ok(ready);
        const database = 'chabad_test_' + crypto.randomBytes(16).toString('hex'), nonce = crypto.randomBytes(32).toString('hex');
        const uri = `mongodb://127.0.0.1:${port}/${database}`, db = client.db(database);
        await db.collection('__runtime_identity').insertOne({ _id: 'managed-runtime', mode: 'test', nonce });
        const manifest = path.join(root, 'runtime.json'); await fs.writeFile(manifest, JSON.stringify({ mode: 'test', uri, database, nonce, mongoPid: mongo.pid }), { mode: 0o600 });
        const env = { PATH: process.env.PATH, TMPDIR: os.tmpdir(), NODE_ENV: 'test', SAFE_MONGO_MANIFEST: manifest };
        const finalPlan = buildPlan('daycare-finance');
        assert.equal(buildPlan('pilot').sourceIndexes.length, 10); assert.equal(finalPlan.sourceIndexes.length, 30);
        assert.deepEqual(finalPlan.excludedModules, excludedModules);
        assert.ok(finalPlan.sourceIndexes.every(index => !['payments', 'daycareinfantpayments', 'campaigndonationintents'].includes(index.collection)));
        const names = new Set([...finalPlan.sourceIndexes.map(index => index.collection), ...finalPlan.requiredBusinessIndexes.map(index => index.collection)]);
        for (const name of names) await db.createCollection(name);
        for (const index of finalPlan.requiredBusinessIndexes) await db.collection(index.collection).createIndex(index.key, index.options);
        await db.collection('adminauthcontrols').insertOne({ _id: 'admin-auth', mode: 'accounts' });
        const cli = (...args) => spawnSync(process.execPath, [path.join(__dirname, 'admin-notifications-maintenance.cjs'), ...args], { env, encoding: 'utf8' });
        const state = async () => { const collections = await db.listCollections({}, { nameOnly: true }).toArray(); const result = []; for (const row of collections.sort((a,b) => a.name.localeCompare(b.name))) result.push({ name: row.name, count: await db.collection(row.name).countDocuments(), indexes: await db.collection(row.name).indexes() }); return JSON.stringify(result); };
        const before = await state(), commands = [];
        const observer = event => commands.push(event.commandName);
        client.on('commandStarted', observer);
        const dry = await inspect(client, { database, managed: { nonce, mongoPid: mongo.pid }, environment: env }, buildPlan('pilot'));
        client.off('commandStarted', observer);
        assert.deepEqual(dry.blockers, []); assert.equal(dry.controlReady, false);
        assert.ok(commands.every(name => !['insert', 'update', 'delete', 'create', 'createIndexes', 'drop', 'dropIndexes', 'findAndModify'].includes(name)));
        assert.equal(await state(), before);
        const cliDry = cli('dry-run', '--local', '--wave', 'pilot'); assert.equal(cliDry.status, 0, cliDry.stderr); assert.equal(await state(), before);
        pass('pilot/final plans contain 10/30 indexes; direct and CLI dry-runs issue no writes');
        assert.notEqual(cli('apply', '--local', '--wave', 'pilot').status, 0);
        assert.notEqual(cli('plan', '--wave', 'payments').status, 0);
        assert.notEqual(cli('dry-run', '--production', '--wave', 'pilot').status, 0);
        assert.notEqual(cli('plan', '--unexpected').status, 0);
        assert.equal(await state(), before);
        pass('missing approval, unknown flags, excluded wave and unpinned production targets fail closed');
        const privateEnv = path.join(root, 'guard-test.env');
        const unreachableUri = 'mongodb://never-connect.invalid/approved_database';
        await fs.writeFile(privateEnv, 'MONGO_URI=' + unreachableUri + '\nNODE_ENV=production\nPRODUCTION_DATABASE_APPROVAL=ALLOW_PRODUCTION_CONNECTION\n', { mode: 0o600 });
        const rejectedRelease = spawnSync(process.execPath, [path.join(__dirname, 'admin-notifications-maintenance.cjs'), 'apply', '--production', '--wave', 'pilot', '--expected-database', 'approved_database', '--uri-fingerprint', crypto.createHash('sha256').update(unreachableUri).digest('hex'), '--env-file', privateEnv, '--confirm', 'PREPARE_ADMIN_NOTIFICATIONS_V2', '--plan-sha256', buildPlan('pilot').planSha256, '--release-sha', '0'.repeat(40)], { env: { PATH: process.env.PATH }, encoding: 'utf8' });
        assert.notEqual(rejectedRelease.status, 0); assert.match(rejectedRelease.stderr, /RELEASE_SHA_MISMATCH/);
        pass('a mismatched production release is rejected before any database connection');
        for (const wave of waves) {
            const plan = buildPlan(wave.id);
            if (wave.id === 'community') {
                const current = await state();
                const active = spawnSync(process.execPath, [path.join(__dirname, 'admin-notifications-maintenance.cjs'), 'apply', '--local', '--wave', wave.id, '--confirm', 'PREPARE_ADMIN_NOTIFICATIONS_V2', '--plan-sha256', plan.planSha256], { env: { ...env, ADMIN_NOTIFICATIONS_ENABLED: 'true' }, encoding: 'utf8' });
                assert.notEqual(active.status, 0); assert.match(active.stderr, /PAUSE_NOTIFICATION_FLAG/); assert.equal(await state(), current);
            }
            const result = cli('apply', '--local', '--wave', wave.id, '--confirm', 'PREPARE_ADMIN_NOTIFICATIONS_V2', '--plan-sha256', plan.planSha256);
            assert.equal(result.status, 0, result.stderr);
            const repeat = cli('apply', '--local', '--wave', wave.id, '--confirm', 'PREPARE_ADMIN_NOTIFICATIONS_V2', '--plan-sha256', plan.planSha256);
            assert.equal(repeat.status, 0, repeat.stderr); assert.equal(JSON.parse(repeat.stdout).appliedCommands, 0);
            assert.equal(await db.collection('adminnotifications').countDocuments(), 0);
        }
        await db.collection('adminnotificationcontrols').updateOne({ _id: 'feed' }, { $set: { sequence: 42 } });
        assert.equal(cli('apply', '--local', '--wave', 'pilot', '--confirm', 'PREPARE_ADMIN_NOTIFICATIONS_V2', '--plan-sha256', buildPlan('pilot').planSha256).status, 0);
        assert.equal((await db.collection('adminnotificationcontrols').findOne({ _id: 'feed' })).sequence, 42);
        assert.ok((await db.listCollections().toArray()).every(row => !['payments', 'daycareinfantpayments', 'campaigndonationintents'].includes(row.name)));
        pass('all six waves apply idempotently; active producers block new DDL; no history, excluded collections or sequence reset');
        const blocked = await inspect(client, { database, environment: { ADMIN_NOTIFICATIONS_INFANT: 'true' } }, finalPlan);
        assert.ok(blocked.blockers.includes('EXCLUDED_NOTIFICATION_FLAG_ENABLED'));
        await db.collection('families').dropIndex('phone_1');
        const missing = await inspect(client, { database, environment: {} }, finalPlan);
        assert.ok(missing.blockers.some(code => code.startsWith('BUSINESS_UNIQUE_INDEX_MISSING:families')));
        await db.collection('families').createIndex({ phone: 1 }, { unique: true });
        pass('excluded flags and missing business unique indexes block preparation');
        const archive = path.join(root, 'integrity-test.bin'), proofPath = path.join(root, 'backup-proof.json');
        const bytes = crypto.randomBytes(64); await fs.writeFile(archive, bytes, { mode: 0o600 });
        const proof = { version: 1, database, uriFingerprint: 'a'.repeat(64), releaseSha: 'b'.repeat(40), createdAt: new Date().toISOString(), authMode: 'accounts', collections: ['adminusers','adminsessions','admincredentialtokens','authratelimits','adminsecurityevents','adminauthcontrols'], archiveFile: path.basename(archive), archiveSha256: crypto.createHash('sha256').update(bytes).digest('hex'), restore: { pass: true, contentAndIndexesMatch: true, sourceStableDuringDump: true, verifiedAt: new Date().toISOString() } };
        const proofArgs = { 'backup-manifest': proofPath, 'release-sha': proof.releaseSha }, target = { database, fingerprint: proof.uriFingerprint };
        await fs.writeFile(proofPath, JSON.stringify(proof), { mode: 0o600 }); assert.equal(verifyBackup(proofArgs, target).restoreVerified, true);
        await fs.writeFile(proofPath, JSON.stringify({ ...proof, collections: [] })); assert.throws(() => verifyBackup(proofArgs, target), /BACKUP_MISSING_PERSONAL_AUTH/);
        await fs.writeFile(proofPath, JSON.stringify({ ...proof, createdAt: new Date(Date.now() - 90000000).toISOString() })); assert.throws(() => verifyBackup(proofArgs, target), /BACKUP_PROOF_NOT_CURRENT/);
        await fs.writeFile(proofPath, JSON.stringify(proof)); await fs.writeFile(archive, crypto.randomBytes(64)); assert.throws(() => verifyBackup(proofArgs, target), /BACKUP_ARCHIVE_INTEGRITY/);
        pass('fresh pinned backup proof is mandatory; pre-auth, expired and corrupt backups are rejected');
        await checkRegistrationCounters(uri, database);
        if (process.env.NOTIFICATION_MAINTENANCE_REPORT) await fs.writeFile(process.env.NOTIFICATION_MAINTENANCE_REPORT, JSON.stringify({ checkedAt: new Date().toISOString(), checks, pass: true, productionWrites: false }, null, 2));
    } finally {
        if (client) await client.close();
        if (mongo?.pid && mongo.exitCode === null) { const stopped = once(mongo, 'exit'); mongo.kill('SIGTERM'); await stopped; }
        await fs.rm(root, { recursive: true, force: true });
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
