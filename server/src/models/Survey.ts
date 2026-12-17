import mongoose from "mongoose";
import { surveySlugPattern, surveySnapshotSchema } from "../schemas/SurveySnapshotSchema";

const surveySchema = new mongoose.Schema({
    slug: { type: String, required: true, trim: true, match: surveySlugPattern },
    name: { type: String, required: true, trim: true },
    status: { type: String, enum: ["draft", "active", "closed"], required: true, default: "draft" },
    measureAbandonment: { type: Boolean, default: false },
    opensAt: Date,
    closesAt: Date,
    activeVersionId: { type: mongoose.Schema.Types.ObjectId, ref: "SurveyVersion" },
    draft: { type: surveySnapshotSchema },
}, { timestamps: true, strict: "throw", autoCreate: false, autoIndex: false });

surveySchema.index({ slug: 1 }, { unique: true });

export const Survey = mongoose.model("Survey", surveySchema);
