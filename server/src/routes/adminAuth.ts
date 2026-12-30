import { Router, type Request, type Response } from 'express';
import jwt from 'jsonwebtoken';
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { requireAdmin, requirePersonalAdmin, sendAdminAuthError } from '../middleware/adminAuth';
import { requireSecureAdminMutation } from '../middleware/adminMutationSecurity';
import { createRequestRateLimit } from '../middleware/requestRateLimit';
import { AdminAuthError, adminCookieOptions, adminSessionCookie, assertAdminTransport, configuredAdminAuthMode, isProductionAuth, normalizeAdminEmail, sessionLifetimeMs } from '../config/adminAuth';
import { consumeAdminRateLimit, digestAdminToken, enforceLoginRateLimits, legacyAdminAllowed, loginPersonalAdmin, recordAdminSecurityEvent, revokeAdminSession } from '../services/adminAuthService';
import { revokeAllAdminSessions } from '../services/adminAuthMigrationService';
import { validLoginPassword } from '../services/adminPasswordService';
import { changeAdminPassword, issueAdminPasswordReset, resetAdminPassword, validateAdminPasswordReset } from '../services/adminPasswordRecoveryService';
import { adminInvitationRoutes } from './adminUserRoutes';
import { adminDeviceLabel, listActiveAdminSessions, revokeOwnAdminSession } from '../services/adminSessionService';

const router = Router();
const legacyLifetime = 7 * 24 * 60 * 60 * 1000;
const legacyCookieOptions = () => ({ httpOnly: true, secure: isProductionAuth(), sameSite: isProductionAuth() ? 'none' as const : 'lax' as const, path: '/' });
const localManagedRequest = (req: Request) => !isProductionAuth() && Boolean(process.env.SAFE_MONGO_MANIFEST) && ['localhost', '127.0.0.1', '::1'].includes(req.hostname);
const clearCookies = (res: Response) => {
    res.clearCookie(adminSessionCookie(), adminCookieOptions());
    res.clearCookie('admin_token', legacyCookieOptions());
};
const legacyLimit = createRequestRateLimit(10);
router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
router.use(adminInvitationRoutes);
// Public deployment capabilities only; never exposes accounts or credentials.
router.get('/options', async (req, res) => {
    try {
        assertAdminTransport(req);
        const personalLoginAvailable = configuredAdminAuthMode() !== 'legacy';
        const legacyLoginAvailable = await legacyAdminAllowed();
        res.json({ success: true, personalLoginAvailable, legacyLoginAvailable });
    } catch (error) { sendAdminAuthError(res, error); }
});
const recoveryConfirmation = 'אם הכתובת משויכת לחשבון מורשה, יישלח אליה קישור לאיפוס סיסמה.';
const recoveryIp = (req: Request) => req.ip || req.socket.remoteAddress || 'unknown';
const rejectRateLimit = (res: Response, retryAfter: number) => {
    res.setHeader('Retry-After', String(retryAfter));
    throw new AdminAuthError('RATE_LIMITED', 429, 'יותר מדי בקשות. המתינו מספר דקות ונסו שוב.');
};
router.post('/forgot-password', requireSecureAdminMutation, async (req, res) => {
    try {
        assertAdminTransport(req);
        if (configuredAdminAuthMode() === 'legacy') return res.status(202).json({ success: true, message: recoveryConfirmation });
        const ipLimit = await consumeAdminRateLimit('forgot-ip', recoveryIp(req), 10);
        if (!ipLimit.allowed) rejectRateLimit(res, ipLimit.retryAfter);
        const email = normalizeAdminEmail(req.body?.email);
        const limits = await Promise.all([
            consumeAdminRateLimit('forgot-email', email || 'invalid-email', 3),
            consumeAdminRateLimit('forgot-cooldown', email || 'invalid-email', 1, 60000),
        ]);
        if (email && limits.every(limit => limit.allowed)) {
            // SMTP failures/existence/latency never change the public acknowledgement.
            res.once('finish', () => setImmediate(() => {
                void issueAdminPasswordReset(email).catch(() => console.error('ADMIN_PASSWORD_RESET_DELIVERY_FAILED'));
            }));
        }
        return res.status(202).json({ success: true, message: recoveryConfirmation });
    } catch (error) { return sendAdminAuthError(res, error); }
});
const enforcePasswordTokenRate = async (req: Request, res: Response) => {
    const ipLimit = await consumeAdminRateLimit('password-token-ip', recoveryIp(req), 30);
    if (!ipLimit.allowed) rejectRateLimit(res, ipLimit.retryAfter);
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    const tokenLimit = await consumeAdminRateLimit('password-token', digestAdminToken(token), 10);
    if (!tokenLimit.allowed) rejectRateLimit(res, tokenLimit.retryAfter);
};
router.post('/password-token/validate', requireSecureAdminMutation, async (req, res) => {
    try {
        assertAdminTransport(req); await enforcePasswordTokenRate(req, res);
        await validateAdminPasswordReset(req.body?.token);
        res.json({ success: true });
    } catch (error) { sendAdminAuthError(res, error); }
});
router.post('/reset-password', requireSecureAdminMutation, async (req, res) => {
    try {
        assertAdminTransport(req); await enforcePasswordTokenRate(req, res);
        const result = await resetAdminPassword(req.body?.token, req.body?.password);
        clearCookies(res);
        res.json({ success: true, ...result });
    } catch (error) { sendAdminAuthError(res, error); }
});
router.post('/change-password', requireSecureAdminMutation, requireAdmin, async (req, res) => {
    try {
        if (res.locals.adminAuthKind !== 'personal') throw new AdminAuthError('PERSONAL_ACCOUNT_REQUIRED', 403, 'שינוי סיסמה זמין לחשבונות אישיים בלבד.');
        const limit = await consumeAdminRateLimit('change-password', res.locals.adminActor.id, 8);
        if (!limit.allowed) rejectRateLimit(res, limit.retryAfter);
        const result = await changeAdminPassword(res.locals.adminActor.id, req.body?.currentPassword, req.body?.newPassword);
        clearCookies(res);
        res.json({ success: true, ...result });
    } catch (error) { sendAdminAuthError(res, error); }
});
router.post('/login', requireSecureAdminMutation, async (req, res) => {
    try {
        assertAdminTransport(req);
        const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
        const legacy = body.email === undefined && await legacyAdminAllowed();
        if (configuredAdminAuthMode() !== 'legacy') {
            const retryAfter = await enforceLoginRateLimits(req.ip || req.socket.remoteAddress || 'unknown', normalizeAdminEmail(body.email) || 'shared-legacy');
            if (retryAfter) {
                res.setHeader('Retry-After', String(retryAfter));
                throw new AdminAuthError('RATE_LIMITED', 429, 'יותר מדי ניסיונות. נסו שוב בעוד מספר דקות.');
            }
        } else {
            let permitted = false;
            legacyLimit(req, res, () => { permitted = true; });
            if (!permitted) return;
        }
        if (legacy) {
            if (!process.env.ADMIN_PASSWORD || !process.env.JWT_SECRET) throw new AdminAuthError('AUTH_TEMPORARILY_UNAVAILABLE', 503, 'שירות ההתחברות אינו זמין כרגע.');
            const actual = createHash('sha256').update(validLoginPassword(body.password) ? body.password : randomBytes(32)).digest();
            const expected = createHash('sha256').update(process.env.ADMIN_PASSWORD).digest();
            if (!validLoginPassword(body.password) || !timingSafeEqual(actual, expected)) throw new AdminAuthError('INVALID_CREDENTIALS', 401, 'כתובת המייל או הסיסמה שגויות.');
            const token = jwt.sign({ role: 'admin', sub: process.env.ADMIN_USER_ID?.trim() || 'primary-admin', label: process.env.ADMIN_DISPLAY_NAME?.trim() || 'מנהל ראשי' }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '7d' });
            res.clearCookie(adminSessionCookie(), adminCookieOptions());
            res.cookie('admin_token', token, { ...legacyCookieOptions(), maxAge: legacyLifetime });
            return res.json({ success: true, ...(localManagedRequest(req) ? { token } : {}) });
        }
        if (configuredAdminAuthMode() === 'legacy') throw new AdminAuthError('AUTH_TEMPORARILY_UNAVAILABLE', 503, 'התחברות אישית טרם הופעלה.');
        const rememberMe = body.rememberMe === undefined ? false : body.rememberMe;
        const result = await loginPersonalAdmin(body.email, body.password, rememberMe, adminDeviceLabel(req.get('user-agent')));
        res.clearCookie('admin_token', legacyCookieOptions());
        res.cookie(adminSessionCookie(), result.token, { ...adminCookieOptions(), ...(rememberMe ? { maxAge: sessionLifetimeMs(true) } : {}) });
        return res.json({ success: true, expiresAt: result.expiresAt, ...(localManagedRequest(req) ? { token: result.token } : {}) });
    } catch (error) { return sendAdminAuthError(res, error); }
});
router.get('/me', requireAdmin, (_req, res) => {
    res.json({ success: true, admin: true, user: res.locals.adminUser ?? res.locals.adminActor,
        authKind: res.locals.adminAuthKind, ...(res.locals.adminSession ? { session: res.locals.adminSession } : {}) });
});
router.get('/sessions', requireAdmin, requirePersonalAdmin, async (_req, res) => {
    try { res.json({ success: true, data: await listActiveAdminSessions(res.locals.adminActor.id, res.locals.adminSession.id) }); }
    catch (error) { sendAdminAuthError(res, error); }
});
router.delete('/sessions/:id', requireAdmin, requirePersonalAdmin, async (req, res) => {
    try {
        const rate = await consumeAdminRateLimit('session-revoke', res.locals.adminActor.id, 30);
        if (!rate.allowed) rejectRateLimit(res, rate.retryAfter);
        await revokeOwnAdminSession(res.locals.adminActor.id, req.params.id);
        const currentSessionRevoked = req.params.id.toLowerCase() === res.locals.adminSession.id;
        if (currentSessionRevoked) clearCookies(res);
        res.json({ success: true, currentSessionRevoked });
    } catch (error) { sendAdminAuthError(res, error); }
});
router.post('/logout', requireSecureAdminMutation, requireAdmin, async (_req, res) => {
    try {
        if (res.locals.adminAuthKind === 'personal') {
            await revokeAdminSession(res.locals.adminSession.id, res.locals.adminActor.id);
            await recordAdminSecurityEvent('logout', 'success', res.locals.adminActor.id);
        }
        clearCookies(res);
        res.json({ success: true });
    } catch (error) { sendAdminAuthError(res, error); }
});
router.post('/logout-all', requireSecureAdminMutation, requireAdmin, async (_req, res) => {
    try {
        if (res.locals.adminAuthKind !== 'personal') throw new AdminAuthError('PERSONAL_ACCOUNT_REQUIRED', 403, 'פעולה זו זמינה לחשבון אישי בלבד.');
        await revokeAllAdminSessions(res.locals.adminActor.id);
        clearCookies(res);
        res.json({ success: true });
    } catch (error) { sendAdminAuthError(res, error); }
});
export { router as adminAuthRoutes };
