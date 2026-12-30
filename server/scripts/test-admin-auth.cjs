// Disposable replica set only. Never loads .env or connects to an existing database.
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { MongoClient } = require('mongodb');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
(async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'chabad-safe-'));
    let mongo; let client;
    try {
        await fs.chmod(root, 0o700);
        const socket = net.createServer(); socket.listen(0, '127.0.0.1'); await once(socket, 'listening');
        const port = socket.address().port; await new Promise(resolve => socket.close(resolve));
        const dbpath = path.join(root, 'db'); await fs.mkdir(dbpath);
        mongo = spawn(process.env.MONGOD_BINARY || 'mongod', [
            '--bind_ip', '127.0.0.1', '--port', String(port), '--dbpath', dbpath,
            '--replSet', 'authqa', '--logpath', path.join(root, 'mongo.log'),
        ], { stdio: 'ignore' });
        let spawnError; mongo.on('error', error => { spawnError = error; });
        client = new MongoClient(`mongodb://127.0.0.1:${port}/`, { directConnection: true, serverSelectionTimeoutMS: 300 });
        let ready = false;
        for (let i = 0; i < 60; i++) {
            if (spawnError || mongo.exitCode !== null) throw Error('OWNED_MONGO_START_FAILED');
            try { await client.connect(); ready = true; break; } catch { await delay(100); }
        }
        if (!ready || (await client.db('admin').command({ serverStatus: 1 })).pid !== mongo.pid) throw Error('OWNED_MONGO_NOT_VERIFIED');
        await client.db('admin').command({ replSetInitiate: { _id: 'authqa', members: [{ _id: 0, host: `127.0.0.1:${port}` }] } });
        ready = false;
        for (let i = 0; i < 100; i++) {
            if ((await client.db('admin').command({ hello: 1 })).isWritablePrimary) { ready = true; break; }
            await delay(100);
        }
        if (!ready) throw Error('NO_PRIMARY');
        const database = `chabad_test_${crypto.randomBytes(16).toString('hex')}`;
        const nonce = crypto.randomBytes(32).toString('hex');
        const db = client.db(database);
        if ((await db.listCollections().toArray()).length) throw Error('DATABASE_NOT_NEW');
        await db.collection('__runtime_identity').insertOne({ _id: 'managed-runtime', nonce, mode: 'test' });
        await db.createCollection('transaction_probe');
        const session = client.startSession();
        try {
            session.startTransaction();
            await db.collection('transaction_probe').insertOne({ proof: true }, { session });
            await session.abortTransaction();
            if (await db.collection('transaction_probe').countDocuments()) throw Error('TRANSACTION_ROLLBACK_FAILED');
        } finally { await session.endSession(); }
        console.log('PASS: owned fresh MongoDB replica set supports transactions; aborted write was not persisted.');
        const manifest = path.join(root, 'runtime.json');
        await fs.writeFile(manifest, JSON.stringify({ mode: 'test', uri: `mongodb://127.0.0.1:${port}/${database}`, database, nonce, mongoPid: mongo.pid }), { mode: 0o600 });
        await client.close(); client = undefined;
        if (!process.argv.includes('--probe-only')) {
            const env = { PATH: process.env.PATH, TMPDIR: os.tmpdir(), NODE_ENV: 'test', SAFE_MONGO_MANIFEST: manifest,
                JWT_SECRET: crypto.randomBytes(32).toString('hex'), ADMIN_AUTH_JWT_SECRET: crypto.randomBytes(32).toString('hex'),
                ADMIN_AUTH_MODE: 'transition', ADMIN_AUTH_TRANSITION_UNTIL: new Date(Date.now() + 3600000).toISOString(),
                ADMIN_PASSWORD: crypto.randomBytes(24).toString('hex'),
                TWILIO_ACCOUNT_SID: 'AC' + '0'.repeat(32), TWILIO_AUTH_TOKEN: 'isolated-only',
                TWILIO_WHATSAPP_FROM: 'whatsapp:+10000000000', ADMIN_WHATSAPP_TO: 'whatsapp:+10000000001' };
            const ui = process.argv.includes('--ui');
            if (ui) Object.assign(env, {
                PLAYWRIGHT_MODULE: process.env.PLAYWRIGHT_MODULE,
                AUTH_UI_ENGINE: process.argv.includes('--webkit') ? 'webkit' : undefined,
                AUTH_UI_PASSWORD: process.argv.includes('--passwords') ? 'true' : undefined,
                AUTH_UI_USERS: process.argv.includes('--users') ? 'true' : undefined,
                TWILIO_ACCOUNT_SID: 'AC' + '0'.repeat(32), TWILIO_AUTH_TOKEN: 'isolated-ui-only',
                TWILIO_WHATSAPP_FROM: 'whatsapp:+10000000000', ADMIN_WHATSAPP_TO: 'whatsapp:+10000000001',
            });
            const test = spawn(process.execPath, ['--require', path.join(__dirname, 'safe-network-preload.cjs'),
                ...(ui ? ['../client/scripts/test-admin-login.cjs'] : ['--test', process.argv.includes('--users') ? 'dist/tests/adminUserManagement.test.js' : process.argv.includes('--passwords') ? 'dist/tests/adminPasswordRecovery.test.js' : 'dist/tests/adminAuth.test.js'])], { cwd: path.resolve(__dirname, '..'), env, stdio: 'inherit' });
            const [code] = await once(test, 'exit'); process.exitCode = code ?? 1;
        }
    } catch {
        console.error('Isolated authentication checks failed; no existing database was used.'); process.exitCode = 1;
    } finally {
        if (client) await client.close();
        if (mongo?.pid && mongo.exitCode === null) { const stopped = once(mongo, 'exit'); mongo.kill('SIGTERM'); await stopped; }
        await fs.rm(root, { recursive: true, force: true });
    }
})();
