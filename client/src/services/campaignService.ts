import http from "./http";

export type DonationType = "exclusive" | "shared" | "units" | "free";

export interface PublicCampaignItem {
    _id: string;
    title: string;
    description: string;
    image?: string;
    category: string;
    location?: string;
    eventDate?: string;
    donationType: DonationType;
    suggestedAmounts: number[];
}

export interface PublicCampaignResponse {
    campaign: {
        title: string;
        slug: string;
        description: string;
        coverImage: string;
        startDate?: string;
        endDate?: string;
        fundraisingGoal?: number;
        showProgress: boolean;
    };
    items: PublicCampaignItem[];
}

export async function getPublicCampaign(slug: string, signal: AbortSignal) {
    const { data } = await http.get<{ data: PublicCampaignResponse }>(
        `/campaigns/${encodeURIComponent(slug)}`, { signal }
    );
    return data.data;
}
