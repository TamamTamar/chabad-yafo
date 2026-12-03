import mongoose from "mongoose";
import { campaignStatuses } from "./Campaign";

export const donationTypes = ["exclusive", "shared", "units", "free"] as const;

const campaignItemSchema = new mongoose.Schema({
    campaignId: { type: mongoose.Schema.Types.ObjectId, ref: "Campaign", required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    image: { type: String, trim: true },
    category: { type: String, required: true, trim: true },
    location: { type: String, trim: true },
    eventDate: Date,
    donationType: { type: String, enum: donationTypes, required: true },
    suggestedAmounts: [{ type: Number, min: 0.01, validate: Number.isFinite }],
    fundraisingGoal: { type: Number, min: 0, validate: Number.isFinite },
    totalSlots: { type: Number, min: 0, validate: Number.isInteger },
    status: { type: String, enum: campaignStatuses, required: true, default: "draft" },
    sortOrder: { type: Number, required: true, default: 0, validate: Number.isInteger },
}, { timestamps: true });

campaignItemSchema.index({ campaignId: 1, status: 1, sortOrder: 1, _id: 1 });

export const CampaignItem = mongoose.model("CampaignItem", campaignItemSchema);
