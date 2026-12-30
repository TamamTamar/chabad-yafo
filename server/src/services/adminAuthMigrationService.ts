import mongoose from 'mongoose';
import { requireMaintenanceAuthorization } from '../config/maintenanceAuthorization';
import { AdminAuthError, adminJwtSecret, authUnavailable, normalizeAdminEmail } from '../config/adminAuth';
import { AdminAuthControl, AdminSecurityEvent, AdminSession, AdminUser, adminAuthModels } from '../models/AdminAuth';
import { authControlId, invalidateAllAdminSessions } from './adminAuthService';
import { hashAdminPassword } from './adminPasswordService';

// Probe a real transaction read, then abort. Topology metadata alone is insufficient.
export const assertAdminMongoTransactions = async () => {
    const db = mongoose.connection.db;
    if (!db) throw authUnavailable();
    const hello = await db.admin().command({ hello: 1 });
    if ((!hello.setName && hello.msg !== 'isdbgrid') || hello.logicalSessionTimeoutMinutes == null || hello.maxWireVersion < 7) {
        throw new AdminAuthError('AUTH_TRANSACTIONS_REQUIRED', 503, 'פעולת האימות דורשת מסד נתונים התומך ב־transactions.');
    }
    const session = await mongoose.startSession();
    try {
        session.startTransaction({ readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
        await db.collection(AdminAuthControl.collection.name).findOne({ _id: authControlId as never }, { session });
        await session.abortTransaction();
    } finally { await session.endSession(); }
};

export const prepareAdminAuthMigration = async (transitionUntil: Date) => {
    requireMaintenanceAuthorization();
    adminJwtSecret();
    const remaining = transitionUntil.getTime() - Date.now();
    if (!Number.isFinite(remaining) || remaining <= 0 || remaining > 7 * 86400000) throw new Error('EXPLICIT_TRANSITION_DEADLINE_REQUIRED_MAX_7_DAYS');
    await assertAdminMongoTransactions();
    // Explicit maintenance only; startup never creates collections, indexes or accounts.
    for (const model of adminAuthModels) {
        await model.createCollection();
        await model.createIndexes();
    }
    const session = await mongoose.startSession();
    try {
        await session.withTransaction(async () => {
            if (await AdminAuthControl.findById(authControlId).session(session)) throw new Error('ADMIN_AUTH_ALREADY_PREPARED');
            await AdminAuthControl.create([{ _id: authControlId, mode: 'transition', revision: 1, transitionUntil }], { session });
            await AdminSecurityEvent.create([{ action: 'migrationPrepared', outcome: 'success' }], { session });
        });
    } finally { await session.endSession(); }
};

export const bootstrapFirstAdmin = async (email: string, displayName: string, password: string) => {
    requireMaintenanceAuthorization();
    await assertAdminMongoTransactions();
    const normalized = normalizeAdminEmail(email);
    if (!normalized || typeof displayName !== 'string' || !displayName.trim() || displayName.trim().length > 100) throw new Error('INVALID_BOOTSTRAP_IDENTITY');
    const passwordHash = await hashAdminPassword(password);
    const session = await mongoose.startSession();
    try {
        await session.withTransaction(async () => {
            // Future account-status writers must acquire this same control record first.
            const lock = await AdminAuthControl.findOneAndUpdate({ _id: authControlId, mode: 'transition', bootstrapCompletedAt: null },
                { $inc: { revision: 1 } }, { session, returnDocument: 'after' });
            if (!lock || await AdminUser.exists({}).session(session)) throw new Error('FIRST_ADMIN_ALREADY_EXISTS_OR_MIGRATION_CLOSED');
            const [user] = await AdminUser.create([{ emailNormalized: normalized, displayName: displayName.trim(), passwordHash,
                status: 'active', authVersion: 1, passwordChangedAt: new Date() }], { session });
            await AdminAuthControl.updateOne({ _id: authControlId }, { $set: { bootstrapCompletedAt: new Date() } }, { session });
            await AdminSecurityEvent.create([{ action: 'bootstrap', outcome: 'success', targetUserId: user.id }], { session });
        });
    } finally { await session.endSession(); }
};

export const completeAdminAuthMigration = async (personalSessionId: string, confirmation: string, passwordRecoveryVerified = false) => {
    requireMaintenanceAuthorization();
    if (confirmation !== 'CONFIRM_DISABLE_SHARED_ADMIN_AUTH') throw new Error('EXPLICIT_CUTOVER_CONFIRMATION_REQUIRED');
    await assertAdminMongoTransactions();
    const session = await mongoose.startSession();
    try {
        await session.withTransaction(async () => {
            const lock = await AdminAuthControl.findOneAndUpdate({ _id: authControlId, mode: 'transition', bootstrapCompletedAt: { $ne: null } },
                { $inc: { revision: 1 } }, { session, returnDocument: 'after' });
            if (!lock) throw new Error('MIGRATION_NOT_READY');
            const proof = mongoose.isObjectIdOrHexString(personalSessionId) ? await AdminSession.findOne({ _id: personalSessionId, revokedAt: null,
                expiresAt: { $gt: new Date() }, lastSeenAt: { $gt: new Date(Date.now() - 5 * 60000) } }).session(session) : null;
            const user = proof ? await AdminUser.findOne({ _id: proof.userId, status: 'active', authVersion: proof.authVersion }).session(session) : null;
            if (!user) throw new Error('VERIFIED_RECENT_PERSONAL_LOGIN_REQUIRED');
            // A successful reset and a subsequent login prove the recovery round trip.
            // The operator must additionally confirm actual email delivery/verification.
            const recovery = await AdminSecurityEvent.findOne({ action: 'passwordReset', outcome: 'success', actorId: user.id,
                createdAt: { $gte: lock.bootstrapCompletedAt } }).sort({ createdAt: -1 }).session(session);
            if (passwordRecoveryVerified !== true || !recovery || proof!.get('createdAt') < recovery.get('createdAt')) {
                throw new Error('VERIFIED_PASSWORD_RECOVERY_AND_RELOGIN_REQUIRED');
            }
            await AdminAuthControl.updateOne({ _id: authControlId }, { $set: { mode: 'accounts', completedAt: new Date() } }, { session });
            await AdminSecurityEvent.create([{ action: 'migrationCompleted', outcome: 'success', actorId: user.id }], { session });
        });
    } finally { await session.endSession(); }
};

export const revokeAllAdminSessions = async (userId: string) => {
    await assertAdminMongoTransactions();
    const session = await mongoose.startSession();
    try { await session.withTransaction(async () => {
        await invalidateAllAdminSessions(userId, session);
        await AdminSecurityEvent.create([{ action: 'logoutAll', outcome: 'success', actorId: userId }], { session });
    }); }
    finally { await session.endSession(); }
};
