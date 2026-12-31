// Read-only readiness inspection. Defaults to an offline manifest; never loads .env.
const { notificationRegistry, notificationModules } = require('../dist/services/adminNotifications/registry');
const { connectDB } = require('../dist/config/connectDB');
const mongoose = require('mongoose');
const { notificationSourceIndexPlan } = require('../dist/services/adminNotifications/preparationPlan');
const { AdminNotification, AdminNotificationOutbox, AdminNotificationRead, AdminNotificationReadThrough, AdminNotificationControl } = require('../dist/models/AdminNotification');
(async () => {
    const manifest = { schemaVersion: 2, modules: notificationModules.map(module => ({ module, collection: notificationRegistry[module].collection, counter: notificationRegistry[module].pending, nav: notificationRegistry[module].nav })), collections: [AdminNotification, AdminNotificationOutbox, AdminNotificationRead, AdminNotificationReadThrough, AdminNotificationControl].map(model => ({ name: model.collection.name, indexes: model.schema.indexes() })), sourceIndexes: notificationSourceIndexPlan() };
    if (!process.argv.includes('--check')) { console.log(JSON.stringify(manifest, null, 2)); return; }
    if (!process.env.SAFE_MONGO_MANIFEST || process.env.MONGO_URI || process.env.NODE_ENV === 'production' || process.argv.includes('--production')) throw Error('ISOLATED_LOCAL_RUNTIME_REQUIRED');
    try {
        await connectDB(); const checks = [];
        for (const entry of manifest.collections) {
            const actual = await mongoose.connection.db.collection(entry.name).indexes().catch(() => []);
            checks.push({ collection: entry.name, ready: entry.indexes.every(([key, options]) => actual.some(index => JSON.stringify(index.key) === JSON.stringify(key) && (!options.unique || index.unique === true))) });
        }
        for (const collection of new Set(manifest.sourceIndexes.map(item => item.collection))) {
            const actual = await mongoose.connection.db.collection(collection).indexes().catch(() => []);
            const expected=manifest.sourceIndexes.filter(item=>item.collection===collection);
            checks.push({ collection, ready: expected.every(item=>actual.some(index=>index.name===item.options.name&&JSON.stringify(index.key)===JSON.stringify(item.key)&&(!item.options.partialFilterExpression||JSON.stringify(index.partialFilterExpression)===JSON.stringify(item.options.partialFilterExpression)))) });
        }
        const hello = await mongoose.connection.db.admin().command({ hello: 1 });
        const transactions = Boolean(hello.setName || hello.msg === 'isdbgrid');
        const control = await AdminNotificationControl.findById('feed').lean();
        const legacyReceipts = await AdminNotificationRead.countDocuments({ $or: [{ sequence: { $exists: false } }, { module: { $exists: false } }] });
        const ready = transactions && checks.every(check => check.ready) && control?.schemaVersion === 2 && legacyReceipts === 0;
        console.log(JSON.stringify({ ready, transactions, checks, schemaVersion: control?.schemaVersion, legacyReceipts }, null, 2)); if (!ready) process.exitCode = 1;
    } finally { await mongoose.disconnect(); }
})().catch(() => { console.error('NOTIFICATION_READINESS_FAILED'); process.exitCode = 1; });
