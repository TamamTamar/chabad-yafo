import mongoose from "mongoose";

export const campaignStatuses = ["draft", "active", "archived"] as const;
export const campaignSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const campaignSchema = new mongoose.Schema({
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true, match: campaignSlugPattern },
    description: { type: String, required: true, trim: true },
    coverImage: { type: String, required: true, trim: true },
    startDate: Date,
    endDate: Date,
    fundraisingGoal: { type: Number, min: 0, validate: Number.isFinite },
    status: { type: String, enum: campaignStatuses, required: true, default: "draft" },
    showProgress: { type: Boolean, required: true, default: false },
}, { timestamps: true });

export const Campaign = mongoose.model("Campaign", campaignSchema);
