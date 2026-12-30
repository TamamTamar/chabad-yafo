import { randomBytes } from 'node:crypto';
import mongoose, { type ClientSession } from 'mongoose';
import { AdminAuthError, authUnavailable, configuredAdminAuthMode, isProductionAuth, normalizeAdminEmail } from '../config/adminAuth';
import { AdminCredentialToken, AdminSecurityEvent, AdminUser } from '../models/AdminAuth';
import { digestAdminToken, getAdminAuthControl, invalidateAllAdminSessions, recordAdminSecurityEvent } from './adminAuthService';
import { assertAdminMongoTransactions } from './adminAuthMigrationService';
import { hashAdminPassword, validLoginPassword, verifyAdminPassword } from './adminPasswordService';
import { sendAdminPasswordChangedMail, sendAdminPasswordResetMail } from './mail';

const unavailableLink = () => new AdminAuthError('PASSWORD_LINK_UNAVAILABLE', 404, 'הקישור אינו תקף, פג תוקפו או שכבר נעשה בו שימוש.');
const validToken = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
const personalAuth = async () => {
    if (configuredAdminAuthMode() === 'legacy') throw authUnavailable();
    await getAdminAuthControl();
};

export const adminCredentialOrigin = () => {
    const value = process.env.ADMIN_AUTH_PUBLIC_ORIGIN ?? process.env.CLIENT_ORIGIN;
    if (!value) throw authUnavailable();
    const url = new URL(value);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
        (url.protocol !== 'https:' && !(url.protocol === 'http:' && local && !isProductionAuth() && process.env.SAFE_MONGO_MANIFEST))) throw authUnavailable();
    return url.origin;
};

// Called after the uniform HTTP acknowledgement. Neither existence nor SMTP latency
// affects that response. The plaintext token lives only in memory and the email.
export const issueAdminPasswordReset = async (email: unknown) => {
    const normalized = normalizeAdminEmail(email);
    if (!normalized || configuredAdminAuthMode() === 'legacy') return;
    await personalAuth();
    const origin = adminCredentialOrigin();
    await assertAdminMongoTransactions();
    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = digestAdminToken(rawToken);
    const session = await mongoose.startSession();
    let recipient: string | undefined;
    try {
        await session.withTransaction(async () => {
            recipient = undefined;
            // This write serializes issuance with password changes/reset transactions.
            const user = await AdminUser.findOneAndUpdate({ emailNormalized: normalized, status: 'active' },
                { $inc: { credentialRevision: 1 } }, { session, returnDocument: 'after' });
            if (!user) return;
            const now = new Date();
            await AdminCredentialToken.updateMany({ userId: user._id, purpose: 'reset', consumedAt: null }, { $set: { consumedAt: now } }, { session });
            await AdminCredentialToken.create([{ tokenHash, userId: user._id, purpose: 'reset', authVersion: user.authVersion,
                expiresAt: new Date(now.getTime() + 20 * 60000) }], { session });
            recipient = user.emailNormalized;
        });
    } finally { await session.endSession(); }
    if (!recipient) return;
    try { await sendAdminPasswordResetMail(recipient, `${origin}/admin/reset-password#token=${rawToken}`); }
    catch {
        // Only invalidate this failed delivery, never a newer concurrently issued token.
        await AdminCredentialToken.updateOne({ tokenHash, purpose: 'reset', consumedAt: null }, { $set: { consumedAt: new Date() } });
        await recordAdminSecurityEvent('passwordMailFailed', 'denied');
    }
};

export const validateAdminPasswordReset = async (token: unknown) => {
    await personalAuth();
    if (!validToken(token)) throw unavailableLink();
    const credential = await AdminCredentialToken.findOne({ tokenHash: digestAdminToken(token), purpose: 'reset', consumedAt: null, expiresAt: { $gt: new Date() } }).lean();
    if (!credential || !Number.isSafeInteger(credential.authVersion) || credential.authVersion < 1 ||
        !await AdminUser.exists({ _id: credential.userId, status: 'active', authVersion: credential.authVersion })) throw unavailableLink();
};

const invalidateCredentials = async (userId: string, session: ClientSession) => {
    await invalidateAllAdminSessions(userId, session);
    await AdminCredentialToken.updateMany({ userId, consumedAt: null }, { $set: { consumedAt: new Date() } }, { session });
};

const notifyPasswordChanged = async (email: string) => {
    try { await sendAdminPasswordChangedMail(email); return { notificationSent: true }; }
    catch {
        await recordAdminSecurityEvent('passwordMailFailed', 'denied');
        // Committed credentials must never roll back because SMTP is unavailable.
        return { notificationSent: false };
    }
};

export const resetAdminPassword = async (token: unknown, password: unknown) => {
    await validateAdminPasswordReset(token);
    const passwordHash = await hashAdminPassword(password as string);
    await assertAdminMongoTransactions();
    const session = await mongoose.startSession();
    let recipient = '';
    try {
        await session.withTransaction(async () => {
            const now = new Date();
            const credential = await AdminCredentialToken.findOneAndUpdate({ tokenHash: digestAdminToken(token as string), purpose: 'reset',
                consumedAt: null, expiresAt: { $gt: now } }, { $set: { consumedAt: now } }, { session, returnDocument: 'after' });
            if (!credential || !Number.isSafeInteger(credential.authVersion) || credential.authVersion < 1) throw unavailableLink();
            const user = await AdminUser.findOneAndUpdate({ _id: credential.userId, status: 'active', authVersion: credential.authVersion },
                { $set: { passwordHash, passwordChangedAt: now }, $inc: { credentialRevision: 1 } }, { session, returnDocument: 'after' });
            if (!user) throw unavailableLink();
            await invalidateCredentials(user.id, session);
            await AdminSecurityEvent.create([{ action: 'passwordReset', outcome: 'success', actorId: user.id }], { session });
            recipient = user.emailNormalized;
        });
    } finally { await session.endSession(); }
    return notifyPasswordChanged(recipient);
};

export const changeAdminPassword = async (userId: string, currentPassword: unknown, newPassword: unknown) => {
    await personalAuth();
    const user = await AdminUser.findOne({ _id: userId, status: 'active' }).select('+passwordHash');
    if (!user || !validLoginPassword(currentPassword) || !await verifyAdminPassword(currentPassword, user.passwordHash)) {
        throw new AdminAuthError('CURRENT_PASSWORD_INCORRECT', 400, 'הסיסמה הנוכחית שגויה.');
    }
    const passwordHash = await hashAdminPassword(newPassword as string);
    await assertAdminMongoTransactions();
    const session = await mongoose.startSession();
    try {
        await session.withTransaction(async () => {
            const updated = await AdminUser.updateOne({ _id: userId, status: 'active', authVersion: user.authVersion },
                { $set: { passwordHash, passwordChangedAt: new Date() }, $inc: { credentialRevision: 1 } }, { session });
            if (!updated.matchedCount) throw new AdminAuthError('PASSWORD_CHANGED_CONCURRENTLY', 409, 'פרטי החשבון השתנו. יש להתחבר מחדש.');
            await invalidateCredentials(userId, session);
            await AdminSecurityEvent.create([{ action: 'passwordChanged', outcome: 'success', actorId: userId }], { session });
        });
    } finally { await session.endSession(); }
    return notifyPasswordChanged(user.emailNormalized);
};
