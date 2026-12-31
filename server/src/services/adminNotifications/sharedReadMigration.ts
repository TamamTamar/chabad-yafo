import mongoose from 'mongoose';
import type { IndexSpecification, CreateIndexesOptions } from 'mongodb';
import { AdminNotification, AdminNotificationControl, AdminNotificationRead, AdminNotificationReadThrough, AdminNotificationReadAction } from '../../models/AdminNotification';
import { requireMaintenanceAuthorization } from '../../config/maintenanceAuthorization';
import { notificationModules } from './registry';
import { readModeFor } from './readState';

export const sharedReadIndexes = () => [AdminNotificationRead, AdminNotificationReadThrough, AdminNotificationReadAction].flatMap(model =>
    model.schema.indexes().filter(([, options]) => String(options.name ?? '').startsWith('shared_') || String(options.name ?? '').startsWith('read_action_')).map(([key, options]) => ({ collection: model.collection.name, key, options })));

export async function inspectSharedReadMigration() {
    const control = await AdminNotificationControl.findById('feed').lean();
    const mode = readModeFor(control);
    const receipts = await AdminNotificationRead.find({ scope: { $ne: 'shared' } }).lean();
    const watermarks = await AdminNotificationReadThrough.find({ scope: { $ne: 'shared' } }).lean();
    const blockers: string[] = [];
    const notifications = await AdminNotification.find({ _id: { $in: receipts.map(r => r.notificationId) } }).select('module sequence').lean();
    const byId = new Map(notifications.map(n => [String(n._id), n]));
    for (const row of receipts) {
        const original = byId.get(String(row.notificationId));
        if (!row.userId || !(row.readAt instanceof Date) || !original || original.module !== row.module || original.sequence !== row.sequence) blockers.push('INVALID_LEGACY_RECEIPT');
    }
    for (const row of watermarks) if (!row.userId || !notificationModules.includes(row.module as never) || !Number.isSafeInteger(row.through) || row.through < 0 || row.through > (control?.sequence ?? 0)) blockers.push('INVALID_LEGACY_WATERMARK');
    if (!control?.preparedAt) blockers.push('NOTIFICATIONS_NOT_PREPARED');
    if (mode === 'personal' && (await AdminNotificationRead.countDocuments({ scope: 'shared' }) || await AdminNotificationReadThrough.countDocuments({ scope: 'shared' }))) blockers.push('UNEXPECTED_SHARED_STATE_BEFORE_CUTOVER');
    if (mode === 'shared') {
        const names = new Set((await mongoose.connection.db!.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name));
        for (const spec of sharedReadIndexes()) {
            const actual = names.has(spec.collection) ? await mongoose.connection.db!.collection(spec.collection).indexes() : [];
            if (!actual.some(i => i.name === spec.options.name && JSON.stringify(i.key) === JSON.stringify(spec.key) && Boolean(i.unique) === Boolean(spec.options.unique) && JSON.stringify(i.partialFilterExpression) === JSON.stringify(spec.options.partialFilterExpression))) blockers.push('SHARED_READ_INDEX_MISSING');
        }
    }
    return { mode, alreadyMigrated: mode === 'shared', legacyReceipts: receipts.length, legacyWatermarks: watermarks.length, blockers: [...new Set(blockers)], indexes: sharedReadIndexes() };
}

export async function migrateSharedNotificationReads() {
    requireMaintenanceAuthorization();
    if (process.env.ADMIN_NOTIFICATIONS_ENABLED === 'true') throw Error('PAUSE_NOTIFICATIONS_BEFORE_READ_MIGRATION');
    const preflight = await inspectSharedReadMigration();
    if (preflight.blockers.length) throw Error('SHARED_READ_MIGRATION_PREFLIGHT_FAILED');
    if (preflight.alreadyMigrated) return { migrated: false, alreadyMigrated: true, promotedReceipts: 0, sharedWatermarks: 0 };
    // DDL is explicit maintenance only; no automatic creation during API requests.
    try { await AdminNotificationReadAction.createCollection(); } catch (error) { if ((error as { code?: number }).code !== 48) throw error; }
    for (const spec of sharedReadIndexes()) await mongoose.connection.db!.collection(spec.collection).createIndex(spec.key as IndexSpecification, spec.options as CreateIndexesOptions);
    const session = await mongoose.startSession();
    let promotedReceipts = 0, sharedWatermarks = 0, concurrentAlreadyMigrated = false;
    try {
        await session.withTransaction(async () => {
            promotedReceipts = 0; sharedWatermarks = 0; concurrentAlreadyMigrated = false;
            const control = await AdminNotificationControl.findOneAndUpdate({ _id: 'feed', schemaVersion: 2, $or: [{ readMode: 'personal' }, { readMode: { $exists: false } }] }, { $inc: { readRevision: 1 } }, { session, returnDocument: 'after' });
            if (!control) {
                if (readModeFor(await AdminNotificationControl.findById('feed').session(session).lean()) === 'shared') { concurrentAlreadyMigrated = true; return; }
                throw Error('SHARED_READ_MIGRATION_STATE_CHANGED');
            }
            const migratedAt = new Date();
            const receipts = await AdminNotificationRead.find({ scope: { $ne: 'shared' } }).sort({ readAt: 1, _id: 1 }).session(session).lean();
            const promoted = new Set<string>();
            for (const row of receipts) {
                const key = String(row.notificationId);
                if (promoted.has(key)) continue;
                promoted.add(key);
                // Add shared semantics to the earliest real receipt; retain every original field and row.
                await AdminNotificationRead.updateOne({ _id: row._id }, { $set: { scope: 'shared', actorId: row.userId, migratedAt } }, { session, timestamps: false });
                promotedReceipts++;
            }
            const legacy = await AdminNotificationReadThrough.find({ scope: { $ne: 'shared' } }).session(session).lean();
            const maxima = new Map<string, number>();
            for (const row of legacy) maxima.set(row.module!, Math.max(maxima.get(row.module!) ?? 0, row.through));
            for (const [module, through] of maxima) {
                // Old bulk actions have no reliable action timestamp. Never invent one or a first actor.
                await AdminNotificationReadThrough.updateOne({ scope: 'shared', module }, { $setOnInsert: { scope: 'shared', module, through, legacyThrough: through, migratedAt } }, { upsert: true, session });
                sharedWatermarks++;
            }
            await AdminNotificationControl.updateOne({ _id: 'feed' }, { $set: { schemaVersion: 3, readMode: 'shared', readMigrationVersion: 1, readMigratedAt: migratedAt } }, { session });
        });
    } finally { await session.endSession(); }
    return { migrated: !concurrentAlreadyMigrated, alreadyMigrated: concurrentAlreadyMigrated, promotedReceipts, sharedWatermarks };
}
