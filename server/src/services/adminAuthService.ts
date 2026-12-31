import { createHash, createHmac, randomBytes } from 'node:crypto';
import mongoose, { type ClientSession } from 'mongoose';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import { AdminAuthControl, AdminSecurityEvent, AdminSession, AdminUser, AuthRateLimit } from '../models/AdminAuth';
import { AdminAuthError, adminAudience, adminIssuer, adminJwtSecret, authUnavailable, configuredAdminAuthMode, normalizeAdminEmail, sessionIdleMs, sessionLifetimeMs } from '../config/adminAuth';
import { validLoginPassword, verifyAdminPassword } from './adminPasswordService';

export const digestAdminToken = (value: string) => createHash('sha256').update(value).digest('hex');
export const authControlId = 'admin-auth';
const invalidCredentials = () => new AdminAuthError('INVALID_CREDENTIALS', 401, 'כתובת המייל או הסיסמה שגויות.');
const noSession = (code = 'SESSION_REVOKED') => new AdminAuthError(code, 401, code === 'SESSION_EXPIRED' ? 'ההתחברות פגה. יש להתחבר מחדש.' : 'יש להתחבר מחדש למערכת.');

export const recordAdminSecurityEvent = async (action: 'login' | 'logout' | 'logoutAll' | 'sessionRevoked' | 'passwordMailFailed' | 'adminReauthentication' | 'adminManagementDenied' | 'invitationMailFailed', outcome: 'success' | 'denied', actorId?: string, targetUserId?: string) => {
    // Security events intentionally have no request body, email, token, IP or arbitrary error field.
    try { await AdminSecurityEvent.create({ action, outcome, actorId, targetUserId }); }
    catch { console.error('ADMIN_SECURITY_EVENT_WRITE_FAILED'); }
};

export const getAdminAuthControl = async () => {
    const control = await AdminAuthControl.findById(authControlId).lean();
    if (!control) throw authUnavailable();
    warnIfAdminTransitionOverdue(control);
    return control;
};

let warnedTransitionTarget: number | undefined;
export const warnIfAdminTransitionOverdue = (control: { mode: string; transitionUntil: Date } | null) => {
    if (control?.mode !== 'transition') return;
    const configuredTarget = Date.parse(process.env.ADMIN_AUTH_TRANSITION_UNTIL ?? '');
    const target = Math.min(control.transitionUntil.getTime(), Number.isFinite(configuredTarget) ? configuredTarget : Infinity);
    if (Date.now() >= target && warnedTransitionTarget !== target) {
        warnedTransitionTarget = target;
        console.warn('ADMIN_AUTH_TRANSITION_OVERDUE: תקופת המעבר חרגה מהיעד. הכניסה הישנה נשארת פעילה עד להשלמה מפורשת לאחר אימות הכניסה האישית ושחזור הסיסמה.');
    }
};

export const legacyAdminAllowed = async () => {
    const mode = configuredAdminAuthMode();
    if (mode === 'accounts') return false;
    if (mode === 'legacy') {
        // Only an explicit persisted cutover disables the shared password.
        if (mongoose.connection.readyState === 1) {
            const control = await AdminAuthControl.findById(authControlId).lean();
            warnIfAdminTransitionOverdue(control);
            return !control || control.mode === 'transition';
        }
        // Existing unit fixtures without a connection retain their isolated legacy path.
        // Real managed/production runtimes must fail closed on connection loss.
        if (process.env.NODE_ENV === 'production' || process.env.SAFE_MONGO_MANIFEST || mongoose.connection.host) throw authUnavailable();
        return true;
    }
    const control = await getAdminAuthControl();
    return control.mode === 'transition';
};

export const assertAdminAuthStartup = async () => {
    const mode = configuredAdminAuthMode();
    const control = await AdminAuthControl.findById(authControlId).lean();
    warnIfAdminTransitionOverdue(control);
    if (mode === 'legacy') {
        if (control?.mode === 'accounts') throw new Error('ADMIN_AUTH_PREPARED_REQUIRES_TRANSITION_OR_ACCOUNTS');
        return;
    }
    adminJwtSecret();
    if (!control || (mode === 'accounts' && control.mode !== 'accounts')) throw authUnavailable();
    // Missing indexes can turn rate limiting and identity uniqueness into best effort.
    const [users, sessions, rates] = await Promise.all([
        AdminUser.collection.indexes(), AdminSession.collection.indexes(), AuthRateLimit.collection.indexes(),
    ]);
    if (!users.some(index => index.unique && index.key.emailNormalized === 1) ||
        !sessions.some(index => index.unique && index.key.sessionIdHash === 1) ||
        !rates.some(index => index.expireAfterSeconds === 0 && index.key.expiresAt === 1)) throw authUnavailable();
};

// Shared fixed windows. Duplicate-key races retry against the winning atomic counter.
export const consumeAdminRateLimit = async (action: string, identifier: string, maximum: number, windowMs = 15 * 60 * 1000, now = Date.now()) => {
    const key = createHmac('sha256', adminJwtSecret()).update(`${action}:${identifier}`).digest('hex');
    const window = Math.floor(now / windowMs);
    const id = `${key}:${window}`;
    const expiresAt = new Date((window + 2) * windowMs);
    let entry;
    try {
        entry = await AuthRateLimit.findOneAndUpdate({ _id: id }, { $inc: { count: 1 }, $setOnInsert: { expiresAt } }, { upsert: true, returnDocument: 'after' }).lean();
    } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error;
        entry = await AuthRateLimit.findOneAndUpdate({ _id: id }, { $inc: { count: 1 } }, { returnDocument: 'after' }).lean();
    }
    if (!entry) throw authUnavailable();
    return { allowed: entry.count <= maximum, retryAfter: Math.max(1, Math.ceil(((window + 1) * windowMs - now) / 1000)) };
};

export const enforceLoginRateLimits = async (ip: string, email: string) => {
    // Evaluate both counters even for invalid/nonexistent addresses.
    const results = await Promise.all([
        consumeAdminRateLimit('login-ip', ip, 30),
        consumeAdminRateLimit('login-account', email || 'invalid-email', 10),
    ]);
    return results.filter(result => !result.allowed).reduce((seconds, result) => Math.max(seconds, result.retryAfter), 0);
};

export const loginPersonalAdmin = async (email: unknown, password: unknown, rememberMe: unknown, deviceLabel = 'דפדפן לא מזוהה') => {
    adminJwtSecret();
    await getAdminAuthControl();
    const normalized = normalizeAdminEmail(email);
    // Invalid shapes are still checked using the dummy KDF; never pass objects to MongoDB queries.
    const user = normalized ? await AdminUser.findOne({ emailNormalized: normalized }).select('+passwordHash') : null;
    const validPassword = validLoginPassword(password);
    const verified = await verifyAdminPassword(validPassword ? password : 'invalid-login-password', user?.status === 'active' ? user.passwordHash : undefined);
    if (!normalized || !validPassword || !verified || !user || user.status !== 'active' || typeof rememberMe !== 'boolean') {
        await recordAdminSecurityEvent('login', 'denied');
        throw invalidCredentials();
    }
    const now = new Date();
    const expiresAt = new Date(now.getTime() + sessionLifetimeMs(rememberMe));
    const sessionId = randomBytes(32).toString('base64url');
    const session = await AdminSession.create({ sessionIdHash: digestAdminToken(sessionId), userId: user._id, authVersion: user.authVersion, lastSeenAt: now, expiresAt, rememberMe, deviceLabel });
    try {
        const token = jwt.sign({ role: 'admin', sid: sessionId, av: user.authVersion, ver: 1 }, adminJwtSecret(), {
            algorithm: 'HS256', subject: user.id, issuer: adminIssuer, audience: adminAudience,
            expiresIn: Math.floor(sessionLifetimeMs(rememberMe) / 1000),
        });
        await recordAdminSecurityEvent('login', 'success', user.id);
        return { token, expiresAt };
    } catch (error) {
        await AdminSession.updateOne({ _id: session._id }, { $set: { revokedAt: now } });
        throw error;
    }
};

export type PersonalAdminSession = {
    actor: { id: string; label: string };
    user: { id: string; label: string; email: string };
    session: { id: string; expiresAt: Date; rememberMe: boolean };
};

export const verifyPersonalAdminSession = async (token: string, touchActivity = true): Promise<PersonalAdminSession> => {
    const key = adminJwtSecret();
    let payload: JwtPayload;
    try {
        const decoded = jwt.verify(token, key, { algorithms: ['HS256'], issuer: adminIssuer, audience: adminAudience, maxAge: '7d' });
        if (typeof decoded === 'string') throw noSession();
        payload = decoded;
    } catch (error) {
        throw noSession(error instanceof jwt.TokenExpiredError ? 'SESSION_EXPIRED' : 'SESSION_REVOKED');
    }
    if (payload.role !== 'admin' || payload.ver !== 1 || typeof payload.sub !== 'string' || !/^[a-f0-9]{24}$/.test(payload.sub) ||
        typeof payload.sid !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(payload.sid) || !Number.isInteger(payload.av) || !Number.isInteger(payload.exp) || !Number.isInteger(payload.iat)) throw noSession();
    await getAdminAuthControl();
    const session = await AdminSession.findOne({ sessionIdHash: digestAdminToken(payload.sid), userId: payload.sub }).lean();
    if (!session || session.revokedAt || session.authVersion !== payload.av) throw noSession();
    const now = new Date();
    if (session.expiresAt <= now || now.getTime() - session.lastSeenAt.getTime() >= sessionIdleMs(session.rememberMe)) throw noSession('SESSION_EXPIRED');
    const user = await AdminUser.findOne({ _id: payload.sub, status: 'active', authVersion: payload.av }).lean();
    if (!user) throw noSession();
    // A conditional touch closes revoke/idle races and avoids resurrecting a revoked session.
    const liveSession = { _id: session._id, revokedAt: null, authVersion: payload.av,
        expiresAt: { $gt: now }, lastSeenAt: { $gt: new Date(now.getTime() - sessionIdleMs(session.rememberMe)) } };
    // Background reads use the SAME checks, including a final revoke/idle recheck,
    // but cannot prolong a session. All existing callers retain their normal touch.
    if (touchActivity) {
        const touched = await AdminSession.updateOne(liveSession, { $max: { lastSeenAt: now } });
        if (!touched.matchedCount) throw noSession();
    } else if (!await AdminSession.exists(liveSession)) throw noSession();
    return { actor: { id: user._id.toString(), label: user.displayName }, user: { id: user._id.toString(), label: user.displayName, email: user.emailNormalized },
        session: { id: session._id.toString(), expiresAt: session.expiresAt, rememberMe: session.rememberMe } };
};

export const revokeAdminSession = async (id: string, userId: string) => {
    await AdminSession.updateOne({ _id: id, userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
};

// Shared transaction-aware invalidation for credential changes and explicit logout-all.
export const invalidateAllAdminSessions = async (userId: string, session: ClientSession) => {
    await AdminUser.updateOne({ _id: userId }, { $inc: { authVersion: 1 } }, { session });
    await AdminSession.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } }, { session });
};
