import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { connectDB } from '../config/connectDB';
import { env } from '../config/env';
import { withMaintenanceAuthorization } from '../config/maintenanceAuthorization';
import { AdminCredentialToken, AdminSecurityEvent, AdminSession, AdminUser, AuthRateLimit } from '../models/AdminAuth';
import { prepareAdminAuthMigration, bootstrapFirstAdmin } from '../services/adminAuthMigrationService';
import { digestAdminToken } from '../services/adminAuthService';
import { hashAdminPassword, verifyAdminPassword } from '../services/adminPasswordService';
import { issueAdminPasswordReset, changeAdminPassword } from '../services/adminPasswordRecoveryService';
import { createAdminUser, reauthenticateAdminManager } from '../services/adminUserManagementService';
import { adminAuthRoutes } from '../routes/adminAuth';
import { adminUserRoutes } from '../routes/adminUserRoutes';
const { startMockAuthSmtp, decodeMockSmtpText } = require('../../scripts/mock-auth-smtp.cjs');
const password = 'fixture manager personal password אבג';

test('admin users, invitations and sessions: owned replica set + mock SMTP', { skip: !process.env.SAFE_MONGO_MANIFEST }, async t => {
    const smtp = await startMockAuthSmtp();
    Object.assign(env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: smtp.port, SMTP_SECURE: false, SMTP_USER: 'sender@example.invalid', SMTP_PASS: 'mock-only' });
    process.env.ADMIN_AUTH_PUBLIC_ORIGIN = 'http://localhost:5173';
    await connectDB(); await withMaintenanceAuthorization(() => prepareAdminAuthMigration(new Date(Date.now() + 3600000)));
    await withMaintenanceAuthorization(() => bootstrapFirstAdmin('first@example.invalid', 'מנהל ראשון', password));
    const first = await AdminUser.findOne({ emailNormalized: 'first@example.invalid' }); assert.ok(first);
    const hash = await hashAdminPassword(password);
    const app = express(); app.use(express.json()); app.use('/auth', adminAuthRoutes); app.use('/users', adminUserRoutes);
    const server = app.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const request = (path: string, method = 'GET', data?: unknown, cookie?: string, headers: Record<string, string> = {}) => fetch(base + path, { method,
        headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...headers }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
    const login = async (email = first.emailNormalized, customPassword = password, headers: Record<string, string> = {}) => {
        const response = await request('/auth/login', 'POST', { email, password: customPassword }, undefined, headers); assert.equal(response.status, 200);
        const cookie = response.headers.getSetCookie().find(value => value.startsWith('admin_session=') && !value.includes('Expires=Thu, 01 Jan 1970')); assert.ok(cookie); return cookie.split(';')[0];
    };
    const rows = async (cookie: string) => { const response = await request('/users', 'GET', undefined, cookie); assert.equal(response.status, 200); return (await response.json()).data as { id: string; revision: number; status: string; email: string; displayName: string }[]; };
    const row = async (cookie: string, id: string) => { const found = (await rows(cookie)).find(user => user.id === id); assert.ok(found); return found; };
    const token = (index = smtp.messages.length - 1) => { const match = decodeMockSmtpText(smtp.messages[index].raw).match(/\/admin\/accept-invitation#token=([A-Za-z0-9_-]{43})/); assert.ok(match); return match[1] as string; };
    const create = async (cookie: string, email = 'invited@example.invalid') => {
        const response = await request('/users', 'POST', { displayName: 'מנהל מוזמן', email, currentPassword: password }, cookie); assert.equal(response.status, 200); return await response.json();
    };
    const fixture = (email: string) => AdminUser.create({ emailNormalized: email, displayName: email.split('@')[0], status: 'active', passwordHash: hash, authVersion: 1 });
    const accept = (value: string, newPassword = password) => request('/auth/accept-invitation', 'POST', { token: value, password: newPassword });
    const status = async (cookie: string, id: string, next: string, revision?: number) => request(`/users/${id}/status`, 'PATCH', { status: next, revision: revision ?? (await row(cookie, id)).revision, currentPassword: password }, cookie);
    const scenario = (name: string, action: () => Promise<void>) => t.test(name, async () => {
        await AdminSession.deleteMany({}); await AdminCredentialToken.deleteMany({}); await AuthRateLimit.deleteMany({}); await AdminSecurityEvent.deleteMany({});
        await AdminUser.deleteMany({ _id: { $ne: first._id } }); await AdminUser.updateOne({ _id: first._id }, { $set: { status: 'active', emailNormalized: 'first@example.invalid', displayName: 'מנהל ראשון', passwordHash: hash }, $inc: { authVersion: 1 } });
        smtp.messages.length = 0; smtp.attempts = 0; smtp.failNext = false;
        await action();
    });
    try {
        await scenario('all management/session APIs require personal authentication and Origin/JSON protection', async () => {
            assert.equal((await request('/users')).status, 401);
            assert.equal((await request('/users', 'POST', {})).status, 401);
            assert.equal((await request('/auth/sessions')).status, 401);
            const legacy = jwt.sign({ role: 'admin' }, process.env.JWT_SECRET!);
            for (const path of ['/users', '/auth/sessions']) assert.equal((await request(path, 'GET', undefined, `admin_token=${legacy}`)).status, 403);
            assert.equal((await request('/users', 'POST', { displayName: 'bad', email: 'bad@example.invalid', currentPassword: password }, `admin_token=${legacy}`)).status, 403);
            const cookie = await login();
            assert.equal((await request('/users', 'POST', {}, cookie, { Origin: 'https://untrusted.invalid' })).status, 403);
            assert.equal((await request('/users', 'POST', {}, cookie, { 'Content-Type': 'text/plain' })).status, 415);
            assert.equal(await AdminUser.countDocuments(), 1); assert.equal(smtp.messages.length, 0);
        });
        await scenario('every sensitive action reauthenticates; requests are whitelisted and rate limited', async () => {
            const cookie = await login();
            for (const currentPassword of [undefined, 'wrong', { $ne: null }]) assert.equal((await request('/users', 'POST', { displayName: 'בדיקה', email: 'other@example.invalid', currentPassword }, cookie)).status, 400);
            assert.equal((await request('/users', 'POST', { displayName: 'בדיקה', email: 'other@example.invalid', currentPassword: password, status: 'active' }, cookie)).status, 400);
            for (let i = 0; i < 7; i++) assert.equal((await request('/users', 'POST', { displayName: 'בדיקה', email: 'other@example.invalid', currentPassword: 'wrong' }, cookie)).status, 400);
            const limited = await request('/users', 'POST', { displayName: 'בדיקה', email: 'other@example.invalid', currentPassword: password }, cookie); assert.equal(limited.status, 429); assert.ok(limited.headers.get('retry-after'));
            assert.equal(await AdminUser.countDocuments(), 1); assert.equal(smtp.messages.length, 0);
            assert.ok(await AdminSecurityEvent.exists({ action: 'adminReauthentication', outcome: 'denied' }));
        });
        await scenario('create stores an invited user without a password, a hashed 24h token, and safe DTOs', async () => {
            const cookie = await login(), result = await create(cookie, ' Invited@Example.Invalid ');
            assert.equal(result.user.email, 'invited@example.invalid'); assert.equal(result.user.status, 'invited'); assert.equal(result.invitationSent, true);
            const secret = token(), credential = await AdminCredentialToken.findOne({ userId: result.user.id }).select('+tokenHash'); assert.ok(credential);
            assert.equal(credential.tokenHash, digestAdminToken(secret)); const lifetime = credential.expiresAt.getTime() - (credential.get('createdAt') as Date).getTime(); assert.ok(lifetime > 86398000 && lifetime <= 86400000);
            assert.equal((await AdminUser.findById(result.user.id).select('+passwordHash'))?.passwordHash, undefined);
            assert.equal((await request('/auth/login', 'POST', { email: result.user.email, password })).status, 401);
            assert.doesNotMatch(JSON.stringify(await rows(cookie)), /passwordHash|authVersion|tokenHash|credentialRevision/);
            assert.doesNotMatch(JSON.stringify(result), new RegExp(secret));
            const duplicate = await request('/users', 'POST', { displayName: 'duplicate', email: result.user.email, currentPassword: password }, cookie); assert.equal(duplicate.status, 409);
        });
        await scenario('resend invalidates the previous link and enforces a shared cooldown', async () => {
            const cookie = await login(), result = await create(cookie), old = token();
            const resent = await request(`/users/${result.user.id}/invitation`, 'POST', { revision: result.user.revision, currentPassword: password }, cookie); assert.equal(resent.status, 200); assert.equal((await resent.json()).invitationSent, true);
            const replacement = token(); assert.notEqual(old, replacement);
            assert.equal((await request('/auth/invitation-token/validate', 'POST', { token: old })).status, 404);
            assert.equal((await request('/auth/invitation-token/validate', 'POST', { token: replacement })).status, 200);
            const throttled = await request(`/users/${result.user.id}/invitation`, 'POST', { revision: (await row(cookie, result.user.id)).revision, currentPassword: password }, cookie); assert.equal(throttled.status, 429);
            assert.equal(smtp.messages.length, 2);
        });
        await scenario('invitation expiry, wrong purpose, short password and parallel one-time acceptance', async () => {
            const cookie = await login(), result = await create(cookie), invitation = token();
            assert.equal((await request('/auth/reset-password', 'POST', { token: invitation, password })).status, 404);
            assert.equal((await accept(invitation, 'short')).status, 400);
            const accepted = await Promise.all([accept(invitation), accept(invitation)]); assert.deepEqual(accepted.map(response => response.status).sort(), [200, 404]);
            const activated = await AdminUser.findById(result.user.id).select('+passwordHash'); assert.ok(activated); assert.equal(activated.status, 'active'); assert.equal(await verifyAdminPassword(password, activated.passwordHash), true);
            assert.equal(await AdminSecurityEvent.countDocuments({ action: 'adminInvitationAccepted' }), 1);
            await login(result.user.email);
            const expired = await create(cookie, 'expired@example.invalid'), expiredToken = token();
            await AdminCredentialToken.updateOne({ userId: expired.user.id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
            const response = await accept(expiredToken); assert.equal(response.status, 404); assert.equal((await response.json()).code, 'INVITATION_LINK_UNAVAILABLE');
        });
        await scenario('disable revokes all target sessions/reset links; reenable does not revive old sessions', async () => {
            const other = await fixture('other@example.invalid'), cookie = await login(), second = await login(other.emailNormalized), third = await login(other.emailNormalized);
            await issueAdminPasswordReset(other.emailNormalized);
            assert.equal((await status(cookie, other.id, 'disabled')).status, 200);
            for (const value of [second, third]) assert.equal((await request('/auth/me', 'GET', undefined, value)).status, 401);
            assert.equal(await AdminCredentialToken.countDocuments({ userId: other.id, consumedAt: null }), 0);
            assert.equal((await request('/auth/login', 'POST', { email: other.emailNormalized, password })).status, 401);
            assert.equal((await status(cookie, other.id, 'active')).status, 200);
            assert.equal((await request('/auth/me', 'GET', undefined, second)).status, 401); await login(other.emailNormalized);
        });
        await scenario('unactivated disabled accounts require a fresh invitation to reactivate', async () => {
            const cookie = await login(), result = await create(cookie), old = token();
            assert.equal((await status(cookie, result.user.id, 'disabled')).status, 200); assert.equal((await accept(old)).status, 404);
            const enabled = await status(cookie, result.user.id, 'active'); assert.equal(enabled.status, 200); assert.equal((await enabled.json()).user.status, 'invited');
            assert.equal(await AdminUser.countDocuments({ status: 'active' }), 1); assert.equal((await accept(token())).status, 200);
        });
        await scenario('editing name is safe; editing email revokes credentials and requires mailbox activation', async () => {
            const other = await fixture('other@example.invalid'), cookie = await login(), otherCookie = await login(other.emailNormalized);
            const before = await row(cookie, other.id);
            const rename = await request(`/users/${other.id}`, 'PATCH', { displayName: 'שם חדש', email: other.emailNormalized, revision: before.revision, currentPassword: password }, cookie); assert.equal(rename.status, 200);
            assert.equal((await request('/auth/me', 'GET', undefined, otherCookie)).status, 200);
            const stale = await request(`/users/${other.id}`, 'PATCH', { displayName: 'stale', email: other.emailNormalized, revision: before.revision, currentPassword: password }, cookie); assert.equal(stale.status, 409);
            const edited = await request(`/users/${other.id}`, 'PATCH', { displayName: 'שם חדש', email: 'new@example.invalid', revision: (await row(cookie, other.id)).revision, currentPassword: password }, cookie); assert.equal(edited.status, 200); assert.equal((await edited.json()).user.status, 'invited');
            assert.equal((await request('/auth/me', 'GET', undefined, otherCookie)).status, 401); assert.equal((await AdminUser.findById(other.id).select('+passwordHash'))?.passwordHash, undefined);
            assert.equal((await accept(token())).status, 200); await login('new@example.invalid');
        });
        await scenario('self-disable and self-email changes are blocked, including uppercase identifiers', async () => {
            const cookie = await login();
            for (const id of [first.id, first.id.toUpperCase()]) { const response = await status(cookie, id, 'disabled', (await row(cookie, first.id)).revision); assert.equal(response.status, 409); assert.equal((await response.json()).code, 'SELF_DISABLE_FORBIDDEN'); }
            const self = await row(cookie, first.id);
            const response = await request(`/users/${first.id.toUpperCase()}`, 'PATCH', { displayName: 'first', email: 'changed@example.invalid', revision: self.revision, currentPassword: password }, cookie); assert.equal(response.status, 409);
            assert.equal(await AdminUser.countDocuments({ status: 'active' }), 1);
            const rename = await request(`/users/${first.id}`, 'PATCH', { displayName: 'שם אישי חדש', email: first.emailNormalized, revision: self.revision, currentPassword: password }, cookie); assert.equal(rename.status, 200);
        });
        await scenario('parallel cross-disables cannot remove the last active administrator', async () => {
            const other = await fixture('other@example.invalid'), a = await login(), b = await login(other.emailNormalized);
            await create(a, 'pending@example.invalid'); // Pending invitations must not count as active.
            const ra = (await row(a, first.id)).revision, rb = (await row(a, other.id)).revision;
            const responses = await Promise.all([status(a, other.id, 'disabled', rb), status(b, first.id, 'disabled', ra)]);
            assert.equal(responses.filter(response => response.status === 200).length, 1); assert.equal(await AdminUser.countDocuments({ status: 'active' }), 1);
            const active = await AdminUser.findOne({ status: 'active' }); assert.ok(active);
            const stillValid = active.id === first.id ? a : b; assert.equal((await request('/auth/me', 'GET', undefined, stillValid)).status, 200);
        });
        await scenario('invitation acceptance racing a disable remains consistent', async () => {
            const cookie = await login(), invited = await create(cookie), invitation = token();
            const responses = await Promise.all([accept(invitation), status(cookie, invited.user.id, 'disabled', invited.user.revision)]);
            const current = await AdminUser.findById(invited.user.id); assert.ok(current);
            if (responses[1].status === 200) { assert.equal(current.status, 'disabled'); assert.equal(responses[0].status, 404); }
            else { assert.equal(responses[0].status, 200); assert.equal(current.status, 'active'); assert.equal(responses[1].status, 409); }
            assert.ok(await AdminUser.countDocuments({ status: 'active' }) >= 1);
        });
        await scenario('changed actor credentials invalidate an already reauthenticated management operation', async () => {
            const cookie = await login(), me = await (await request('/auth/me', 'GET', undefined, cookie)).json();
            const actor = await reauthenticateAdminManager(first.id, me.session.id, password);
            await changeAdminPassword(first.id, password, 'fixture changed manager password אבג');
            await assert.rejects(createAdminUser(actor, 'בדיקה', 'denied@example.invalid'), /לא ניתן לאמת/);
            assert.equal(await AdminUser.countDocuments(), 1); assert.equal(smtp.messages.length, 1); // Password notice only.
        });
        await scenario('SMTP failure leaves an invited account and invalidates the undelivered token', async () => {
            const cookie = await login(); smtp.failNext = true;
            const result = await create(cookie); assert.equal(result.invitationSent, false); assert.equal(result.user.status, 'invited');
            assert.equal(await AdminCredentialToken.countDocuments({ userId: result.user.id, consumedAt: null }), 0);
            const resend = await request(`/users/${result.user.id}/invitation`, 'POST', { currentPassword: password, revision: result.user.revision }, cookie); assert.equal(resend.status, 200); assert.equal((await resend.json()).invitationSent, true);
            assert.equal((await accept(token())).status, 200);
        });
        await scenario('session lists are private, exclude inactive entries and expose only coarse device labels', async () => {
            const other = await fixture('other@example.invalid'), cookie = await login(undefined, undefined, { 'User-Agent': 'private-agent-identifier Chrome/123 Windows' });
            await login(); await login(other.emailNormalized);
            const response = await request('/auth/sessions', 'GET', undefined, cookie); assert.equal(response.status, 200); const data = (await response.json()).data;
            assert.equal(data.length, 2); assert.equal(data.filter((entry: { current: boolean }) => entry.current).length, 1); assert.ok(data.some((entry: { deviceLabel: string }) => entry.deviceLabel === 'Chrome · Windows'));
            assert.doesNotMatch(JSON.stringify(data), /sessionIdHash|private-agent-identifier|Bearer|token|userId/);
            const stale = data.find((entry: { current: boolean }) => !entry.current); await AdminSession.updateOne({ _id: stale.id }, { $set: { lastSeenAt: new Date(Date.now() - 3600001) } });
            assert.equal((await (await request('/auth/sessions', 'GET', undefined, cookie)).json()).data.length, 1);
        });
        await scenario('single-session revocation enforces ownership; logout-all leaves other users untouched', async () => {
            const other = await fixture('other@example.invalid'), cookie = await login(), second = await login(), foreign = await login(other.emailNormalized);
            const foreignMe = await (await request('/auth/me', 'GET', undefined, foreign)).json();
            assert.equal((await request(`/auth/sessions/${foreignMe.session.id}`, 'DELETE', {}, cookie)).status, 404);
            const own = (await (await request('/auth/sessions', 'GET', undefined, cookie)).json()).data.find((entry: { current: boolean }) => !entry.current);
            assert.equal((await request(`/auth/sessions/${own.id}`, 'DELETE', {}, cookie)).status, 200); assert.equal((await request('/auth/me', 'GET', undefined, second)).status, 401);
            const me = await (await request('/auth/me', 'GET', undefined, cookie)).json(); const revoked = await request(`/auth/sessions/${me.session.id.toUpperCase()}`, 'DELETE', {}, cookie); assert.equal((await revoked.json()).currentSessionRevoked, true);
            assert.equal((await request('/auth/me', 'GET', undefined, cookie)).status, 401);
            const a = await login(), b = await login(); assert.equal((await request('/auth/logout-all', 'POST', {}, a)).status, 200);
            for (const value of [a, b]) assert.equal((await request('/auth/me', 'GET', undefined, value)).status, 401);
            assert.equal((await request('/auth/me', 'GET', undefined, foreign)).status, 200);
        });
        await scenario('security events contain identifiers and outcomes but no passwords, mail addresses or raw tokens', async () => {
            const cookie = await login(), result = await create(cookie), invitation = token(); await accept(invitation);
            assert.equal((await status(cookie, result.user.id, 'disabled')).status, 200);
            const events = JSON.stringify(await AdminSecurityEvent.find().lean());
            for (const value of [password, invitation, 'first@example.invalid', 'invited@example.invalid']) assert.ok(!events.includes(value));
            assert.match(events, /adminCreated/); assert.match(events, /adminInvitationAccepted/); assert.match(events, /adminDisabled/); assert.doesNotMatch(events, /passwordHash|tokenHash|sessionIdHash/);
        });
    } finally { await new Promise<void>(resolve => server.close(() => resolve())); await smtp.close(); await mongoose.disconnect(); }
});
