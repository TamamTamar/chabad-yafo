import type {CampaignDonationConfig} from '../config/hanukkahDonations';
export const campaignIntentStatuses = ['pending', 'pending_review', 'confirmed', 'failed', 'cancelled', 'refunded'] as const;
const text = (value: unknown, max: number, min = 0) => {
    if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) throw new Error('פרטים לא תקינים');
    return value.trim();
};
export function validateCampaignDonation(body: any, choices: Record<string, CampaignDonationConfig>) {
    if (!body || body.campaignId !== 'hanukkah' || body.currency !== 'ILS') throw new Error('קמפיין או מטבע לא תקינים');
    const activityId = text(body.activityId, 100, 1);
    const config = Object.prototype.hasOwnProperty.call(choices, activityId) ? choices[activityId] : undefined;
    if (!config || config.enabled === false) throw new Error('פעילות לא תקינה');
    let amount: number, quantity: number | undefined, requestOnly = false, label: string;
    const optionId = text(body.optionId, 80);
    if (config.type === 'units') {
        quantity = body.quantity;
        if (!Number.isSafeInteger(quantity) || quantity! < config.minQuantity || (quantity! - config.minQuantity) % config.quantityStep) throw new Error('כמות לא תקינה');
        amount = quantity! * Math.round(config.unitPrice * 100) / 100; label = config.unitLabel;
    } else {
        const option = config.options.find(o => o.id === optionId);
        if (optionId === 'custom' && config.customAmount) {
            amount = body.amount; label = 'סכום חופשי';
            if (typeof amount !== 'number' || amount < config.customAmount.min) throw new Error('סכום לא תקין');
        } else {
            if (!option || option.enabled === false) throw new Error('אפשרות לא תקינה');
            amount = option.amount; label = option.label;
            // No inventory/reservation exists yet: all sponsorship and specific dedications require approval.
            requestOnly = option.kind !== 'participation';
        }
        if (config.locations?.length) {
            const location = config.locations.find(l => l.id === body.locationId);
            if (!location) throw new Error('מוקד לא תקין');
            if (option?.requiresCandle && !location.candles.some(c => c.id === body.candleId)) throw new Error('נר לא זמין');
        } else if (body.locationId || body.candleId) throw new Error('מוקד לא תקין');
        if (!option?.requiresCandle && body.candleId) throw new Error('נר לא תקין');
    }
    if (config.type === 'units' && (body.locationId || body.candleId)) throw new Error('מוקד לא תקין');
    const cents = Math.round(amount * 100);
    if (!Number.isSafeInteger(cents) || cents < 100 || cents > 10000000 || Math.abs(amount * 100 - cents) > 0.000001 || body.amount !== amount) throw new Error('סכום לא תקין או מחיר שהשתנה');
    const donor = { firstName: text(body.donor?.firstName, 80, 2), lastName: text(body.donor?.lastName, 80, 2), phone: text(body.donor?.phone, 25, 9), email: text(body.donor?.email, 254, 3) };
    if (!/^0\d{1,2}-?\d{7}$/.test(donor.phone) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(donor.email)) throw new Error('פרטי קשר לא תקינים');
    const dedicationType = text(body.dedicationType, 40);
    if (!['ללא הקדשה', 'לעילוי נשמת', 'לרפואה שלמה', 'להצלחה', 'לזכות', 'הקדשה אחרת'].includes(dedicationType)) throw new Error('סוג הקדשה לא תקין');
    const dedicationText = dedicationType === 'ללא הקדשה' ? '' : text(body.dedicationText, 250, 1);
    for (const key of ['anonymous', 'publishName', 'publishDedication']) if (typeof body[key] !== 'boolean') throw new Error('אישור פרטיות לא תקין');
    return { campaignId: 'hanukkah', activityId, optionId: config.type === 'units' ? 'units' : optionId, amount, currency: 'ILS' as const, quantity, locationId: body.locationId || undefined, candleId: body.candleId || undefined, donor, dedicationType, dedicationText, anonymous: body.anonymous, publishName: !body.anonymous && body.publishName, publishDedication: !!dedicationText && body.publishDedication, requestOnly, description: `חנוכה תשפ״ז | ${activityId} | ${label}` };
}

// Replay uses the immutable transaction snapshot, never today's catalog. This also
// supports existing Intents created before pricingRevision was introduced.
export function validateCampaignDonationReplay(body: any, intent: any) {
    const config: CampaignDonationConfig = intent.optionId === 'units'
        ? {type: 'units', unitLabel: '', unitPrice: intent.amount / intent.quantity, plannedQuantity: 0, minQuantity: 1, initialQuantity: 1, quantityStep: 1, quickQuantities: []}
        : {type: 'options', initialOptionId: intent.optionId, options: [{id: intent.optionId, amount: intent.amount, label: '', kind: intent.requestOnly ? 'dedication' : 'participation', requiresCandle: !!intent.candleId}],
            ...(intent.optionId === 'custom' ? {customAmount: {min: 1}} : {}),
            ...(intent.locationId ? {locations: [{id: intent.locationId, label: '', candles: intent.candleId ? [{id: intent.candleId, label: ''}] : []}]} : {})};
    const data = validateCampaignDonation(body, {[intent.activityId]: config});
    data.description = intent.description;
    data.requestOnly = intent.requestOnly;
    return data;
}
