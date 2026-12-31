import mongoose from 'mongoose';
import { performance } from 'node:perf_hooks';
import { AdminNotification, AdminNotificationControl, AdminNotificationOutbox, AdminNotificationRead, AdminNotificationReadThrough, AdminNotificationReadAction } from '../../models/AdminNotification';
import { requireMaintenanceAuthorization } from '../../config/maintenanceAuthorization';
import { enabledNotificationModules, notificationModules, notificationRegistry, notificationTarget, notificationDescription, type NotificationModule } from './registry';

import { calculateNotificationCounters } from './counters';
import { notificationSourceIndexPlan } from './preparationPlan';
import { readModeFor, readOwner, readAttributions, markSharedNotificationRead, markSharedAllRead } from './readState';
const models = [AdminNotification, AdminNotificationControl, AdminNotificationOutbox, AdminNotificationRead, AdminNotificationReadThrough];
const source = (module: NotificationModule) => mongoose.connection.db!.collection(notificationRegistry[module].collection);
let countsCache: { key: string; at: number; counters: Record<string, number> } | undefined;
let counterFlight: Promise<Record<string, number>> | undefined;
let readyUntil = 0;
export const notificationMetrics = { counterQueries: 0, counterMs: 0, syncs: 0, syncMs: 0, dispatchErrors: 0, published: 0 };

export async function prepareAdminNotifications() {
    requireMaintenanceAuthorization();
    if (await AdminNotificationControl.exists({ _id: 'feed', schemaVersion: 3 })) throw Error('SHARED_READ_STATE_REQUIRES_DEDICATED_MAINTENANCE');
    for (const model of models) { await model.createCollection(); await model.createIndexes(); }
    for (const index of notificationSourceIndexPlan()) await mongoose.connection.db!.collection(index.collection).createIndex(index.key, index.options);
    // Upgrade pre-existing pilot read receipts, never create historical notifications.
    const oldReceipts = AdminNotificationRead.collection.aggregate([
        { $match: { sequence: { $exists: false } } },
        { $lookup: { from: AdminNotification.collection.name, localField: 'notificationId', foreignField: '_id', as: 'source' } },
        { $unwind: '$source' }, { $project: { _id: 1, module: '$source.module', sequence: '$source.sequence' } },
    ]);
    for await (const row of oldReceipts) await AdminNotificationRead.collection.updateOne({ _id: row._id }, { $set: { module: row.module, sequence: row.sequence } });
    await AdminNotificationControl.updateOne({ _id: 'feed' }, { $setOnInsert: { sequence: 0 }, $set: { preparedAt: new Date(), schemaVersion: 2 } }, { upsert: true });
    readyUntil = 0;
}
export async function notificationReady() {
    if (!enabledNotificationModules().length) return false;
    if (Date.now() < readyUntil) return true;
    const control = await AdminNotificationControl.findOne({ _id: 'feed', preparedAt: { $exists: true } }).lean().maxTimeMS(1500);
    let mode: 'shared' | 'personal';
    try { mode = readModeFor(control); } catch { return false; }
    // Never implicitly recreate a missing notification collection without its indexes.
    try {
        const [notifications, outbox, receipts, watermarks] = await Promise.all([AdminNotification.collection.indexes(), AdminNotificationOutbox.collection.indexes(), AdminNotificationRead.collection.indexes(), AdminNotificationReadThrough.collection.indexes()]);
        const unique = (indexes: typeof notifications, key: Record<string, number>) => indexes.some(index => index.unique && JSON.stringify(index.key) === JSON.stringify(key));
        if (!unique(notifications, { eventKey: 1 }) || !unique(notifications, { sequence: -1 }) || !unique(outbox, { eventKey: 1 }) || !unique(receipts, { userId: 1, notificationId: 1 }) || !unique(watermarks, { userId: 1, module: 1 })) return false;
        if (mode === 'shared') {
            const actions = await AdminNotificationReadAction.collection.indexes();
            const scopedUnique = (indexes: typeof receipts, key: Record<string, number>) => indexes.some(i => i.unique && JSON.stringify(i.key) === JSON.stringify(key) && JSON.stringify(i.partialFilterExpression) === JSON.stringify({ scope: 'shared' }));
            if (!scopedUnique(receipts, { scope: 1, notificationId: 1 }) || !scopedUnique(watermarks, { scope: 1, module: 1 }) || !unique(actions, { actorId: 1, actionId: 1 })) return false;
        }
        readyUntil = Date.now() + 15000; return true;
    } catch { return false; }
}

// The source envelope is durable even while every notification collection is missing.
// Relay retries are safe across processes and restarts. No retroactive source scans.
export async function dispatchNotifications() {
    if (!await notificationReady()) return;
    for (const module of enabledNotificationModules()) {
        const rows = await source(module).find({ $or: [
            { 'adminNotificationEvent.delivered': false, 'adminNotificationEvent.module': module },
            { adminNotificationEvents: { $elemMatch: { module, delivered: false } } },
        ] }, { projection: { adminNotificationEvent: 1, adminNotificationEvents: 1 } }).limit(50).maxTimeMS(2000).toArray();
        for (const row of rows) {
            const events = [...(row.adminNotificationEvent ? [row.adminNotificationEvent] : []), ...(row.adminNotificationEvents ?? [])];
            for (const event of events) {
                if (event.delivered || event.module !== module || !event.key?.startsWith(notificationRegistry[module].type + ':') || !(event.occurredAt instanceof Date)) continue;
                await AdminNotificationOutbox.updateOne({ eventKey: event.key }, { $setOnInsert: { eventKey: event.key, module, entityId: event.entityId ?? String(row._id), parentId: event.parentId, variant: event.variant, occurredAt: event.occurredAt, status: 'pending' } }, { upsert: true });
                if (row.adminNotificationEvent?.key === event.key) await source(module).updateOne({ _id: row._id, 'adminNotificationEvent.key': event.key }, { $set: { 'adminNotificationEvent.delivered': true } });
                else await source(module).updateOne({ _id: row._id }, { $set: { 'adminNotificationEvents.$[event].delivered': true } }, { arrayFilters: [{ 'event.key': event.key }] });
            }
        }
    }
    const pending = await AdminNotificationOutbox.find({ status: 'pending', module: { $in: enabledNotificationModules() } }).sort({ _id: 1 }).limit(150).lean();
    for (const event of pending) {
        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                // Lock the feed first: publication sequence follows commit order.
                const feed = await AdminNotificationControl.findOneAndUpdate({ _id: 'feed' }, { $inc: { sequence: 1 } }, { session, returnDocument: 'after' });
                if (!feed) throw Error('NOTIFICATIONS_NOT_PREPARED');
                const claimed = await AdminNotificationOutbox.findOneAndUpdate({ _id: event._id, status: 'pending' }, { $set: { status: 'published' } }, { session });
                if (!claimed) return;
                await AdminNotification.updateOne({ eventKey: event.eventKey }, { $setOnInsert: { eventKey: event.eventKey, sequence: feed.sequence, module: event.module, entityId: event.entityId, parentId: event.parentId, variant: event.variant, occurredAt: event.occurredAt, publishedAt: new Date(), schemaVersion: 1 } }, { session, upsert: true });
            });
            notificationMetrics.published++;
        } finally { await session.endSession(); }
    }
}

export function startNotificationDispatcher() {
    let stopped = false, running = false, failures = 0;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
        if (stopped || running) return;
        running = true;
        try { if (enabledNotificationModules().length) await dispatchNotifications(); failures = 0; }
        catch { notificationMetrics.dispatchErrors++; failures++; /* No payloads, credentials or driver diagnostics. */ }
        finally { running = false; if (!stopped) { timer = setTimeout(tick, Math.min(60000, 2000 * 2 ** Math.min(failures, 5))); timer.unref(); } }
    };
    timer = setTimeout(tick, 2000); timer.unref();
    return () => { stopped = true; clearTimeout(timer); };
}

export async function notificationCounters() {
    const modules = enabledNotificationModules(), key = modules.join(',');
    if (countsCache?.key === key && Date.now() - countsCache.at < 2000) return countsCache.counters;
    if (counterFlight) return counterFlight;
    counterFlight = (async () => {
        const started = performance.now();
        notificationMetrics.counterQueries += modules.length;
        const counters = await calculateNotificationCounters();
        notificationMetrics.counterMs += performance.now() - started;
        countsCache = { key, at: Date.now(), counters }; return counters;
    })();
    try { return await counterFlight; } finally { counterFlight = undefined; }
}
export const invalidateNotificationCounters = () => { countsCache = undefined; };

const unreadStages = (owner: Record<string, string>) => [
    { $lookup: { from: AdminNotificationRead.collection.name, let: { nid: '$_id' }, pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$notificationId', '$$nid'] }, ...Object.entries(owner).map(([field, value]) => ({ $eq: ['$' + field, value] }))] } } }], as: 'receipt' } },
    { $match: { 'receipt.0': { $exists: false } } },
];
export async function notificationFeed(userId: string, after: number | undefined, before?: number, unreadOnly = false) {
    const started = performance.now();
    const modules = enabledNotificationModules();
    const feed = await AdminNotificationControl.findById('feed').lean();
    const through = feed?.sequence ?? 0;
    const readMode = readModeFor(feed), owner = readOwner(readMode, userId);
    const watermarks = await AdminNotificationReadThrough.find({ ...owner, module: { $in: modules } }).lean();
    const throughByModule = new Map(watermarks.map(row => [row.module, row.through ?? 0]));
    const match = { ...(unreadOnly ? { $or: modules.map(module => ({ module, sequence: { $gt: throughByModule.get(module) ?? 0 } })) } : {}), module: { $in: modules }, sequence: { $lte: through, ...(before !== undefined ? { $lt: before } : {}), ...(after !== undefined ? { $gt: after } : {}) } };
    const rows = await AdminNotification.aggregate([
        { $match: match }, { $sort: { sequence: after === undefined ? -1 : 1 } },
        ...(unreadOnly ? unreadStages(owner) : []), { $limit: 31 },
    ]).option({ maxTimeMS: 3000 });
    const hasMore = rows.length > 30, page = rows.slice(0, 30);
    const recent = after === undefined ? [] : await AdminNotification.find({ module: { $in: modules }, sequence: { $lte: through } }).sort({ sequence: -1 }).limit(30).lean();
    const receipts = await AdminNotificationRead.find({ ...owner, notificationId: { $in: [...page, ...recent].map(row => row._id) } }).lean();
    const read = new Set(receipts.map(row => String(row.notificationId)));
    const [unread, counters] = await Promise.all([
        Promise.all(modules.map(async module => { const sequence = { $gt: throughByModule.get(module) ?? 0 }; const [total, marked] = await Promise.all([AdminNotification.countDocuments({ module, sequence }).maxTimeMS(3000), AdminNotificationRead.countDocuments({ ...owner, module, sequence }).maxTimeMS(3000)]); return Math.max(0, total - marked); })),
        notificationCounters(),
    ]);
    const attributions = await readAttributions([...page, ...recent], receipts, watermarks, readMode);
    notificationMetrics.syncs++; notificationMetrics.syncMs += performance.now() - started;
    const dto = (row: typeof page[number]) => ({ id: String(row._id), sequence: row.sequence, module: row.module, title: notificationRegistry[row.module as NotificationModule].title, description: notificationDescription(row.module, row.variant), occurredAt: row.occurredAt, parentId: row.parentId, target: notificationTarget(row.module, row.entityId, row.parentId), read: row.sequence <= (throughByModule.get(row.module) ?? 0) || read.has(String(row._id)), ...attributions.get(String(row._id)) });
    return { enabled: true, readMode, readRevision: feed?.readRevision ?? 0, items: page.map(dto), recentItems: recent.map(dto), unread: unread.reduce((sum, value) => sum + value, 0), counters, through, hasMore, next: page.length ? page[page.length - 1].sequence : through };
}

export async function markNotificationRead(userId: string, id: string) {
    if (!mongoose.isObjectIdOrHexString(id)) return false;
    if (readModeFor(await AdminNotificationControl.findById('feed').lean()) === 'shared') return markSharedNotificationRead(userId, id);
    const notification = await AdminNotification.findOne({ _id: id, module: { $in: enabledNotificationModules() } }).lean();
    if (!notification) return false;
    await AdminNotificationRead.updateOne({ userId, notificationId: notification._id }, { $setOnInsert: { readAt: new Date(), module: notification.module, sequence: notification.sequence } }, { upsert: true }); return true;
}
export async function markAllNotificationsRead(userId: string, through: number, actionId?: string) {
    const modules = enabledNotificationModules();
    if (!modules.length) return;
    if (readModeFor(await AdminNotificationControl.findById('feed').lean()) === 'shared') return markSharedAllRead(userId, through, actionId);
    await AdminNotificationReadThrough.bulkWrite(modules.map(module => ({ updateOne: { filter: { userId, module }, update: { $max: { through } }, upsert: true } })));
}
