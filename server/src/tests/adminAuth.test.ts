import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';
import { connectDB } from '../config/connectDB';
import { withMaintenanceAuthorization } from '../config/maintenanceAuthorization';
import { adminAudience, adminIssuer, adminJwtSecret, AdminAuthError } from '../config/adminAuth';
import { AdminAuthControl, AdminCredentialToken, AdminSecurityEvent, AdminSession, AdminUser, AuthRateLimit } from '../models/AdminAuth';
import { adminAuthRoutes } from '../routes/adminAuth';
import { requireAdmin } from '../middleware/adminAuth';
import { assertAdminAuthStartup, consumeAdminRateLimit, digestAdminToken, legacyAdminAllowed } from '../services/adminAuthService';
import { assertAdminMongoTransactions, bootstrapFirstAdmin, completeAdminAuthMigration, prepareAdminAuthMigration } from '../services/adminAuthMigrationService';
import { hashAdminPassword, verifyAdminPassword } from '../services/adminPasswordService';
import { resetAdminPassword } from '../services/adminPasswordRecoveryService';

test('admin authentication: disposable replica set integration', { skip: !process.env.SAFE_MONGO_MANIFEST }, async t => {
    const password = 'fixture-only long password אבג';
    const email = 'admin@example.invalid';
    const sharedSecret = process.env.JWT_SECRET;
    const initialEnv = { mode: process.env.ADMIN_AUTH_MODE, deadline: process.env.ADMIN_AUTH_TRANSITION_UNTIL, node: process.env.NODE_ENV, key: process.env.ADMIN_AUTH_JWT_SECRET };
    await connectDB();
    const app = express(); app.set('trust proxy', 1); app.use(express.json());
    app.use('/auth', adminAuthRoutes);
    app.get('/existing-module', requireAdmin, (_req, res) => res.json({ actor: res.locals.adminActor }));
    app.patch('/existing-module', requireAdmin, (_req, res) => res.json({ success: true }));
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server.once('listening', resolve));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const request = (path: string, method = 'GET', body?: unknown, headers: Record<string, string> = {}) => fetch(base + path, {
        method, headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json', ...headers },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const login = async (rememberMe = false, extra: Record<string, string> = {}) => {
        const response = await request('/auth/login', 'POST', { email: ' Admin@Example.Invalid ', password, rememberMe }, extra);
        assert.equal(response.status, 200);
        const body = await response.json();
        const cookies = response.headers.getSetCookie();
        const cookie = cookies.find(value => /^(__Host-admin_session|admin_session)=/.test(value) && !value.includes('Expires=Thu, 01 Jan 1970'))!;
        assert.ok(cookie); return { response, body, cookie: cookie.split(';')[0], cookieHeader: cookie };
    };
    const resetCounters = () => AuthRateLimit.deleteMany({});
    let userId = '';
    try {
        await t.test('transaction support is checked and maintenance requires explicit authorization', async () => {
            await assertAdminMongoTransactions();
            await assert.rejects(prepareAdminAuthMigration(new Date(Date.now() + 3600000)), /EXPLICIT_MAINTENANCE_REQUIRED/);
            assert.equal(await AdminAuthControl.countDocuments(), 0);
            const admin = mongoose.connection.db!.admin();
            const mock = t.mock.method(mongoose.connection.db!, 'admin', () => ({ command: async () => ({ logicalSessionTimeoutMinutes: 30, maxWireVersion: 25 }) }) as never);
            await assert.rejects(assertAdminMongoTransactions(), (error: unknown) => error instanceof AdminAuthError && error.code === 'AUTH_TRANSACTIONS_REQUIRED');
            mock.mock.restore(); assert.ok(admin);
        });
        await t.test('explicit preparation creates indexes; an overdue target warns without locking out login or bootstrap', async () => {
            await withMaintenanceAuthorization(() => prepareAdminAuthMigration(new Date(Date.now() + 3600000)));
            await assertAdminAuthStartup();
            const options = await request('/auth/options'); assert.equal(options.status, 200);
            assert.deepEqual(await options.json(), { success: true, personalLoginAvailable: true, legacyLoginAvailable: true });
            process.env.ADMIN_AUTH_MODE = 'legacy';
            await assertAdminAuthStartup(); assert.equal(await legacyAdminAllowed(), true, 'preparation must not lock out the existing UI');
            process.env.ADMIN_AUTH_MODE = initialEnv.mode;
            await assert.rejects(withMaintenanceAuthorization(() => prepareAdminAuthMigration(new Date(Date.now() + 3600000))), /ALREADY_PREPARED/);
            await assert.rejects(withMaintenanceAuthorization(() => completeAdminAuthMigration(new mongoose.Types.ObjectId().toString(), 'CONFIRM_DISABLE_SHARED_ADMIN_AUTH')), /MIGRATION_NOT_READY/);
            await AdminAuthControl.updateOne({ _id: 'admin-auth' }, { $set: { transitionUntil: new Date(Date.now() - 1000) } });
            process.env.ADMIN_AUTH_TRANSITION_UNTIL = new Date(Date.now() - 1000).toISOString();
            const warning = t.mock.method(console, 'warn', () => undefined);
            for (const mode of ['legacy', 'transition']) {
                process.env.ADMIN_AUTH_MODE = mode;
                await assertAdminAuthStartup();
                assert.equal(await legacyAdminAllowed(), true);
                assert.equal((await request('/auth/login', 'POST', { password: process.env.ADMIN_PASSWORD })).status, 200);
            }
            assert.equal(warning.mock.calls.length, 1, 'one operational alert per target, without flooding request logs');
            assert.ok(warning.mock.calls.every(call => String(call.arguments[0]).startsWith('ADMIN_AUTH_TRANSITION_OVERDUE')));
            warning.mock.restore();
            process.env.ADMIN_AUTH_MODE = initialEnv.mode;
            await withMaintenanceAuthorization(() => bootstrapFirstAdmin(' Admin@Example.Invalid ', 'מנהל בדיקה', password));
            await assert.rejects(withMaintenanceAuthorization(() => bootstrapFirstAdmin('other@example.invalid', 'בדיקה', password)), /FIRST_ADMIN_ALREADY_EXISTS/);
            const user = await AdminUser.findOne({ emailNormalized: email }).select('+passwordHash'); assert.ok(user); userId = user.id;
            assert.match(user.passwordHash!, /^\$argon2id\$/); assert.notEqual(user.passwordHash, password);
            assert.equal(await verifyAdminPassword(password, user.passwordHash), true);
            assert.equal(await verifyAdminPassword('incorrect', user.passwordHash), false);
            assert.equal((await AdminUser.findById(userId).lean())?.passwordHash, undefined);
            await assert.rejects(hashAdminPassword('short'), /15/);
            const anotherHash = await hashAdminPassword(password); assert.notEqual(anotherHash, user.passwordHash);
            await assert.rejects(AdminUser.create({ emailNormalized: email, displayName: 'duplicate', status: 'invited' }), (error: unknown) => (error as { code: number }).code === 11000);
            const tokenIndexes = await AdminCredentialToken.collection.indexes(); assert.ok(tokenIndexes.some(index => index.unique && index.key.tokenHash === 1));
        });
        await t.test('login/me preserve existing actor shape, session cookie and no sensitive response fields', async () => {
            const auth = await login();
            assert.match(auth.cookieHeader, /HttpOnly/); assert.match(auth.cookieHeader, /SameSite=Lax/);
            assert.doesNotMatch(auth.cookieHeader, /Max-Age|Expires=/);
            assert.equal(auth.response.headers.get('cache-control'), 'no-store');
            const identity = await request('/auth/me', 'GET', undefined, { Cookie: auth.cookie }); assert.equal(identity.status, 200);
            const me = await identity.json(); assert.deepEqual(me.user, { id: userId, label: 'מנהל בדיקה', email });
            assert.equal(me.authKind, 'personal'); assert.equal(me.session.rememberMe, false);
            assert.equal((await AdminSession.findById(me.session.id).lean())?.sessionIdHash, undefined);
            const moduleResponse = await request('/existing-module', 'GET', undefined, { Cookie: auth.cookie });
            assert.deepEqual(await moduleResponse.json(), { actor: { id: userId, label: 'מנהל בדיקה' } });
            const serialized = JSON.stringify(me); assert.doesNotMatch(serialized, /passwordHash|sessionIdHash|sid|\$argon2/);
            const remembered = await login(true); assert.match(remembered.cookieHeader, /Max-Age=604800/);
            const decoded = jwt.verify(remembered.body.token, adminJwtSecret(), { issuer: adminIssuer, audience: adminAudience, algorithms: ['HS256'] }) as jwt.JwtPayload;
            assert.equal(decoded.exp! - decoded.iat!, 604800); assert.equal(decoded.sub, userId); assert.equal(decoded.label, undefined);
            const record = await AdminSession.findOne({ sessionIdHash: digestAdminToken(decoded.sid) }).select('+sessionIdHash'); assert.ok(record); assert.notEqual(record.sessionIdHash, decoded.sid);
        });
        await t.test('invalid, missing, disabled and nonexistent credentials share the same response', async () => {
            await resetCounters();
            const wrong = await request('/auth/login', 'POST', { email, password: 'wrong' }); assert.equal(wrong.status, 401); const expected = await wrong.json();
            const absent = await request('/auth/login', 'POST', { email: 'absent@example.invalid', password }); assert.equal(absent.status, 401); assert.deepEqual(await absent.json(), expected);
            await AdminUser.updateOne({ _id: userId }, { $set: { status: 'disabled' } });
            const disabled = await request('/auth/login', 'POST', { email, password }); assert.equal(disabled.status, 401); assert.deepEqual(await disabled.json(), expected);
            await AdminUser.updateOne({ _id: userId }, { $set: { status: 'active' } });
            for (const body of [{ email: { $ne: null }, password }, { email, password: { $ne: null } }, { email, password: '' }, { email, password, rememberMe: 'yes' }]) {
                const invalid = await request('/auth/login', 'POST', body); assert.equal(invalid.status, 401); assert.deepEqual(await invalid.json(), expected);
            }
        });
        await t.test('logout revokes a copied token; logout-all revokes every session', async () => {
            await resetCounters(); const first = await login(); const second = await login(true);
            const logout = await request('/auth/logout', 'POST', {}, { Cookie: first.cookie }); assert.equal(logout.status, 200);
            assert.equal((await request('/auth/me', 'GET', undefined, { Cookie: first.cookie })).status, 401);
            assert.equal((await request('/auth/me', 'GET', undefined, { Cookie: second.cookie })).status, 200);
            const third = await login();
            assert.equal((await request('/auth/logout-all', 'POST', {}, { Cookie: second.cookie })).status, 200);
            for (const auth of [second, third]) assert.equal((await request('/auth/me', 'GET', undefined, { Cookie: auth.cookie })).status, 401);
        });
        await t.test('expiry, idle timeout, disabled user and version changes deny existing sessions', async () => {
            await resetCounters();
            for (const change of ['expiry', 'idle', 'disabled', 'version']) {
                const auth = await login(); const me = await (await request('/auth/me', 'GET', undefined, { Cookie: auth.cookie })).json();
                if (change === 'expiry') await AdminSession.updateOne({ _id: me.session.id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
                if (change === 'idle') await AdminSession.updateOne({ _id: me.session.id }, { $set: { lastSeenAt: new Date(Date.now() - 3600001) } });
                if (change === 'disabled') await AdminUser.updateOne({ _id: userId }, { $set: { status: 'disabled' } });
                if (change === 'version') await AdminUser.updateOne({ _id: userId }, { $inc: { authVersion: 1 } });
                const rejected = await request('/auth/me', 'GET', undefined, { Cookie: auth.cookie }); assert.equal(rejected.status, 401);
                if (change === 'expiry' || change === 'idle') assert.equal((await rejected.json()).code, 'SESSION_EXPIRED');
                await AdminUser.updateOne({ _id: userId }, { $set: { status: 'active' } });
            }
        });
        await t.test('shared limit is atomic across independent callers and HTTP returns Retry-After', async () => {
            await resetCounters();
            const results = await Promise.all(Array.from({ length: 16 }, () => consumeAdminRateLimit('parallel-test', 'private-account', 5)));
            assert.equal(results.filter(result => result.allowed).length, 5);
            const stored = await AuthRateLimit.find().lean(); assert.doesNotMatch(JSON.stringify(stored), /private-account/);
            for (let i = 0; i < 10; i++) assert.equal((await request('/auth/login', 'POST', { email, password: 'wrong' }, { 'X-Forwarded-For': `127.1.0.${i + 1}` })).status, 401);
            const limited = await request('/auth/login', 'POST', { email, password }, { 'X-Forwarded-For': '127.1.0.100' }); assert.equal(limited.status, 429); assert.ok(Number(limited.headers.get('retry-after')) > 0);
            assert.equal(await AuthRateLimit.countDocuments({ _id: /admin@example/ }), 0);
        });
        await t.test('JWT claims, dedicated secret, malformed cookies and mutation origin are enforced', async () => {
            await resetCounters(); const auth = await login();
            const payload = jwt.decode(auth.body.token) as jwt.JwtPayload; const { iat, exp, aud, iss, ...claims } = payload;
            const badTokens = [
                jwt.sign(claims, process.env.JWT_SECRET!, { issuer: adminIssuer, audience: adminAudience, expiresIn: '1h' }),
                jwt.sign(claims, adminJwtSecret(), { issuer: 'wrong', audience: adminAudience, expiresIn: '1h' }),
                jwt.sign(claims, adminJwtSecret(), { issuer: adminIssuer, audience: 'wrong', expiresIn: '1h' }),
                jwt.sign(claims, adminJwtSecret(), { algorithm: 'HS384', issuer: adminIssuer, audience: adminAudience, expiresIn: '1h' }),
                jwt.sign(claims, adminJwtSecret(), { issuer: adminIssuer, audience: adminAudience, expiresIn: -1 }),
                jwt.sign(claims, adminJwtSecret(), { issuer: adminIssuer, audience: adminAudience }),
            ];
            for (const token of badTokens) assert.equal((await request('/auth/me', 'GET', undefined, { Cookie: `admin_session=${token}` })).status, 401);
            assert.equal((await request('/auth/me', 'GET', undefined, { Cookie: 'admin_session=%ZZ' })).status, 401);
            assert.equal((await request('/existing-module', 'PATCH', {}, { Cookie: auth.cookie, Origin: 'https://untrusted.invalid' })).status, 403);
            assert.equal((await request('/existing-module', 'PATCH', {}, { Cookie: auth.cookie, 'Content-Type': 'text/plain' })).status, 415);
            assert.equal((await request('/existing-module', 'PATCH', {}, { Cookie: auth.cookie })).status, 200);
            assert.equal(process.env.JWT_SECRET, sharedSecret);
        });
        await t.test('temporary database errors are 503 without secrets; key misconfiguration fails closed', async () => {
            await resetCounters(); const auth = await login();
            const failure = t.mock.method(AdminSession, 'findOne', () => { throw new Error('PRIVATE_DATABASE_PAYLOAD'); });
            const failed = await request('/auth/me', 'GET', undefined, { Cookie: auth.cookie }); assert.equal(failed.status, 503);
            const text = await failed.text(); assert.match(text, /AUTH_TEMPORARILY_UNAVAILABLE/); assert.doesNotMatch(text, /PRIVATE_DATABASE_PAYLOAD|passwordHash/); failure.mock.restore();
            process.env.ADMIN_AUTH_JWT_SECRET = process.env.JWT_SECRET; assert.throws(adminJwtSecret, /שירות/);
            process.env.ADMIN_AUTH_JWT_SECRET = initialEnv.key;
        });
        await t.test('production cookies require HTTPS and never expose bearer tokens, including spoofed local origins', async () => {
            await resetCounters(); process.env.NODE_ENV = 'production';
            const insecure = await request('/auth/login', 'POST', { email, password }, { Origin: 'https://chabadyafo.org' }); assert.equal(insecure.status, 400);
            const spoofed = await request('/auth/login', 'POST', { email, password }, { 'X-Forwarded-Proto': 'https' }); assert.equal(spoofed.status, 403);
            const auth = await login(true, { 'X-Forwarded-Proto': 'https', Origin: 'https://chabadyafo.org' });
            assert.match(auth.cookieHeader, /^__Host-admin_session=/); assert.match(auth.cookieHeader, /Secure/); assert.match(auth.cookieHeader, /HttpOnly/); assert.doesNotMatch(auth.cookieHeader, /Domain=/); assert.equal(auth.body.token, undefined);
            const me = await request('/auth/me', 'GET', undefined, { Cookie: auth.cookie, 'X-Forwarded-Proto': 'https' }); assert.equal(me.status, 200);
            process.env.NODE_ENV = initialEnv.node;
        });
        await t.test('only explicit cutover after verified recovery and re-login disables legacy; rollback cannot reopen it', async () => {
            await resetCounters();
            const legacy = await request('/auth/login', 'POST', { password: process.env.ADMIN_PASSWORD }); assert.equal(legacy.status, 200);
            const legacyToken = (await legacy.json()).token;
            assert.equal((await request('/existing-module', 'GET', undefined, { Authorization: `Bearer ${legacyToken}` })).status, 200);
            assert.equal((await request('/auth/logout-all', 'POST', {}, { Authorization: `Bearer ${legacyToken}` })).status, 403);
            assert.equal(await legacyAdminAllowed(), true, 'both elapsed targets remain advisory');
            await assert.rejects(withMaintenanceAuthorization(() => completeAdminAuthMigration(new mongoose.Types.ObjectId().toString(), 'CONFIRM_DISABLE_SHARED_ADMIN_AUTH')), /VERIFIED_RECENT/);
            const auth = await login(); const me = await (await request('/auth/me', 'GET', undefined, { Cookie: auth.cookie })).json();
            await assert.rejects(withMaintenanceAuthorization(() => completeAdminAuthMigration(me.session.id, 'wrong', true)), /EXPLICIT_CUTOVER/);
            await assert.rejects(withMaintenanceAuthorization(() => completeAdminAuthMigration(me.session.id, 'CONFIRM_DISABLE_SHARED_ADMIN_AUTH', true)), /VERIFIED_PASSWORD_RECOVERY/);
            const resetToken = randomBytes(32).toString('base64url');
            const user = await AdminUser.findById(userId);
            await AdminCredentialToken.create({ tokenHash: digestAdminToken(resetToken), userId, purpose: 'reset', authVersion: user!.authVersion, expiresAt: new Date(Date.now() + 1200000) });
            await resetAdminPassword(resetToken, password);
            await assert.rejects(withMaintenanceAuthorization(() => completeAdminAuthMigration(me.session.id, 'CONFIRM_DISABLE_SHARED_ADMIN_AUTH', true)), /VERIFIED_RECENT/);
            const verifiedAuth = await login(); const verifiedMe = await (await request('/auth/me', 'GET', undefined, { Cookie: verifiedAuth.cookie })).json();
            await assert.rejects(withMaintenanceAuthorization(() => completeAdminAuthMigration(verifiedMe.session.id, 'CONFIRM_DISABLE_SHARED_ADMIN_AUTH')), /VERIFIED_PASSWORD_RECOVERY/);
            await withMaintenanceAuthorization(() => completeAdminAuthMigration(verifiedMe.session.id, 'CONFIRM_DISABLE_SHARED_ADMIN_AUTH', true));
            assert.equal(await legacyAdminAllowed(), false);
            assert.equal((await request('/existing-module', 'GET', undefined, { Authorization: `Bearer ${legacyToken}` })).status, 401);
            assert.equal((await request('/auth/login', 'POST', { password: process.env.ADMIN_PASSWORD })).status, 401);
            process.env.ADMIN_AUTH_MODE = 'legacy'; await assert.rejects(assertAdminAuthStartup(), /PREPARED_REQUIRES/);
            assert.equal(await legacyAdminAllowed(), false);
            process.env.ADMIN_AUTH_MODE = 'accounts'; await assertAdminAuthStartup();
            assert.deepEqual(await (await request('/auth/options')).json(), { success: true, personalLoginAvailable: true, legacyLoginAvailable: false });
            assert.equal((await request('/auth/me', 'GET', undefined, { Cookie: verifiedAuth.cookie })).status, 200);
            const events = JSON.stringify(await AdminSecurityEvent.find().lean()); assert.doesNotMatch(events, /passwordHash|fixture-only|admin@example|sessionIdHash/);
        });
    } finally {
        process.env.NODE_ENV = initialEnv.node; process.env.ADMIN_AUTH_MODE = initialEnv.mode;
        process.env.ADMIN_AUTH_TRANSITION_UNTIL = initialEnv.deadline; process.env.ADMIN_AUTH_JWT_SECRET = initialEnv.key;
        await new Promise<void>(resolve => server.close(() => resolve())); await mongoose.disconnect();
    }
});
