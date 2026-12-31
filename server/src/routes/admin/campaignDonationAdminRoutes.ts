import { captureNotificationEvent } from '../../services/adminNotifications/registry';
import { Router } from 'express';
import { randomUUID, randomBytes } from 'node:crypto';
import { CampaignDonationIntent as Intent } from '../../models/CampaignDonationIntent';
import { requireAdmin } from '../../middleware/adminAuth';
import { requireSecureAdminMutation } from '../../middleware/adminMutationSecurity';
import { hanukkahDonationChoices } from '../../config/hanukkahDonations';
import { activityLabels, optionInfo, campaignSummary, adminChange, requiredText, csvCell } from '../../services/campaignDonationAdminService';
export const campaignDonationAdminRoutes = Router();
const router = campaignDonationAdminRoutes;
async function requireTransactionIndex() {
    const indexes = await Intent.collection.indexes();
    if (!indexes.some(i => i.unique === true && i.key.externalTransactionId === 1 && i.partialFilterExpression?.externalTransactionId?.$type === 'string')) throw new Error('חסר אינדקס עסקאות ייחודי; לא ניתן לרשום תשלום');
}
router.use(requireAdmin, requireSecureAdminMutation);
router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
router.get('/', async (req, res) => {
    try {
        const filter: any = {campaignId: 'hanukkah'};
        for (const key of ['activityId', 'locationId', 'status']) if (req.query[key]) filter[key] = requiredText(req.query[key], 100);
        if (req.query.from || req.query.to) {
            filter.createdAt = {};
            for (const [key, op] of [['from', '$gte'], ['to', '$lt']]) if (req.query[key]) {
                const value = requiredText(req.query[key], 10);
                if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value))) throw new Error('תאריך לא תקין');
                filter.createdAt[op] = new Date(Date.parse(value + 'T00:00:00+02:00') + (key === 'to' ? 86400000 : 0));
            }
        }
        if (typeof req.query.record === 'string') filter._id = requiredText(req.query.record, 100);
        const q = req.query.q ? requiredText(req.query.q, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '';
        if (q) filter.$or = ['donor.firstName', 'donor.lastName', 'donor.phone', 'donor.email', 'dedicationText', 'externalTransactionId'].map(key => ({[key]: {$regex: q, $options: 'i'}}));
        const rows = await Intent.find(filter).sort({createdAt: -1}).lean();
        const summary = campaignSummary(await Intent.find({campaignId: 'hanukkah'}).lean());
        res.json({rows, summary, activities: activityLabels, choices: hanukkahDonationChoices});
    } catch { res.status(400).json({message: 'לא ניתן לטעון נתונים'}); }
});
router.get('/export', async (_req, res) => {
    try {
        const rows = await Intent.find({campaignId: 'hanukkah'}).sort({createdAt: -1}).lean();
        const header = ['תאריך', 'שם', 'טלפון', 'דוא״ל', 'פעילות', 'אפשרות', 'סכום', 'סטטוס', 'סוג הקדשה', 'הקדשה', 'הקדשה בוטלה', 'כמות', 'מוקד', 'נר', 'עסקה', 'אנונימי', 'פרסום שם', 'פרסום הקדשה', 'תודה', 'תמונה', 'סיבת ביטול', 'תאריך ביטול', 'מנהל', 'החזר', 'אסמכתה'];
        const data = rows.map(r => [r.createdAt?.toISOString(), `${r.donor?.firstName} ${r.donor?.lastName}`, r.donor?.phone, r.donor?.email, activityLabels[r.activityId], optionInfo(r)?.label ?? r.optionId, r.amount, r.status, r.dedicationType, r.dedicationText, r.dedicationCancelledAt, r.quantity, r.locationId, r.candleId, r.externalTransactionId, r.anonymous, r.publishName, r.publishDedication, r.thankYouSentAt, r.photoSentAt, r.cancellation?.reason, r.cancellation?.at, r.cancellation?.actorLabel, r.cancellation?.refundAmount, r.cancellation?.providerReference]);
        res.type('text/csv; charset=utf-8').attachment('hanukkah-donations.csv').send('\uFEFF' + [header, ...data].map(row => row.map(csvCell).join(',')).join('\r\n'));
    } catch { res.status(503).json({message: 'הייצוא נכשל'}); }
});
router.post('/', async (req, res) => {
    try {
        await requireTransactionIndex();
        const b = req.body;
        if (!Object.prototype.hasOwnProperty.call(activityLabels, b.activityId) || !['cash', 'bank_transfer', 'check', 'other'].includes(b.source) || typeof b.amount !== 'number' || b.amount <= 0 || b.amount > 100000 || Math.abs(b.amount * 100 - Math.round(b.amount * 100)) > 0.000001) throw new Error('פרטי תרומה לא תקינים');
        const donor = adminChange({}, {...b, action: 'edit'}, res.locals.adminActor.id);
        const reference = requiredText(b.reference, 150), reason = requiredText(b.reason);
        const at = new Date(), actor = res.locals.adminActor;
        const row = await Intent.create({...donor, _id: randomUUID(), accessHash: randomBytes(32).toString('hex'), requestHash: randomBytes(32).toString('hex'), campaignId: 'hanukkah', activityId: b.activityId, optionId: 'offline', amount: b.amount, currency: 'ILS', source: b.source, requestOnly: false, status: 'confirmed', expiresAt: at, externalTransactionId: `offline:${b.source}:${reference}`, verification: {method: 'offline_record', reference, verifiedAt: at, actorId: actor.id}, publishName: false, publishDedication: false, anonymous: true, audit: [{action: 'create_offline', at, actorId: actor.id, actorLabel: actor.label, reason}]});
        res.status(201).json({id: row._id});
    } catch (error: any) { res.status(error.code === 11000 ? 409 : 400).json({message: error.code === 11000 ? 'אסמכתה כבר קיימת' : error.message}); }
});
router.post('/:id/actions', async (req, res) => {
    try {
        const row = await Intent.findOne({_id: req.params.id, campaignId: 'hanukkah'}).lean();
        if (!row) { res.sendStatus(404); return; }
        if (!Number.isSafeInteger(req.body.revision) || (row.revision ?? 0) !== req.body.revision) { res.status(409).json({message: 'הרשומה עודכנה. רעננו ונסו שוב'}); return; }
        if (req.body.action === 'verify') await requireTransactionIndex();
        const actor = res.locals.adminActor;
        const patch: any = adminChange(row, req.body, actor.id);
        if (patch.cancellation) patch.cancellation.actorLabel = actor.label;
        const before = Object.fromEntries(Object.keys(patch).map(k => [k, (row as any)[k]]));
        const revisionFilter = row.revision === undefined ? {revision: {$exists: false}} : {revision: row.revision};
        const confirmedEvent = req.body.action === 'verify' && row.source === 'website' ? captureNotificationEvent('hanukkah', String(row._id), undefined, 'confirmed', 'confirmed') : undefined;
        const result = await Intent.updateOne({_id: row._id, ...revisionFilter, status: row.status}, {$set: patch, $inc: {revision: 1}, $push: {...(confirmedEvent ? {adminNotificationEvents: confirmedEvent} : {}), audit: {action: req.body.action, at: new Date(), actorId: actor.id, actorLabel: actor.label, reason: req.body.reason, before, after: patch}}});
        if (!result.modifiedCount) { res.status(409).json({message: 'הרשומה השתנתה. רעננו ונסו שוב'}); return; }
        res.json({success: true});
    } catch (error: any) { res.status(error.code === 11000 ? 409 : 400).json({message: error.code === 11000 ? 'עסקה זו כבר רשומה' : error.message}); }
});
