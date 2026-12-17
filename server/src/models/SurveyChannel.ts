import mongoose from "mongoose";
import { surveySlugPattern } from "../schemas/SurveySnapshotSchema";

const surveyChannelSchema = new mongoose.Schema({
    surveyId: { type: mongoose.Schema.Types.ObjectId, ref: "Survey", required: true, immutable: true },
    code: { type: String, required: true, trim: true, match: surveySlugPattern, immutable: true },
    name: { type: String, required: true, trim: true },
}, { timestamps: true, strict: "throw", autoCreate: false, autoIndex: false });

surveyChannelSchema.index({ surveyId: 1, code: 1 }, { unique: true });

export const SurveyChannel = mongoose.model("SurveyChannel", surveyChannelSchema);
