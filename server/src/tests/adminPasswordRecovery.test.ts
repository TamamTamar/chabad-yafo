import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { randomBytes } from 'node:crypto';
import { connectDB } from '../config/connectDB';
import { env } from '../config/env';
import { withMaintenanceAuthorization } from '../config/maintenanceAuthorization';
import { AdminCredentialToken, AdminSecurityEvent, AdminSession, AdminUser, AuthRateLimit } from '../models/AdminAuth';
import { prepareAdminAuthMigration, bootstrapFirstAdmin } from '../services/adminAuthMigrationService';
import { digestAdminToken } from '../services/adminAuthService';
import { hashAdminPassword, verifyAdminPassword } from '../services/adminPasswordService';
import { changeAdminPassword, issueAdminPasswordReset, resetAdminPassword } from '../services/adminPasswordRecoveryService';
import { adminAuthRoutes } from '../routes/adminAuth';

type MockSmtp = { port: number; messages: { raw: string; recipients: string[] }[]; attempts: number; failNext: boolean; holdMessages(): () => void; close(): Promise<void> };
const { startMockAuthSmtp, decodeMockSmtpText } = require('../../scripts/mock-auth-smtp.cjs') as { startMockAuthSmtp(): Promise<MockSmtp>; decodeMockSmtpText(raw: string): string };
const waitFor = async (predicate: () => Promise<boolean> | boolean) => {
    for (let i = 0; i < 150; i++) { if (await predicate()) return; await new Promise(resolve => setTimeout(resolve, 20)); }
    assert.fail('Expected isolated test condition did not occur');
};
const mailToken = (raw: string) => {
    const match = decodeMockSmtpText(raw).match(/\/admin\/reset-password#token=([A-Za-z0-9_-]{43})/);
    assert.ok(match, 'reset email must contain a valid fragment link'); return match[1];
};

test('password recovery/change with owned MongoDB and local SMTP sink', { skip: !process.env.SAFE_MONGO_MANIFEST }, async t => {
    const smtp = await startMockAuthSmtp();
    Object.assign(env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: smtp.port, SMTP_SECURE: false, SMTP_USER: 'sender@example.invalid', SMTP_PASS: 'mock-only', ADMIN_EMAIL: undefined });
    process.env.ADMIN_AUTH_PUBLIC_ORIGIN = 'http://localhost:5173';
    await connectDB();
    await withMaintenanceAuthorization(() => prepareAdminAuthMigration(new Date(Date.now() + 3600000)));
    const email = 'recovery@example.invalid', password = 'fixture initial password only אבג';
    const nextPassword = 'fixture replacement password אבג';
    await withMaintenanceAuthorization(() => bootstrapFirstAdmin(email, 'מנהל בדיקה', password));
    const user = await AdminUser.findOne({ emailNormalized: email }); assert.ok(user);
    const initialHash = await hashAdminPassword(password);
    const app = express(); app.use(express.json()); app.use('/auth', adminAuthRoutes);
    const server = app.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
    const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const request = (route: string, data?: unknown, cookie?: string, extra: Record<string, string> = {}) => fetch(origin + '/auth' + route, {
        method: data === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', ...(cookie ? { Cookie: cookie } : {}), ...extra },
        ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
    const login = async () => {
        const response = await request('/login', { email, password }); assert.equal(response.status, 200);
        const cookie = response.headers.getSetCookie().find(value => value.startsWith('admin_session=') && !value.includes('Expires=Thu, 01 Jan 1970'));
        assert.ok(cookie); return cookie.split(';')[0];
    };
    const issue = async () => {
        const count = smtp.messages.length; await issueAdminPasswordReset(email);
        assert.equal(smtp.messages.length, count + 1); return mailToken(smtp.messages[count].raw);
    };
    const scenario = async (name: string, action: () => Promise<void>) => t.test(name, async () => {
        await AuthRateLimit.deleteMany({}); await AdminCredentialToken.deleteMany({}); await AdminSession.deleteMany({}); await AdminSecurityEvent.deleteMany({});
        await AdminUser.updateOne({ _id: user._id }, { $set: { status: 'active', passwordHash: initialHash }, $inc: { authVersion: 1 } });
        smtp.messages.length = 0; smtp.attempts = 0; smtp.failNext = false;
        await action();
    });
    try {
        await scenario('uniform acknowledgement precedes SMTP completion; cooldown and IP limits do not reveal accounts', async () => {
            const release = smtp.holdMessages();
            const known = await request('/forgot-password', { email }); assert.equal(known.status, 202);
            const expected = await known.json(); assert.equal(smtp.messages.length, 0);
            await waitFor(() => smtp.attempts === 1); release(); await waitFor(() => smtp.messages.length === 1);
            for (const candidate of ['absent@example.invalid', { $ne: null }, email, email]) {
                const response = await request('/forgot-password', { email: candidate }); assert.equal(response.status, 202); assert.deepEqual(await response.json(), expected);
            }
            await AdminUser.updateOne({ _id: user._id }, { $set: { status: 'disabled' } });
            const disabled = await request('/forgot-password', { email }); assert.equal(disabled.status, 202); assert.deepEqual(await disabled.json(), expected);
            for (let i = 0; i < 4; i++) assert.equal((await request('/forgot-password', { email: `missing${i}@example.invalid` })).status, 202);
            const limited = await request('/forgot-password', { email: 'other@example.invalid' }); assert.equal(limited.status, 429); assert.ok(limited.headers.get('retry-after'));
            assert.doesNotMatch(JSON.stringify(expected), /recovery@example/);
        });
        await scenario('SMTP reset link uses configured origin, hashes only, exact 20 minute lifetime and non-consuming validation', async () => {
            const token = await issue();
            const credential = await AdminCredentialToken.findOne().select('+tokenHash'); assert.ok(credential);
            assert.equal(credential.tokenHash, digestAdminToken(token)); assert.doesNotMatch(JSON.stringify(credential), new RegExp(token));
            const lifetime = credential.expiresAt.getTime() - (credential.get('createdAt') as Date).getTime(); assert.ok(lifetime > 1198000 && lifetime <= 1200000);
            const mail = smtp.messages[0]; assert.match(decodeMockSmtpText(mail.raw), /http:\/\/localhost:5173\/admin\/reset-password/);
            assert.ok(mail.recipients.some(value => value.includes(email)));
            for (let i = 0; i < 2; i++) assert.equal((await request('/password-token/validate', { token })).status, 200);
            assert.equal((await AdminCredentialToken.findById(credential._id))?.consumedAt, undefined);
            assert.equal((await request('/reset-password')).status, 404); // GET never consumes.
            assert.equal((await request('/password-token/validate', { token })).status, 200);
        });
        await scenario('expired, malformed, disabled and consumed links return the same safe error', async () => {
            const token = await issue();
            await AdminCredentialToken.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
            const expired = await request('/password-token/validate', { token }); assert.equal(expired.status, 404); const expected = await expired.json();
            assert.equal((await request('/reset-password', { token, password: nextPassword })).status, 404);
            const malformed = await request('/password-token/validate', { token: { $ne: null } }); assert.equal(malformed.status, 404); assert.deepEqual(await malformed.json(), expected);
            const valid = await issue(); await AdminUser.updateOne({ _id: user._id }, { $set: { status: 'disabled' } });
            const disabled = await request('/password-token/validate', { token: valid }); assert.equal(disabled.status, 404); assert.deepEqual(await disabled.json(), expected);
            await AdminUser.updateOne({ _id: user._id }, { $set: { status: 'active' } }); await AdminCredentialToken.updateMany({}, { $set: { consumedAt: new Date() } });
            const used = await request('/password-token/validate', { token: valid }); assert.equal(used.status, 404); assert.deepEqual(await used.json(), expected);
        });
        await scenario('reset revokes all sessions/credentials, sends notice, accepts the new password and rejects replay', async () => {
            const firstCookie = await login(), secondCookie = await login();
            const older = await issue(), token = await issue();
            assert.equal((await request('/password-token/validate', { token: older })).status, 404);
            const freshUser = await AdminUser.findById(user.id); assert.ok(freshUser);
            await AdminCredentialToken.create({ userId: user.id, tokenHash: digestAdminToken(randomBytes(32).toString('base64url')), purpose: 'invitation', authVersion: freshUser.authVersion, expiresAt: new Date(Date.now() + 60000) });
            const response = await request('/reset-password', { token, password: nextPassword }); assert.equal(response.status, 200); assert.deepEqual(await response.json(), { success: true, notificationSent: true });
            assert.equal(await AdminCredentialToken.countDocuments({ userId: user.id, consumedAt: null }), 0);
            for (const cookie of [firstCookie, secondCookie]) assert.equal((await request('/me', undefined, cookie)).status, 401);
            const updated = await AdminUser.findById(user.id).select('+passwordHash'); assert.ok(updated);
            assert.equal(await verifyAdminPassword(nextPassword, updated.passwordHash), true); assert.equal(await verifyAdminPassword(password, updated.passwordHash), false);
            assert.equal((await request('/reset-password', { token, password: nextPassword })).status, 404);
            assert.equal((await request('/login', { email, password: nextPassword })).status, 200);
            const notice = smtp.messages.at(-1)!; assert.doesNotMatch(decodeMockSmtpText(notice.raw), /#token=|fixture replacement/); assert.ok(notice.recipients.some(value => value.includes(email)));
        });
        await scenario('parallel use of the same token has exactly one committed winner and one notice', async () => {
            const token = await issue(); const alternate = 'fixture parallel alternative אבג';
            const results = await Promise.all([request('/reset-password', { token, password: nextPassword }), request('/reset-password', { token, password: alternate })]);
            assert.deepEqual(results.map(response => response.status).sort(), [200, 404]);
            assert.equal(await AdminSecurityEvent.countDocuments({ action: 'passwordReset' }), 1); assert.equal(smtp.messages.length, 2);
            const updated = await AdminUser.findById(user.id).select('+passwordHash'); assert.ok(updated);
            const matches = await Promise.all([nextPassword, alternate].map(value => verifyAdminPassword(value, updated.passwordHash)));
            assert.equal(matches.filter(Boolean).length, 1);
        });
        await scenario('change requires current password; success revokes every session and pending reset', async () => {
            const cookie = await login(), other = await login(); const token = await issue();
            const wrong = await request('/change-password', { currentPassword: 'incorrect', newPassword: nextPassword }, cookie); assert.equal(wrong.status, 400); assert.equal((await wrong.json()).code, 'CURRENT_PASSWORD_INCORRECT');
            assert.equal((await request('/me', undefined, cookie)).status, 200);
            const changed = await request('/change-password', { currentPassword: password, newPassword: nextPassword }, cookie); assert.equal(changed.status, 200);
            for (const value of [cookie, other]) assert.equal((await request('/me', undefined, value)).status, 401);
            assert.equal((await request('/password-token/validate', { token })).status, 404);
            assert.equal((await request('/login', { email, password: nextPassword })).status, 200);
            assert.equal((await request('/change-password', { currentPassword: password, newPassword: nextPassword })).status, 401);
        });
        await scenario('concurrent reset and password change cannot both commit against the old credentials', async () => {
            const token = await issue();
            const results = await Promise.allSettled([resetAdminPassword(token, nextPassword), changeAdminPassword(user.id, password, 'fixture racing change only אבג')]);
            assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
            assert.equal(await AdminCredentialToken.countDocuments({ userId: user.id, consumedAt: null }), 0);
        });
        await scenario('failed reset delivery keeps acknowledgement uniform and invalidates only that undelivered token', async () => {
            smtp.failNext = true; const cookie = await login();
            const response = await request('/forgot-password', { email }); assert.equal(response.status, 202); assert.match((await response.json()).message, /אם הכתובת/);
            await waitFor(async () => smtp.attempts === 1 && await AdminCredentialToken.countDocuments({ consumedAt: { $ne: null } }) === 1);
            assert.equal(smtp.messages.length, 0); assert.equal(await AdminCredentialToken.countDocuments({ consumedAt: null }), 0);
            assert.equal((await request('/me', undefined, cookie)).status, 200); assert.equal((await request('/login', { email, password })).status, 200);
        });
        await scenario('failed change/reset notification never rolls back a committed password or revocation', async () => {
            const cookie = await login(); smtp.failNext = true;
            const changed = await request('/change-password', { currentPassword: password, newPassword: nextPassword }, cookie);
            assert.equal(changed.status, 200); assert.deepEqual(await changed.json(), { success: true, notificationSent: false });
            assert.equal((await request('/me', undefined, cookie)).status, 401);
            const token = await issue(); smtp.failNext = true;
            const finalPassword = 'fixture after notification failure אבג';
            const reset = await request('/reset-password', { token, password: finalPassword }); assert.equal(reset.status, 200); assert.equal((await reset.json()).notificationSent, false);
            assert.equal((await request('/login', { email, password: finalPassword })).status, 200);
            assert.equal(await AdminSecurityEvent.countDocuments({ action: 'passwordMailFailed' }), 2);
        });
        await scenario('short/malformed passwords do not consume tokens; rate limits and Origin protect endpoints', async () => {
            const token = await issue();
            for (const value of ['short', { $ne: null }]) assert.equal((await request('/reset-password', { token, password: value })).status, 400);
            assert.equal((await request('/password-token/validate', { token })).status, 200);
            assert.equal((await request('/forgot-password', { email }, undefined, { Origin: 'https://untrusted.invalid' })).status, 403);
            for (let i = 0; i < 7; i++) assert.equal((await request('/password-token/validate', { token })).status, 200);
            const limited = await request('/reset-password', { token, password: nextPassword }); assert.equal(limited.status, 429); assert.ok(limited.headers.get('retry-after'));
            const events = JSON.stringify(await AdminSecurityEvent.find().lean()); assert.doesNotMatch(events, new RegExp(token)); assert.doesNotMatch(events, /passwordHash|recovery@example|fixture initial/);
        });
    } finally {
        await new Promise<void>(resolve => server.close(() => resolve())); await smtp.close(); await mongoose.disconnect();
    }
});
