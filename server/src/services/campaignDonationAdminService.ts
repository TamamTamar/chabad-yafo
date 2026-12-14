import { hanukkahDonationMetadata } from '../config/hanukkahDonations';
export const activityLabels: Record<string, string> = {
    'hanukkah-new-menorahs': 'חנוכיות חדשות', 'hanukkah-central-lightings': 'הדלקות מרכזיות',
    'hanukkah-port-children': 'אירוע ילדים בנמל', 'hanukkah-kits': 'ערכות חנוכה',
    'hanukkah-buildings-businesses': 'בניינים ועסקים', 'hanukkah-light-parade': 'שיירת האור', 'hanukkah-general': 'תרומה כללית',
};
export function optionInfo(row: any) {
    const config = hanukkahDonationMetadata[row.activityId];
    return config?.type === 'options' ? config.options.find(o => o.id === row.optionId) : undefined;
}
export function campaignSummary(rows: any[]) {
    const result = {received: 0, net: 0, count: 0, pending: 0, cancelled: 0, refunded: 0, dedications: 0, sponsorships: 0, byActivity: {} as Record<string, {verified: number; pending: number}>};
    for (const row of rows) {
        const paid = ['confirmed', 'refunded'].includes(row.status);
        const pending = ['pending', 'pending_review'].includes(row.status) && !row.requestOnly;
        const refund = row.cancellation?.refundAmount ?? 0;
        if (paid) { result.received += row.amount; result.count++; result.refunded += refund; result.net += row.amount - refund; }
        if (pending) result.pending += row.amount;
        if (row.status === 'cancelled') result.cancelled += row.amount;
        if (row.status !== 'cancelled' && !row.dedicationCancelledAt && (row.dedicationText || optionInfo(row)?.kind === 'dedication')) result.dedications++;
        if (row.requestOnly && row.status !== 'cancelled' && optionInfo(row)?.kind === 'sponsorship') result.sponsorships++;
        const bucket = result.byActivity[row.activityId] ??= {verified: 0, pending: 0};
        if (paid) bucket.verified += row.amount - refund;
        if (pending) bucket.pending += row.amount;
    }
    return result;
}
export function requiredText(value: unknown, max = 500) {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new Error('יש למלא פרטים תקינים');
    return value.trim();
}
export function adminChange(row: any, body: any, actorId: string) {
    const at = new Date();
    switch (body.action) {
        case 'edit': {
            requiredText(body.reason);
            const donor = {firstName: requiredText(body.firstName, 80), lastName: requiredText(body.lastName, 80), phone: requiredText(body.phone, 25), email: requiredText(body.email, 254)};
            if (!/^0\d{1,2}-?\d{7}$/.test(donor.phone) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(donor.email)) throw new Error('טלפון או דוא״ל לא תקינים');
            const dedicationText = body.dedicationText ? requiredText(body.dedicationText, 250) : '';
            return {donor, dedicationText};
        }
        case 'thank_you': return {thankYouSentAt: at};
        case 'photo': return {photoSentAt: at};
        case 'cancel_dedication':
            if (row.dedicationCancelledAt || (!row.dedicationText && optionInfo(row)?.kind !== 'dedication')) throw new Error('אין הקדשה פעילה');
            requiredText(body.reason); return {dedicationCancelledAt: at, publishDedication: false};
        case 'cancel':
            if (!['pending', 'pending_review', 'failed'].includes(row.status)) throw new Error('לא ניתן לבטל בקשה במצב זה');
            if (row.submittedAt || row.reportedAt || row.externalTransactionId) throw new Error('החל ניסיון תשלום: יש לברר מול הספק ולאמת או לתעד אי חיוב עם אסמכתה');
            return {status: 'cancelled', cancellation: {reason: requiredText(body.reason), at, actorId}};
        case 'close_unpaid':
            if (!['pending_review', 'failed'].includes(row.status)) throw new Error('מצב לא מתאים');
            return {status: 'cancelled', cancellation: {reason: requiredText(body.reason), at, actorId, providerReference: requiredText(body.reference, 150)}};
        case 'verify':
            if (row.requestOnly || !['pending', 'pending_review', 'failed'].includes(row.status)) throw new Error('אין עסקה הניתנת לאימות');
            requiredText(body.reason);
            if (row.externalTransactionId && row.externalTransactionId !== body.transactionId?.trim()) throw new Error('מזהה העסקה אינו תואם לדיווח הקיים');
            return {status: 'confirmed', externalTransactionId: requiredText(body.transactionId, 100), verification: {method: 'manual_exception', reference: requiredText(body.reference, 150), verifiedAt: at, actorId}};
        case 'refund': {
            if (row.status !== 'confirmed') throw new Error('נדרש תשלום מאומת');
            const refundAmount = body.refundAmount;
            if (typeof refundAmount !== 'number' || !Number.isSafeInteger(Math.round(refundAmount * 100)) || refundAmount <= 0 || refundAmount > row.amount || Math.abs(refundAmount * 100 - Math.round(refundAmount * 100)) > 0.000001) throw new Error('סכום החזר לא תקין');
            return {status: 'refunded', cancellation: {reason: requiredText(body.reason), at, actorId, refundAmount, providerReference: requiredText(body.reference, 150)}};
        }
        default: throw new Error('פעולה לא נתמכת');
    }
}
export const csvCell = (value: unknown) => '"' + String(value ?? '').replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""') + '"';
