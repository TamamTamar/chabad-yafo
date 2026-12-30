import mongoose from 'mongoose';

const options = { timestamps: true, strict: 'throw' as const, autoCreate: false, autoIndex: false, bufferCommands: false };
const userSchema = new mongoose.Schema({
    emailNormalized: { type: String, required: true, maxlength: 254, trim: true, lowercase: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
    displayName: { type: String, required: true, maxlength: 100 },
    passwordHash: { type: String, select: false },
    status: { type: String, enum: ['invited', 'active', 'disabled'], required: true },
    authVersion: { type: Number, required: true, default: 1, min: 1 },
    passwordChangedAt: Date,
    credentialRevision: { type: Number, default: 0 },
}, options);
userSchema.index({ emailNormalized: 1 }, { unique: true });

const sessionSchema = new mongoose.Schema({
    sessionIdHash: { type: String, required: true, select: false },
    userId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: 'AdminUser' },
    authVersion: { type: Number, required: true },
    lastSeenAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    revokedAt: Date,
    rememberMe: { type: Boolean, required: true },
    deviceLabel: { type: String, maxlength: 64 },
}, options);
sessionSchema.index({ sessionIdHash: 1 }, { unique: true });
sessionSchema.index({ userId: 1, revokedAt: 1 });
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const credentialSchema = new mongoose.Schema({
    tokenHash: { type: String, required: true, select: false },
    userId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: 'AdminUser' },
    purpose: { type: String, enum: ['reset', 'invitation'], required: true },
    authVersion: { type: Number, required: true, min: 1 },
    expiresAt: { type: Date, required: true },
    consumedAt: Date,
}, options);
credentialSchema.index({ tokenHash: 1 }, { unique: true });
credentialSchema.index({ userId: 1, purpose: 1 });
credentialSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const rateSchema = new mongoose.Schema({
    _id: { type: String, required: true },
    count: { type: Number, required: true },
    expiresAt: { type: Date, required: true },
}, options);
rateSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const eventSchema = new mongoose.Schema({
    actorId: String,
    targetUserId: String,
    action: { type: String, required: true, enum: ['login', 'logout', 'logoutAll', 'sessionRevoked', 'migrationPrepared', 'bootstrap', 'migrationCompleted', 'passwordReset', 'passwordChanged', 'passwordMailFailed', 'adminCreated', 'adminEdited', 'adminDisabled', 'adminEnabled', 'adminInvitationResent', 'adminInvitationAccepted', 'adminReauthentication', 'adminManagementDenied', 'invitationMailFailed'] },
    outcome: { type: String, required: true, enum: ['success', 'denied'] },
    requestId: String,
}, options);
eventSchema.index({ createdAt: -1 });

const controlSchema = new mongoose.Schema({
    _id: { type: String, required: true },
    mode: { type: String, required: true, enum: ['transition', 'accounts'] },
    revision: { type: Number, required: true, default: 1 },
    transitionUntil: { type: Date, required: true },
    bootstrapCompletedAt: Date,
    completedAt: Date,
}, options);

export const AdminUser = mongoose.model('AdminUser', userSchema);
export const AdminSession = mongoose.model('AdminSession', sessionSchema);
export const AdminCredentialToken = mongoose.model('AdminCredentialToken', credentialSchema);
export const AuthRateLimit = mongoose.model('AuthRateLimit', rateSchema);
export const AdminSecurityEvent = mongoose.model('AdminSecurityEvent', eventSchema);
export const AdminAuthControl = mongoose.model('AdminAuthControl', controlSchema);
export const adminAuthModels = [AdminUser, AdminSession, AdminCredentialToken, AuthRateLimit, AdminSecurityEvent, AdminAuthControl];
