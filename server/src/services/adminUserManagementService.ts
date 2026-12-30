import { randomBytes } from 'node:crypto';
import mongoose, { type ClientSession } from 'mongoose';
import { AdminAuthError, authUnavailable, configuredAdminAuthMode, normalizeAdminEmail, sessionIdleMs } from '../config/adminAuth';
import { AdminAuthControl, AdminCredentialToken, AdminSecurityEvent, AdminSession, AdminUser } from '../models/AdminAuth';
import { authControlId, digestAdminToken, getAdminAuthControl, invalidateAllAdminSessions, recordAdminSecurityEvent } from './adminAuthService';
import { assertAdminMongoTransactions } from './adminAuthMigrationService';
import { adminCredentialOrigin } from './adminPasswordRecoveryService';
import { hashAdminPassword, validLoginPassword, verifyAdminPassword } from './adminPasswordService';
import { sendAdminInvitationMail } from './mail';

type User = InstanceType<typeof AdminUser>;
export type ManagementActor = { userId: string; sessionId: string; authVersion: number };
type Invitation = { rawToken: string; tokenHash: string; email: string; userId: string; origin: string };
const reauthenticationRequired = () => new AdminAuthError('ADMIN_REAUTHENTICATION_REQUIRED', 400, 'לא ניתן לאמת את הסיסמה שלכם. נסו שוב או התחברו מחדש.');
const linkUnavailable = () => new AdminAuthError('INVITATION_LINK_UNAVAILABLE', 404, 'ההזמנה אינה תקפה, פג תוקפה או שכבר נעשה בה שימוש.');
const tokenFormat = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
const userDto = (user: User) => ({ id: user.id, displayName: user.displayName, email: user.emailNormalized, status: user.status,
    revision: user.credentialRevision ?? 0, createdAt: user.get('createdAt'), updatedAt: user.get('updatedAt') });
export const listAdminUsers = async () => (await AdminUser.find().sort({ displayName: 1, _id: 1 })).map(userDto);

export const reauthenticateAdminManager = async (userId: string, sessionId: string, password: unknown): Promise<ManagementActor> => {
    const user = await AdminUser.findOne({ _id: userId, status: 'active' }).select('+passwordHash');
    if (!user || !validLoginPassword(password) || !await verifyAdminPassword(password, user.passwordHash)) {
        await recordAdminSecurityEvent('adminReauthentication', 'denied', userId);
        throw reauthenticationRequired();
    }
    return { userId, sessionId, authVersion: user.authVersion };
};

const managedTransaction = async <T>(actor: ManagementActor, action: (session: ClientSession) => Promise<T>): Promise<T> => {
    await assertAdminMongoTransactions();
    const transaction = await mongoose.startSession();
    try {
        const result = await transaction.withTransaction(async () => {
            // All status writers (including invitation acceptance) acquire this record first.
            if (!await AdminAuthControl.findOneAndUpdate({ _id: authControlId }, { $inc: { revision: 1 } }, { session: transaction })) throw authUnavailable();
            const session = await AdminSession.findOne({ _id: actor.sessionId, userId: actor.userId, authVersion: actor.authVersion, revokedAt: null, expiresAt: { $gt: new Date() } }).session(transaction);
            if (!session || Date.now() - session.lastSeenAt.getTime() >= sessionIdleMs(session.rememberMe)) throw reauthenticationRequired();
            // A real actor write also serializes authorization against password changes/logout-all.
            const authorized = await AdminUser.updateOne({ _id: actor.userId, status: 'active', authVersion: actor.authVersion }, { $inc: { credentialRevision: 1 } }, { session: transaction });
            if (!authorized.matchedCount) throw reauthenticationRequired();
            return action(transaction);
        });
        if (result === undefined) throw authUnavailable();
        return result;
    } catch (error) {
        if ((error as { code?: number }).code === 11000) throw new AdminAuthError('ADMIN_EMAIL_IN_USE', 409, 'כתובת המייל כבר משויכת לחשבון מנהל.');
        throw error;
    } finally { await transaction.endSession(); }
};
const identity = (name: unknown, email: unknown) => {
    const normalized = normalizeAdminEmail(email);
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 100 || !normalized) throw new AdminAuthError('INVALID_ADMIN_DETAILS', 400, 'יש להזין שם וכתובת מייל תקינים.');
    return { displayName: name.trim(), emailNormalized: normalized };
};
const targetUser = async (id: string, revision: unknown, actor: ManagementActor, session: ClientSession) => {
    if (!mongoose.isObjectIdOrHexString(id)) throw new AdminAuthError('ADMIN_NOT_FOUND', 404, 'חשבון המנהל לא נמצא.');
    const user = await AdminUser.findById(id).select('+passwordHash').session(session);
    if (!user) throw new AdminAuthError('ADMIN_NOT_FOUND', 404, 'חשבון המנהל לא נמצא.');
    // The actor was touched above. Compare a self-edit against the original list revision.
    const expected = (user.credentialRevision ?? 0) - (user.id === actor.userId ? 1 : 0);
    if (!Number.isSafeInteger(revision) || revision !== expected) throw new AdminAuthError('ADMIN_REVISION_CONFLICT', 409, 'פרטי החשבון השתנו. רעננו את הרשימה ונסו שוב.');
    return user;
};
const protectActiveCount = async (user: User, session: ClientSession) => {
    if (user.status === 'active' && await AdminUser.countDocuments({ status: 'active' }).session(session) <= 1) {
        throw new AdminAuthError('LAST_ACTIVE_ADMIN', 409, 'לא ניתן להשבית את המנהל הפעיל האחרון.');
    }
};
const invalidateUser = async (id: string, session: ClientSession) => {
    await invalidateAllAdminSessions(id, session);
    await AdminCredentialToken.updateMany({ userId: id, consumedAt: null }, { $set: { consumedAt: new Date() } }, { session });
};
const writeInvitation = async (userId: string, session: ClientSession): Promise<Invitation> => {
    const origin = adminCredentialOrigin();
    const user = await AdminUser.findOneAndUpdate({ _id: userId, status: 'invited' }, { $inc: { credentialRevision: 1 } }, { session, returnDocument: 'after' });
    if (!user) throw new AdminAuthError('ADMIN_NOT_INVITED', 409, 'ניתן לשלוח הזמנה רק לחשבון שממתין להפעלה.');
    await AdminCredentialToken.updateMany({ userId, consumedAt: null }, { $set: { consumedAt: new Date() } }, { session });
    const rawToken = randomBytes(32).toString('base64url'), tokenHash = digestAdminToken(rawToken);
    await AdminCredentialToken.create([{ userId, tokenHash, purpose: 'invitation', authVersion: user.authVersion, expiresAt: new Date(Date.now() + 24 * 3600000) }], { session });
    return { userId, email: user.emailNormalized, rawToken, tokenHash, origin };
};
const deliverInvitation = async (invitation: Invitation) => {
    try { await sendAdminInvitationMail(invitation.email, `${invitation.origin}/admin/accept-invitation#token=${invitation.rawToken}`); return true; }
    catch {
        await AdminCredentialToken.updateOne({ tokenHash: invitation.tokenHash, consumedAt: null }, { $set: { consumedAt: new Date() } });
        await recordAdminSecurityEvent('invitationMailFailed', 'denied', undefined, invitation.userId);
        return false;
    }
};
const managementResult = async (result: { user: ReturnType<typeof userDto>; invitation?: Invitation }) => ({
    user: result.user, ...(result.invitation ? { invitationSent: await deliverInvitation(result.invitation) } : {}),
});

export const createAdminUser = async (actor: ManagementActor, name: unknown, email: unknown) => {
    const details = identity(name, email);
    return managementResult(await managedTransaction(actor, async session => {
        const [user] = await AdminUser.create([{ ...details, status: 'invited', authVersion: 1 }], { session });
        const invitation = await writeInvitation(user.id, session);
        await AdminSecurityEvent.create([{ action: 'adminCreated', outcome: 'success', actorId: actor.userId, targetUserId: user.id }], { session });
        return { user: userDto((await AdminUser.findById(user.id).session(session))!), invitation };
    }));
};
export const editAdminUser = async (actor: ManagementActor, id: string, revision: unknown, name: unknown, email: unknown) => {
    const details = identity(name, email);
    return managementResult(await managedTransaction(actor, async session => {
        const user = await targetUser(id, revision, actor, session);
        const emailChanged = user.emailNormalized !== details.emailNormalized;
        if (emailChanged && user.id === actor.userId) throw new AdminAuthError('SELF_EMAIL_CHANGE_FORBIDDEN', 409, 'לשינוי כתובת המייל של החשבון המחובר יש לפנות למנהל אחר.');
        let invitation: Invitation | undefined;
        if (emailChanged) {
            await protectActiveCount(user, session);
            await invalidateUser(id, session);
            await AdminUser.updateOne({ _id: id }, { $set: { ...details, status: user.status === 'disabled' ? 'disabled' : 'invited' }, $unset: { passwordHash: 1 }, $inc: { credentialRevision: 1 } }, { session });
            if (user.status !== 'disabled') invitation = await writeInvitation(id, session);
        } else {
            await AdminUser.updateOne({ _id: id }, { $set: details, $inc: { credentialRevision: 1 } }, { session });
        }
        await AdminSecurityEvent.create([{ action: 'adminEdited', outcome: 'success', actorId: actor.userId, targetUserId: id }], { session });
        return { user: userDto((await AdminUser.findById(id).session(session))!), invitation };
    }));
};
export const setAdminUserStatus = async (actor: ManagementActor, id: string, revision: unknown, status: unknown) => {
    if (status !== 'active' && status !== 'disabled') throw new AdminAuthError('INVALID_ADMIN_STATUS', 400, 'סטטוס החשבון אינו תקין.');
    return managementResult(await managedTransaction(actor, async session => {
        const user = await targetUser(id, revision, actor, session);
        if (status === 'disabled' && user.id === actor.userId) throw new AdminAuthError('SELF_DISABLE_FORBIDDEN', 409, 'לא ניתן להשבית את החשבון המחובר.');
        if (status === 'active' && user.status === 'invited') throw new AdminAuthError('ADMIN_INVITATION_REQUIRED', 409, 'יש להשלים את ההזמנה ולבחור סיסמה כדי להפעיל את החשבון.');
        if (user.status === status) return { user: userDto(user) };
        if (status === 'disabled') await protectActiveCount(user, session);
        await invalidateUser(id, session);
        const nextStatus = status === 'active' && !user.passwordHash ? 'invited' : status;
        await AdminUser.updateOne({ _id: id }, { $set: { status: nextStatus }, $inc: { credentialRevision: 1 } }, { session });
        const invitation = nextStatus === 'invited' ? await writeInvitation(id, session) : undefined;
        await AdminSecurityEvent.create([{ action: status === 'disabled' ? 'adminDisabled' : 'adminEnabled', outcome: 'success', actorId: actor.userId, targetUserId: id }], { session });
        return { user: userDto((await AdminUser.findById(id).session(session))!), invitation };
    }));
};
export const resendAdminInvitation = async (actor: ManagementActor, id: string, revision: unknown) => managementResult(await managedTransaction(actor, async session => {
    await targetUser(id, revision, actor, session);
    const invitation = await writeInvitation(id, session);
    await AdminSecurityEvent.create([{ action: 'adminInvitationResent', outcome: 'success', actorId: actor.userId, targetUserId: id }], { session });
    return { user: userDto((await AdminUser.findById(id).session(session))!), invitation };
}));

export const validateAdminInvitation = async (token: unknown) => {
    if (configuredAdminAuthMode() === 'legacy') throw authUnavailable();
    await getAdminAuthControl();
    if (!tokenFormat(token)) throw linkUnavailable();
    const credential = await AdminCredentialToken.findOne({ tokenHash: digestAdminToken(token), purpose: 'invitation', consumedAt: null, expiresAt: { $gt: new Date() } }).lean();
    if (!credential || !Number.isSafeInteger(credential.authVersion) || credential.authVersion < 1 || !await AdminUser.exists({ _id: credential.userId, status: 'invited', authVersion: credential.authVersion })) throw linkUnavailable();
};
export const acceptAdminInvitation = async (token: unknown, password: unknown) => {
    await validateAdminInvitation(token);
    const passwordHash = await hashAdminPassword(password as string);
    await assertAdminMongoTransactions();
    const session = await mongoose.startSession();
    try { await session.withTransaction(async () => {
        if (!await AdminAuthControl.findOneAndUpdate({ _id: authControlId }, { $inc: { revision: 1 } }, { session })) throw authUnavailable();
        const credential = await AdminCredentialToken.findOneAndUpdate({ tokenHash: digestAdminToken(token as string), purpose: 'invitation', consumedAt: null, expiresAt: { $gt: new Date() } }, { $set: { consumedAt: new Date() } }, { session, returnDocument: 'after' });
        if (!credential || !Number.isSafeInteger(credential.authVersion) || credential.authVersion < 1) throw linkUnavailable();
        const user = await AdminUser.findOneAndUpdate({ _id: credential.userId, status: 'invited', authVersion: credential.authVersion }, { $set: { status: 'active', passwordHash, passwordChangedAt: new Date() }, $inc: { credentialRevision: 1 } }, { session, returnDocument: 'after' });
        if (!user) throw linkUnavailable();
        await invalidateUser(user.id, session);
        await AdminSecurityEvent.create([{ action: 'adminInvitationAccepted', outcome: 'success', targetUserId: user.id }], { session });
    }); } finally { await session.endSession(); }
};
