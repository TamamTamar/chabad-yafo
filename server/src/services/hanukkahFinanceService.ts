import {CampaignFinancialSettings} from '../models/CampaignFinancialSettings';
import {hanukkahDonationMetadata, type CampaignDonationConfig} from '../config/hanukkahDonations';
export class FinancialSettingsUnavailable extends Error {}
const positiveInteger = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= 1000000;
const validMoney = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 1 && value <= 100000 && Math.abs(value * 100 - Math.round(value * 100)) < 0.000001;
const optionalCount = (value: unknown) => value === undefined || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 1000000);
const uniqueIds = (rows: any[], key: string, expected: string[]) => Array.isArray(rows) && rows.length === expected.length && new Set(rows.map(row => row[key])).size === expected.length && rows.every(row => expected.includes(row[key]));
const requireValid = (condition: unknown) => {if (!condition) throw new FinancialSettingsUnavailable('הגדרות חנוכה חסרות או לא תקינות');};
export function buildFinancialCatalog(settings: any) {
    requireValid(settings && settings._id === 'hanukkah' && settings.version === 1 && Number.isSafeInteger(settings.revision) && settings.revision >= 0 && (settings.fundraisingGoal === undefined || (Number.isFinite(settings.fundraisingGoal) && settings.fundraisingGoal >= 0)));
    requireValid(uniqueIds(settings.activities, 'activityId', Object.keys(hanukkahDonationMetadata)));
    const choices: Record<string, CampaignDonationConfig> = {};
    for (const a of settings.activities) {
        const metadata = hanukkahDonationMetadata[a.activityId];
        requireValid(metadata && a.kind === metadata.type && typeof a.enabled === 'boolean' && optionalCount(a.plannedQuantity) && optionalCount(a.totalSlots));
        requireValid(a.fundraisingGoal === undefined || (Number.isFinite(a.fundraisingGoal) && a.fundraisingGoal >= 0));
        if (metadata.type === 'units') {
            requireValid(validMoney(a.unitPrice) && positiveInteger(a.minQuantity) && positiveInteger(a.initialQuantity) && a.initialQuantity >= a.minQuantity && positiveInteger(a.quantityStep) && (a.initialQuantity - a.minQuantity) % a.quantityStep === 0 && a.plannedQuantity !== undefined);
            requireValid(Array.isArray(a.quickQuantities) && a.quickQuantities.every((n: number) => positiveInteger(n) && n >= a.minQuantity && (n - a.minQuantity) % a.quantityStep === 0));
            choices[a.activityId] = {type: 'units', unitLabel: metadata.unitLabel, enabled: a.enabled && a.totalSlots !== 0, unitPrice: a.unitPrice, plannedQuantity: a.plannedQuantity, minQuantity: a.minQuantity, initialQuantity: a.initialQuantity, quantityStep: a.quantityStep, quickQuantities: a.quickQuantities};
        } else {
            requireValid(uniqueIds(a.options, 'optionId', metadata.options.map(o => o.id)) && metadata.options.some(o => o.id === a.initialOptionId));
            requireValid(a.customAmount && typeof a.customAmount.enabled === 'boolean' && validMoney(a.customAmount.min));
            const options = metadata.options.map(option => {
                const value = a.options.find((o: any) => o.optionId === option.id);
                requireValid(validMoney(value.amount) && typeof value.enabled === 'boolean' && optionalCount(value.totalSlots));
                return {...option, amount: value.amount, enabled: value.enabled && value.totalSlots !== 0, ...(value.totalSlots === undefined ? {} : {totalSlots: value.totalSlots})};
            });
            const locations = metadata.locations?.map(location => {
                requireValid(uniqueIds(a.locations, 'locationId', metadata.locations!.map(l => l.id)));
                const stored = a.locations.find((l: any) => l.locationId === location.id);
                requireValid(Array.isArray(stored.candles) && new Set(stored.candles.map((c: any) => c.id)).size === stored.candles.length);
                const candles = stored.candles.flatMap((c: any) => {
                    requireValid(typeof c.id === 'string' && c.id.length > 0 && c.id.length <= 100 && typeof c.enabled === 'boolean' && Number.isFinite(new Date(c.startsAt).getTime()) && (c.candleNumber === undefined || (Number.isInteger(c.candleNumber) && c.candleNumber >= 1 && c.candleNumber <= 8)));
                    return c.enabled ? [{id: c.id, label: new Intl.DateTimeFormat('he-IL', {weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem'}).format(new Date(c.startsAt))}] : [];
                });
                return {...location, candles};
            });
            choices[a.activityId] = {type: 'options', enabled: a.enabled && a.totalSlots !== 0, initialOptionId: a.initialOptionId, options,
                ...(a.plannedQuantity === undefined ? {} : {plannedQuantity: a.plannedQuantity}), ...(a.customAmount.enabled ? {customAmount: {min: a.customAmount.min}} : {}),
                ...(locations ? {locations} : {}), ...(metadata.amountGroups ? {amountGroups: metadata.amountGroups} : {})};
        }
    }
    return {revision: settings.revision, fundraisingGoal: settings.fundraisingGoal, choices, activities: settings.activities};
}
export async function getHanukkahFinance() {
    const settings = await CampaignFinancialSettings.findById('hanukkah').lean();
    if (!settings) throw new FinancialSettingsUnavailable('טרם הוגדרו הנתונים הכספיים של חנוכה');
    try {return buildFinancialCatalog(settings);} catch {throw new FinancialSettingsUnavailable('הגדרות חנוכה אינן תקינות');}
}
