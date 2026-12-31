import { attachNotificationSchema } from '../services/adminNotifications/registry';
import mongoose from 'mongoose';
import { campaignIntentStatuses } from '../services/campaignDonationValidation';
const schema = new mongoose.Schema({
    _id: {type: String, required: true}, accessHash: {type: String, required: true, select: false},
    requestHash: {type: String, required: true, select: false},
    campaignId: {type: String, required: true}, activityId: {type: String, required: true}, optionId: String,
    amount: {type: Number, required: true}, currency: {type: String, enum: ['ILS'], required: true}, quantity: Number,
    locationId: String, candleId: String,
    donor: {firstName: String, lastName: String, phone: String, email: String},
    dedicationType: String, dedicationText: String, anonymous: Boolean, publishName: {type: Boolean, default: false}, publishDedication: {type: Boolean, default: false},
    requestOnly: Boolean, description: String,
    status: {type: String, enum: campaignIntentStatuses, default: 'pending', required: true},
    revision: {type: Number, default: 0},
    source: {type: String, enum: ['website', 'cash', 'bank_transfer', 'check', 'other'], default: 'website'},
    verification: {method: String, reference: String, verifiedAt: Date, actorId: String},
    cancellation: {reason: String, at: Date, actorId: String, actorLabel: String, refundAmount: Number, providerReference: String},
    dedicationCancelledAt: Date,
    thankYouSentAt: Date, photoSentAt: Date,
    audit: [{_id: false, action: String, at: Date, actorId: String, actorLabel: String, reason: String, before: mongoose.Schema.Types.Mixed, after: mongoose.Schema.Types.Mixed}],
    submittedAt: Date, reportedAt: Date, expiresAt: {type: Date, required: true},
    // Unverified provider reference only; never a confirmation or financial ledger entry.
    externalTransactionId: String,
}, {timestamps: true});
schema.index({externalTransactionId: 1}, {unique: true, partialFilterExpression: {externalTransactionId: {$type: 'string'}}});
attachNotificationSchema(schema, true);
export const CampaignDonationIntent = mongoose.model('CampaignDonationIntent', schema);
