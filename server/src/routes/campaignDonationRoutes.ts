import express, { Router } from 'express';
import { createHash } from 'node:crypto';
import { CampaignDonationIntent as Intent } from '../models/CampaignDonationIntent';
import {getHanukkahFinance, FinancialSettingsUnavailable} from '../services/hanukkahFinanceService';
import { validateCampaignDonation, validateCampaignDonationReplay } from '../services/campaignDonationValidation';
import { buildSignedDaycareCallbackUrl, isDaycareDonationCallbackConfigured, isValidDaycareDonationIntentSignature } from '../services/daycareDonationCallbackSecurity';
import { getNedarimTransactionId } from '../services/daycareDonationProvider';

// Same signed callback transport as daycare; the signature binds the intent,
// but is NOT an official provider transaction signature.
async function saveReport(auth: Record<string, unknown>, outcome: string, transactionId?: unknown) {
    const status = outcome === 'failed' ? 'failed' : outcome === 'cancelled' ? 'cancelled' : 'pending_review';
    const filter: any = {...auth, status: {$in: ['pending', 'pending_review', 'failed']}};
    if (outcome === 'cancelled') { filter.submittedAt = {$exists: false}; filter.status = 'pending'; }
    else filter.submittedAt = {$exists: true};
    if (outcome !== 'success') filter.reportedAt = {$exists: false};
    const update: any = {status};
    if (outcome === 'success') {
        update.reportedAt = new Date();
        if (typeof transactionId === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(transactionId)) {
            update.externalTransactionId = transactionId;
            filter.$or = [{externalTransactionId: {$exists: false}}, {externalTransactionId: transactionId}];
        }
    }
    return Intent.updateOne(filter, {$set: update, $inc: {revision: 1}});
}
export const campaignDonationRoutes = Router();
export const hanukkahPaymentsEnabled = () => process.env.HANUKKAH_PAYMENTS_ENABLED === 'true';
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const credentials = (body: any) => {
    if (!/^[a-f0-9-]{36}$/.test(body?.requestId ?? '') || !/^[a-f0-9]{64}$/.test(body?.accessToken ?? '')) throw new Error('Invalid credentials');
    return {_id: body.requestId as string, accessHash: hash(body.accessToken)};
};
const publicResult = (intent: any) => ({requestId: intent._id, amount: intent.amount, currency: intent.currency, status: intent.status, requestOnly: intent.requestOnly, submitted: !!intent.submittedAt});
// Fail closed until explicit index migration has been completed. No implicit production index writes.
async function indexesReady() {
    const indexes = await Intent.collection.indexes();
    return indexes.some(i => i.unique === true && i.key.externalTransactionId === 1 && i.partialFilterExpression?.externalTransactionId?.$type === 'string');
}
campaignDonationRoutes.get('/availability', (_req, res) => { res.json({enabled: hanukkahPaymentsEnabled()}); });
// Receive already-started payments even when new payments have since been disabled.
campaignDonationRoutes.post('/nedarim-callback/:intent/:signature', express.urlencoded({extended: false}), async (req, res) => {
    if (!isValidDaycareDonationIntentSignature(req.params.intent, req.params.signature)) {
        res.status(401).send('INVALID'); return;
    }
    try {
        const intent = await Intent.findById(req.params.intent);
        if (!intent || !intent.submittedAt || intent.requestOnly) { res.status(404).send('NOT_FOUND'); return; }
        const body = req.body ?? {};
        const status = String(body.Status ?? '').toUpperCase();
        const amount = Number(body.Amount);
        // A mismatched/missing amount or unknown status cannot be a success report.
        const outcome = status === 'OK' && Number.isFinite(amount) && Math.abs(amount - intent.amount) < 0.009
            ? 'success' : status === 'ERROR' ? 'failed' : 'unknown';
        await saveReport({_id: intent._id}, outcome, getNedarimTransactionId(body));
        res.status(200).send('OK');
    } catch (error: any) { res.status(error.code === 11000 ? 409 : 503).send('REVIEW_REQUIRED'); }
});
campaignDonationRoutes.use(async (_req, res, next) => {
    if (!hanukkahPaymentsEnabled()) { res.status(503).json({message: 'התשלום לקמפיין חנוכה טרם נפתח'}); return; }
    try {
        if (!await indexesReady()) { res.status(503).json({message: 'התשלום אינו זמין כרגע'}); return; }
        next();
    } catch { res.status(503).json({message: 'התשלום אינו זמין כרגע'}); }
});
campaignDonationRoutes.post('/intents', async (req, res) => {
    try {
        const auth = credentials(req.body);
        // A retry is checked against its original immutable amount and request hash.
        const existing = await Intent.findOne(auth).select('+requestHash');
        if (existing) {
            const requestHash = hash(JSON.stringify(validateCampaignDonationReplay(req.body, existing)));
            if (existing.requestHash !== requestHash) { res.status(409).json({message: 'קיימת בקשה עם פרטים אחרים. אין לשלם שוב; פנו לבית חב״ד'}); return; }
            res.json(publicResult(existing)); return;
        }
        const catalog = await getHanukkahFinance();
        const data = validateCampaignDonation(req.body, catalog.choices);
        const requestHash = hash(JSON.stringify(data));
        const intent = await Intent.create({...data, ...auth, requestHash, pricingRevision: catalog.revision, status: data.requestOnly ? 'pending_review' : 'pending', expiresAt: new Date(Date.now() + 30 * 60 * 1000)});
        res.status(201).json(publicResult(intent));
    } catch (error: any) {
        if (error instanceof FinancialSettingsUnavailable) {res.status(503).json({message: error.message}); return;}
        if (error.code === 11000) {
            try {
                const existing = await Intent.findOne(credentials(req.body)).select('+requestHash');
                if (existing && existing.requestHash === hash(JSON.stringify(validateCampaignDonationReplay(req.body, existing)))) { res.json(publicResult(existing)); return; }
            } catch { /* A conflicting retry must never overwrite or reprice the saved Intent. */ }
            res.status(409).json({message: 'מזהה הבקשה כבר קיים'}); return;
        }
        res.status(400).json({message: 'לא ניתן לשמור את הבקשה. בדקו את הפרטים והסכום'});
    }
});
campaignDonationRoutes.post('/submit', async (req, res) => {
    try {
        const auth = credentials(req.body);
        const Mosad = process.env.HANUKKAH_NEDARIM_MOSAD;
        const ApiValid = process.env.HANUKKAH_NEDARIM_API_VALID;
        if (!Mosad || !ApiValid || !isDaycareDonationCallbackConfigured()) { res.status(503).json({message: 'הסליקה אינה מוגדרת'}); return; }
        // Claim once BEFORE releasing payment data. A lost response is an unknown outcome, never retryable.
        const intent = await Intent.findOneAndUpdate({...auth, status: 'pending', requestOnly: false, submittedAt: {$exists: false}, expiresAt: {$gt: new Date()}}, {$set: {submittedAt: new Date(), status: 'pending_review'}}, {new: true});
        if (!intent) { res.status(409).json({message: 'הבקשה פגה או שכבר החל ניסיון תשלום. אין לנסות חיוב נוסף; פנו לבית חב״ד'}); return; }
        const {callbackUrl, signature} = buildSignedDaycareCallbackUrl(req, intent._id, 'campaigns/hanukkah/donations/nedarim-callback');
        res.json({Mosad, ApiValid, Amount: intent.amount, Currency: '1', Tashlumim: 1, PaymentType: 'Ragil', Description: intent.description, firstName: intent.donor?.firstName, lastName: intent.donor?.lastName, phone: intent.donor?.phone, email: intent.donor?.email, Comment: `בקשה: ${intent._id}`, Param1: intent._id, Param2: signature,
            CallBack: callbackUrl, CallBackMailError: ''});
    } catch { res.status(400).json({message: 'לא ניתן להתחיל תשלום'}); }
});
campaignDonationRoutes.post('/report', async (req, res) => {
    try {
        const auth = credentials(req.body);
        const outcome = req.body.outcome;
        if (!['success', 'failed', 'unknown', 'cancelled'].includes(outcome)) { res.status(400).json({message: 'דיווח לא תקין'}); return; }
        // Both browser and signed callback reports remain unverified.
        const result = await saveReport(auth, outcome, req.body.transactionId);
        if (outcome === 'success' && !result.matchedCount) { res.status(409).json({message: 'הדיווח אינו תואם לבקשה ודורש בדיקה'}); return; }
        res.json({received: true});
    } catch (error: any) { res.status(error.code === 11000 ? 409 : 400).json({message: 'הדיווח דורש בדיקה. אין לבצע תשלום נוסף'}); }
});
