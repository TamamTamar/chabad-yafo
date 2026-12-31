import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { AdminNotification, AdminNotificationControl, AdminNotificationRead, AdminNotificationReadAction, AdminNotificationReadThrough } from '../../models/AdminNotification';
import { AdminUser } from '../../models/AdminAuth';
import { enabledNotificationModules } from './registry';

export class NotificationReadError extends Error {
    constructor(public code: string, public status = 503) { super(code); }
}
export const readModeFor = (control: { schemaVersion?: number | null; readMode?: string | null } | null) => {
    if (control?.schemaVersion === 3 && control.readMode === 'shared') return 'shared' as const;
    if (control?.schemaVersion === 2 && (!control.readMode || control.readMode === 'personal')) return 'personal' as const;
    throw new NotificationReadError('NOTIFICATION_READ_MODE_UNAVAILABLE');
};
export const readOwner = (mode: 'personal' | 'shared', userId: string): Record<string, string> => mode === 'shared' ? { scope: 'shared' } : { userId };

async function sharedWrite<T>(work: (session: mongoose.ClientSession) => Promise<T>) {
    const session = await mongoose.startSession();
    try {
        return await session.withTransaction(async () => {
            // Serialize read actions with publication; polling never touches this revision.
            const control = await AdminNotificationControl.findOneAndUpdate(
                { _id: 'feed', schemaVersion: 3, readMode: 'shared' }, { $inc: { readRevision: 1 } }, { session, returnDocument: 'after' });
            if (!control) throw new NotificationReadError('NOTIFICATION_READ_MODE_UNAVAILABLE');
            return work(session);
        });
    } finally { await session.endSession(); }
}

export async function markSharedNotificationRead(actorId: string, id: string) {
    return sharedWrite(async session => {
        const notification = await AdminNotification.findOne({ _id: id, module: { $in: enabledNotificationModules() } }).session(session).lean();
        if (!notification) return false;
        const watermark = await AdminNotificationReadThrough.findOne({ scope: 'shared', module: notification.module }).session(session).lean();
        if ((watermark?.through ?? 0) >= notification.sequence || await AdminNotificationRead.exists({ scope: 'shared', notificationId: notification._id }).session(session)) return true;
        await AdminNotificationRead.updateOne({ scope: 'shared', notificationId: notification._id }, {
            $setOnInsert: { scope: 'shared', actorId, notificationId: notification._id, module: notification.module, sequence: notification.sequence, readAt: new Date() },
        }, { upsert: true, session });
        return true;
    });
}

export async function markSharedAllRead(actorId: string, through: number, requestedActionId?: string) {
    // Already-open v2 clients have no actionId. The same actor/cutoff/module set
    // is the same monotonic operation, so derive a stable compatibility key.
    const hash = createHash('sha256').update(JSON.stringify(['shared-read-all-v1', actorId, through, [...enabledNotificationModules()].sort()])).digest('hex');
    const actionId = requestedActionId === undefined ? `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}` : requestedActionId;
    if (typeof actionId !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(actionId)) throw new NotificationReadError('INVALID_READ_ACTION', 400);
    return sharedWrite(async session => {
        const modules = [...enabledNotificationModules()].sort();
        const existing = await AdminNotificationReadAction.findOne({ actorId, actionId }).session(session).lean();
        if (existing) {
            if (existing.through !== through || JSON.stringify(existing.modules) !== JSON.stringify(modules)) throw new NotificationReadError('READ_ACTION_CONFLICT', 409);
            return;
        }
        const control = await AdminNotificationControl.findById('feed').session(session).lean();
        if (!Number.isSafeInteger(through) || through < 0 || through > (control?.sequence ?? 0)) throw new NotificationReadError('INVALID_READ_CURSOR', 400);
        const readAt = new Date();
        for (const module of modules) {
            const prior = await AdminNotificationReadThrough.findOne({ scope: 'shared', module }).session(session).lean();
            if ((prior?.through ?? 0) >= through) continue;
            await AdminNotificationReadThrough.updateOne({ scope: 'shared', module }, {
                $set: { scope: 'shared', module, through, actorId, readAt, actionId },
            }, { upsert: true, session });
        }
        await AdminNotificationReadAction.create([{ actorId, actionId, modules, through, readAt }], { session });
    });
}

export async function readAttributions(rows: Array<{ _id: unknown; module: string; sequence: number }>, receipts: any[], watermarks: any[], mode: 'shared' | 'personal') {
    if (mode !== 'shared') return new Map<string, { readAt?: Date; readBy?: string; legacyRead?: boolean }>();

    const info = new Map<string, { actorId?: string; readAt?: Date; legacyRead?: boolean }>();
    const unresolved = new Map<string, unknown>();
    for (const row of rows) {
        const receipt = receipts.find(r => String(r.notificationId) === String(row._id));
        const watermark = watermarks.find(w => w.module === row.module);
        if (receipt) { info.set(String(row._id), { actorId: receipt.actorId, readAt: receipt.readAt }); continue; }
        if (row.sequence <= (watermark?.legacyThrough ?? 0)) { info.set(String(row._id), { legacyRead: true }); continue; }
        if (row.sequence <= (watermark?.through ?? 0)) unresolved.set(String(row._id), row._id);
    }
    if (unresolved.size) {
        // Return at most one audit record per visible notification, never load an unbounded audit history.
        const attributed = await AdminNotification.aggregate([
            { $match: { _id: { $in: [...unresolved.values()] } } },
            { $lookup: { from: AdminNotificationReadAction.collection.name, localField: 'module', foreignField: 'modules', let: { seq: '$sequence' }, pipeline: [
                { $match: { $expr: { $gte: ['$through', '$$seq'] } } }, { $sort: { readAt: 1, _id: 1 } }, { $limit: 1 }, { $project: { actorId: 1, readAt: 1 } },
            ], as: 'action' } }, { $project: { action: { $arrayElemAt: ['$action', 0] } } },
        ]).option({ maxTimeMS: 3000 });
        for (const row of attributed) if (row.action) info.set(String(row._id), { actorId: row.action.actorId, readAt: row.action.readAt });
    }
    const actorIds = [...new Set([...info.values()].flatMap(i => i.actorId && mongoose.isValidObjectId(i.actorId) ? [i.actorId] : []))];
    const users = actorIds.length ? await AdminUser.find({ _id: { $in: actorIds } }).select('displayName').lean() : [];
    const labels = new Map(users.map(u => [String(u._id), u.displayName]));
    return new Map([...info].map(([key, value]) => [key, { readAt: value.readAt, readBy: value.actorId ? labels.get(value.actorId) ?? 'מנהל' : undefined, legacyRead: value.legacyRead }]));
}
