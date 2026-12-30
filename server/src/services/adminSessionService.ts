import mongoose from 'mongoose';
import { AdminAuthError, sessionIdleMs } from '../config/adminAuth';
import { AdminSecurityEvent, AdminSession, AdminUser } from '../models/AdminAuth';
import { assertAdminMongoTransactions } from './adminAuthMigrationService';

// Store only coarse, allowlisted names. Never store raw User-Agent strings or IPs.
export const adminDeviceLabel = (userAgent = '') => {
    const browser = /Edg\//.test(userAgent) ? 'Edge' : /Firefox\//.test(userAgent) ? 'Firefox' : /(?:Chrome|CriOS)\//.test(userAgent) ? 'Chrome' : /Safari\//.test(userAgent) ? 'Safari' : 'דפדפן';
    const device = /iPhone|iPad/.test(userAgent) ? 'iOS' : /Android/.test(userAgent) ? 'Android' : /Windows/.test(userAgent) ? 'Windows' : /Macintosh/.test(userAgent) ? 'macOS' : /Linux/.test(userAgent) ? 'Linux' : 'מכשיר לא מזוהה';
    return `${browser} · ${device}`;
};
export const listActiveAdminSessions = async (userId: string, currentSessionId: string) => {
    const user = await AdminUser.findOne({ _id: userId, status: 'active' }).lean();
    if (!user) throw new AdminAuthError('AUTH_REQUIRED', 401, 'יש להתחבר מחדש.');
    const now = new Date();
    const sessions = await AdminSession.find({ userId, authVersion: user.authVersion, revokedAt: null, expiresAt: { $gt: now } }).sort({ lastSeenAt: -1 });
    return sessions.filter(session => now.getTime() - session.lastSeenAt.getTime() < sessionIdleMs(session.rememberMe)).map(session => ({
        id: session.id, current: session.id === currentSessionId, deviceLabel: session.deviceLabel || 'דפדפן לא מזוהה',
        createdAt: session.get('createdAt'), lastSeenAt: session.lastSeenAt, expiresAt: session.expiresAt, rememberMe: session.rememberMe,
    }));
};
export const revokeOwnAdminSession = async (userId: string, sessionId: string) => {
    if (!mongoose.isObjectIdOrHexString(sessionId)) throw new AdminAuthError('SESSION_NOT_FOUND', 404, 'ההתחברות לא נמצאה.');
    await assertAdminMongoTransactions();
    const transaction = await mongoose.startSession();
    try { await transaction.withTransaction(async () => {
        const updated = await AdminSession.updateOne({ _id: sessionId, userId, revokedAt: null }, { $set: { revokedAt: new Date() } }, { session: transaction });
        if (!updated.matchedCount) throw new AdminAuthError('SESSION_NOT_FOUND', 404, 'ההתחברות לא נמצאה או שכבר הסתיימה.');
        await AdminSecurityEvent.create([{ action: 'sessionRevoked', outcome: 'success', actorId: userId }], { session: transaction });
    }); } finally { await transaction.endSession(); }
};
