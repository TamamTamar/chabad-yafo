import { Router, type Request, type Response, type RequestHandler } from 'express';
import { AdminAuthError, adminCookieOptions, adminSessionCookie, assertAdminTransport, isProductionAuth } from '../config/adminAuth';
import { requireAdmin, requirePersonalAdmin, sendAdminAuthError } from '../middleware/adminAuth';
import { requireSecureAdminMutation } from '../middleware/adminMutationSecurity';
import { consumeAdminRateLimit, digestAdminToken, recordAdminSecurityEvent } from '../services/adminAuthService';
import { acceptAdminInvitation, createAdminUser, editAdminUser, listAdminUsers, reauthenticateAdminManager, resendAdminInvitation, setAdminUserStatus, validateAdminInvitation, type ManagementActor } from '../services/adminUserManagementService';

const limit = async (res: Parameters<RequestHandler>[1], action: string, identifier: string, maximum: number, window = 15 * 60000) => {
    const result = await consumeAdminRateLimit(action, identifier, maximum, window);
    if (!result.allowed) {
        res.setHeader('Retry-After', String(result.retryAfter));
        throw new AdminAuthError('RATE_LIMITED', 429, 'יותר מדי בקשות. המתינו מספר דקות ונסו שוב.');
    }
};
const body = (req: Request, keys: string[]) => {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) || Object.keys(req.body).some(key => !keys.includes(key))) {
        throw new AdminAuthError('INVALID_ADMIN_DETAILS', 400, 'פרטי הבקשה אינם תקינים.');
    }
};
const sensitive = (keys: string[], action: (req: Request, actor: ManagementActor, res: Response) => Promise<unknown>): RequestHandler => async (req, res) => {
    try {
        body(req, [...keys, 'currentPassword']);
        await limit(res, 'admin-management', res.locals.adminActor.id, 10);
        const actor = await reauthenticateAdminManager(res.locals.adminActor.id, res.locals.adminSession.id, req.body.currentPassword);
        res.json({ success: true, ...await action(req, actor, res) as object });
    } catch (error) {
        await recordAdminSecurityEvent('adminManagementDenied', 'denied', res.locals.adminActor.id);
        sendAdminAuthError(res, error);
    }
};
export const adminUserRoutes = Router();
adminUserRoutes.use(requireAdmin, requirePersonalAdmin);
adminUserRoutes.get('/', async (_req, res) => {
    try { res.json({ success: true, currentUserId: res.locals.adminActor.id, data: await listAdminUsers() }); }
    catch (error) { sendAdminAuthError(res, error); }
});
adminUserRoutes.post('/', sensitive(['displayName', 'email'], (req, actor) => createAdminUser(actor, req.body.displayName, req.body.email)));
adminUserRoutes.patch('/:id', sensitive(['displayName', 'email', 'revision'], (req, actor) => editAdminUser(actor, req.params.id, req.body.revision, req.body.displayName, req.body.email)));
adminUserRoutes.patch('/:id/status', sensitive(['status', 'revision'], (req, actor) => setAdminUserStatus(actor, req.params.id, req.body.revision, req.body.status)));
adminUserRoutes.post('/:id/invitation', sensitive(['revision'], async (req, actor, res) => {
    await limit(res, 'admin-invitation-send', req.params.id, 1, 60000);
    await limit(res, 'admin-invitation-total', req.params.id, 3);
    return resendAdminInvitation(actor, req.params.id, req.body.revision);
}));

export const adminInvitationRoutes = Router();
const invitationEndpoint = (accept: boolean): RequestHandler => async (req, res) => {
    try {
        assertAdminTransport(req);
        await limit(res, 'invitation-ip', req.ip || req.socket.remoteAddress || 'unknown', 30);
        await limit(res, 'invitation-token', digestAdminToken(typeof req.body?.token === 'string' ? req.body.token : ''), 10);
        if (accept) {
            await acceptAdminInvitation(req.body?.token, req.body?.password);
            res.clearCookie(adminSessionCookie(), adminCookieOptions());
            res.clearCookie('admin_token', { httpOnly: true, secure: isProductionAuth(), sameSite: isProductionAuth() ? 'none' : 'lax', path: '/' });
        }
        else await validateAdminInvitation(req.body?.token);
        res.json({ success: true });
    } catch (error) { sendAdminAuthError(res, error); }
};
adminInvitationRoutes.post('/invitation-token/validate', requireSecureAdminMutation, invitationEndpoint(false));
adminInvitationRoutes.post('/accept-invitation', requireSecureAdminMutation, invitationEndpoint(true));
