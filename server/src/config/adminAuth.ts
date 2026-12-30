import type { CookieOptions, Request } from 'express';

export class AdminAuthError extends Error {
    constructor(public code: string, public status: number, message: string) { super(message); }
}
export const authUnavailable = () => new AdminAuthError('AUTH_TEMPORARILY_UNAVAILABLE', 503, 'שירות ההתחברות אינו זמין כרגע. נסו שוב בעוד מעט.');
export type AdminAuthMode = 'legacy' | 'transition' | 'accounts';
export const configuredAdminAuthMode = (): AdminAuthMode => {
    const mode = process.env.ADMIN_AUTH_MODE ?? 'legacy';
    if (!['legacy', 'transition', 'accounts'].includes(mode)) throw authUnavailable();
    return mode as AdminAuthMode;
};
export const adminJwtSecret = () => {
    const secret = process.env.ADMIN_AUTH_JWT_SECRET;
    if (!secret || Buffer.byteLength(secret) < 32 || secret === process.env.JWT_SECRET) throw authUnavailable();
    return secret;
};
export const adminIssuer = 'chabad-yafo-admin';
export const adminAudience = 'chabad-yafo-admin-api';
export const isProductionAuth = () => process.env.NODE_ENV === 'production';
export const adminSessionCookie = () => isProductionAuth() ? '__Host-admin_session' : 'admin_session';
export const adminCookieOptions = (): CookieOptions => ({
    httpOnly: true, secure: isProductionAuth(), path: '/',
    // Cross-site deployments must explicitly opt in after Safari/topology validation.
    sameSite: process.env.ADMIN_AUTH_COOKIE_SAME_SITE === 'none' ? 'none' : 'lax',
});
export const assertAdminTransport = (req: Request) => {
    if (isProductionAuth() && !req.secure) throw new AdminAuthError('HTTPS_REQUIRED', 400, 'נדרש חיבור מאובטח.');
};
export const normalizeAdminEmail = (value: unknown): string => {
    if (typeof value !== 'string') return '';
    const email = value.trim().toLowerCase();
    return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '';
};
export const sessionLifetimeMs = (remember: boolean) => (remember ? 7 * 24 : 8) * 60 * 60 * 1000;
export const sessionIdleMs = (remember: boolean) => (remember ? 24 : 1) * 60 * 60 * 1000;
