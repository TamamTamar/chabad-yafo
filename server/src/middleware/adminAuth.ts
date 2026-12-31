import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { AdminAuthError, adminSessionCookie, assertAdminTransport, authUnavailable, configuredAdminAuthMode, isProductionAuth } from '../config/adminAuth';
import { legacyAdminAllowed, verifyPersonalAdminSession } from '../services/adminAuthService';
import { requireSecureAdminMutation } from './adminMutationSecurity';

export type AdminActor = { id: string; label: string };
export const requirePersonalAdmin = (_req: Request, res: Response, next: NextFunction) => {
    if (res.locals.adminAuthKind !== 'personal') return res.status(403).json({ success: false, code: 'PERSONAL_ACCOUNT_REQUIRED', message: 'פעולה זו זמינה לחשבונות אישיים בלבד.' });
    next();
};
export const readAdminCookie = (header: string | undefined, name: string) => {
    const value = header?.split(';').map(part => part.trim()).find(part => part.startsWith(`${name}=`));
    if (!value) return undefined;
    try { return decodeURIComponent(value.slice(name.length + 1)); }
    catch { throw new AdminAuthError('SESSION_REVOKED', 401, 'יש להתחבר מחדש למערכת.'); }
};
export const sendAdminAuthError = (res: Response, error: unknown) => {
    const safe = error instanceof AdminAuthError ? error : authUnavailable();
    // Never serialize driver/JWT errors, request bodies or tokens.
    return res.status(safe.status).json({ success: false, code: safe.code, message: safe.message });
};
const adminGuard = (touchActivity: boolean) => async (req: Request, res: Response, next: NextFunction) => {
    try {
        res.setHeader('Cache-Control', 'no-store');
        assertAdminTransport(req);
        const mode = configuredAdminAuthMode();
        const personalCookie = readAdminCookie(req.headers.cookie, adminSessionCookie());
        const bearer = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : undefined;
        const bearerPayload = bearer ? jwt.decode(bearer) : null;
        const personalBearer = bearerPayload && typeof bearerPayload === 'object' && bearerPayload.ver === 1 ? bearer : undefined;
        if (personalCookie !== undefined || personalBearer || mode === 'accounts') {
            // Bearer transport exists only for the verified isolated development/test runner.
            const localBearer = !isProductionAuth() && Boolean(process.env.SAFE_MONGO_MANIFEST) &&
                ['localhost', '127.0.0.1', '::1'].includes(req.hostname) ? personalBearer : undefined;
            const token = personalCookie ?? localBearer;
            if (!token) throw new AdminAuthError('AUTH_REQUIRED', 401, 'יש להתחבר למערכת.');
            const identity = await verifyPersonalAdminSession(token, touchActivity);
            res.locals.adminActor = identity.actor;
            res.locals.adminUser = identity.user;
            res.locals.adminSession = identity.session;
            res.locals.adminAuthKind = 'personal';
        } else {
            if (!await legacyAdminAllowed()) throw new AdminAuthError('AUTH_REQUIRED', 401, 'יש להתחבר באמצעות החשבון האישי.');
            const token = readAdminCookie(req.headers.cookie, 'admin_token') ?? bearer;
            if (!token) throw new AdminAuthError('AUTH_REQUIRED', 401, 'יש להתחבר למערכת.');
            let decoded;
            try { decoded = jwt.verify(token, process.env.JWT_SECRET as string, { algorithms: ['HS256'] }); }
            catch (error) { throw new AdminAuthError(error instanceof jwt.TokenExpiredError ? 'SESSION_EXPIRED' : 'SESSION_REVOKED', 401, 'יש להתחבר מחדש למערכת.'); }
            if (typeof decoded === 'string' || decoded.role !== 'admin') throw new AdminAuthError('FORBIDDEN', 403, 'אין הרשאה לפעולה זו.');
            res.locals.adminActor = { id: decoded.sub || 'primary-admin', label: decoded.label || 'מנהל ראשי' } satisfies AdminActor;
            res.locals.adminAuthKind = 'legacy';
        }
        // Covers legacy admin routers too; public forms/provider callbacks never pass here.
        requireSecureAdminMutation(req, res, next);
    } catch (error) { sendAdminAuthError(res, error); }
};
export const requireAdmin = adminGuard(true);
export const requireAdminPassive = adminGuard(false);
