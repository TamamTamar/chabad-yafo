import mongoose from "mongoose";
import { surveyAttemptIdPattern } from "../schemas/SurveySnapshotSchema";

const surveyAttemptSchema = new mongoose.Schema({
    surveyId: { type: mongoose.Schema.Types.ObjectId, ref: "Survey", required: true, immutable: true },
    versionId: { type: mongoose.Schema.Types.ObjectId, ref: "SurveyVersion", required: true, immutable: true },
    attemptId: { type: String, required: true, match: surveyAttemptIdPattern, immutable: true },
    channelId: { type: mongoose.Schema.Types.ObjectId, ref: "SurveyChannel", immutable: true },
    openedOnly: Boolean,
    lastChapterId: String,
    openedAt: { type: Date, immutable: true },
    startedAt: { type: Date, immutable: true },
    lastActivityAt: { type: Date, required: true },
}, { strict: "throw", autoCreate: false, autoIndex: false });

surveyAttemptSchema.index({ surveyId: 1, attemptId: 1 }, { unique: true });
surveyAttemptSchema.index({ versionId: 1, channelId: 1, lastChapterId: 1 });

export const SurveyAttempt = mongoose.model("SurveyAttempt", surveyAttemptSchema);
