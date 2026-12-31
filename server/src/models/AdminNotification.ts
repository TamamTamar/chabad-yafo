import mongoose from 'mongoose';
import { notificationModules } from '../services/adminNotifications/registry';
const options = { timestamps: true, autoCreate: false, autoIndex: false, bufferCommands: false };
const notification = new mongoose.Schema({
    eventKey: { type: String, required: true }, sequence: { type: Number, required: true },
    module: { type: String, enum: notificationModules, required: true }, entityId: { type: String, required: true },
    parentId: String, variant: String, occurredAt: { type: Date, required: true }, publishedAt: { type: Date, required: true }, schemaVersion: { type: Number, default: 1 },
}, options);
notification.index({ eventKey: 1 }, { unique: true });
notification.index({ sequence: -1 }, { unique: true });
notification.index({ module: 1, sequence: -1 });
const outbox = new mongoose.Schema({
    eventKey: { type: String, required: true }, module: { type: String, enum: notificationModules, required: true },
    entityId: { type: String, required: true }, parentId: String, variant: String, occurredAt: { type: Date, required: true },
    status: { type: String, enum: ['pending', 'published'], default: 'pending' },
}, options);
outbox.index({ eventKey: 1 }, { unique: true });
outbox.index({ status: 1, _id: 1 });
const receipt = new mongoose.Schema({ scope: { type: String, enum: ['shared'] }, actorId: String, migratedAt: Date, userId: { type: String, required: function (this: { scope?: string }) { return this.scope !== 'shared'; } }, notificationId: { type: mongoose.Schema.Types.ObjectId, required: true }, module: String, sequence: Number, readAt: { type: Date, required: true } }, options);
receipt.index({ userId: 1, notificationId: 1 }, { unique: true });
receipt.index({ userId: 1, module: 1, sequence: 1 });
receipt.index({ scope: 1, notificationId: 1 }, { name: 'shared_notification_unique', unique: true, partialFilterExpression: { scope: 'shared' } });
receipt.index({ scope: 1, module: 1, sequence: 1 }, { name: 'shared_module_sequence' });
const readThrough = new mongoose.Schema({ scope: { type: String, enum: ['shared'] }, userId: String, module: String, through: { type: Number, default: 0 }, legacyThrough: Number, actorId: String, readAt: Date, actionId: String, migratedAt: Date }, options);
readThrough.index({ scope: 1, module: 1 }, { name: 'shared_module_unique', unique: true, partialFilterExpression: { scope: 'shared' } });
readThrough.index({ userId: 1, module: 1 }, { unique: true });
export const AdminNotificationReadThrough = mongoose.model('AdminNotificationReadThrough', readThrough);
const action = new mongoose.Schema({ actorId: { type: String, required: true }, actionId: { type: String, required: true }, through: { type: Number, required: true }, modules: { type: [String], required: true }, readAt: { type: Date, required: true } }, options);
action.index({ actorId: 1, actionId: 1 }, { unique: true, name: 'read_action_unique' });
action.index({ modules: 1, readAt: 1, through: 1 }, { name: 'read_action_attribution' });
export const AdminNotificationReadAction = mongoose.model('AdminNotificationReadAction', action);
const control = new mongoose.Schema({ _id: String, sequence: { type: Number, default: 0 }, preparedAt: Date, schemaVersion: Number, readMode: { type: String, enum: ['personal', 'shared'] }, readRevision: { type: Number, default: 0 }, readMigrationVersion: Number, readMigratedAt: Date }, options);
export const AdminNotification = mongoose.model('AdminNotification', notification);
export const AdminNotificationOutbox = mongoose.model('AdminNotificationOutbox', outbox);
export const AdminNotificationRead = mongoose.model('AdminNotificationRead', receipt);
export const AdminNotificationControl = mongoose.model('AdminNotificationControl', control);
