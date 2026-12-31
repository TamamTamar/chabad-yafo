import { createHash } from 'node:crypto';

// Notification identity only: never changes callback acceptance or accounting.
// A standing-order ID or an approval code may repeat across genuine charges.
// Until the provider contract is verified, accept only an explicit TransactionId.
export function generalPaymentNotificationIdentity(body: Record<string, unknown>): string | undefined {
    const values = Object.entries(body)
        .filter(([key]) => key.replace(/[^a-z0-9]/gi, '').toLowerCase() === 'transactionid')
        .map(([, value]) => typeof value === 'string' ? value.trim() :
            typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : '');
    if (!values.length || values.some(value => !value || value.length > 160 || /[\x00-\x1f\x7f]/.test(value) || /^0+$/.test(value)) || new Set(values).size !== 1) return;
    return createHash('sha256').update('nedarim:general:transaction-id:' + values[0]).digest('hex');
}
