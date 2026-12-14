import {hanukkahContent} from './hanukkahConfig';
import type {ActivitiesCampaignData} from '../Campaign/types';
import type {HanukkahFinance} from '../../services/hanukkahFinanceService';
export function toHanukkahPage(finance: HanukkahFinance): ActivitiesCampaignData {
    if (!Number.isSafeInteger(finance.revision) || hanukkahContent.items.some(item => !Object.hasOwn(finance.choices, item._id))) throw new Error('הגדרות חנוכה אינן מוכנות');
    return {...hanukkahContent, items: hanukkahContent.items.map(item => {
        const original = finance.choices[item._id];
        const options = original.type === 'options' ? original.options.filter(o => o.enabled !== false) : [];
        const available = original.enabled !== false && (original.type === 'units' || options.length > 0 || !!original.customAmount);
        const donation = original.type === 'options' ? {...original, options, initialOptionId: options.some(o => o.id === original.initialOptionId) ? original.initialOptionId : options[0]?.id ?? 'custom'} : original;
        return {...item, available, donation, ...(item.lightingLocations && original.type === 'options' ? {lightingLocations: item.lightingLocations.map(location => ({...location, schedule: original.locations?.find(l => l.id === location.id)?.candles.map(c => c.label) ?? []}))} : {})};
    })};
}
