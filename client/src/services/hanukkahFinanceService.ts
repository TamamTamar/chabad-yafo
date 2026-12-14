import http from './http';
import type {CampaignDonationConfig} from '../pages/Campaign/types';
export type HanukkahFinance = {
    revision: number;
    fundraisingGoal?: number;
    choices: Record<string, CampaignDonationConfig>;
    activities: Array<{activityId: string; enabled: boolean; kind: 'options' | 'units'; plannedQuantity?: number; totalSlots?: number; fundraisingGoal?: number}>;
};
export async function getHanukkahFinance(signal: AbortSignal) {
    const {data} = await http.get<HanukkahFinance>('/campaigns/hanukkah/settings', {signal});
    return data;
}
