import type { Request, Response } from "express";
import { Campaign, campaignSlugPattern } from "../models/Campaign";
import { CampaignItem } from "../models/CampaignItem";
import { logger } from "../utils/logger";

export async function getPublicCampaign(req: Request<{ slug: string }>, res: Response) {
    res.set("Cache-Control", "no-store");
    const { slug } = req.params;

    try {
        const campaign = campaignSlugPattern.test(slug)
            ? await Campaign.findOne({ slug, status: "active" })
                .select("title slug description coverImage startDate endDate fundraisingGoal showProgress")
                .lean()
            : null;

        if (!campaign) {
            return res.status(404).json({ success: false, message: "Campaign not found" });
        }

        const items = await CampaignItem.find({ campaignId: campaign._id, status: "active" })
            .select("title description image category location eventDate donationType suggestedAmounts")
            .sort({ sortOrder: 1, _id: 1 })
            .lean();

        const { _id, ...publicCampaign } = campaign;
        return res.json({ success: true, data: { campaign: publicCampaign, items } });
    } catch (error) {
        logger.error("Failed to get public campaign", error);
        return res.status(500).json({ success: false, message: "Failed to get campaign" });
    }
}
