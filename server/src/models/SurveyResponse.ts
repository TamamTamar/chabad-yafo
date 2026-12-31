import { attachNotificationSchema } from '../services/adminNotifications/registry';
import mongoose from "mongoose";
import type { SurveyAnswer } from "../survey/resolveSurveyRoute";
import { surveyAttemptIdPattern } from "../schemas/SurveySnapshotSchema";

const answerStates = ["answered", "skipped", "not_shown"] as const;

interface ResponseItem {
    questionId: string;
    state: typeof answerStates[number];
    value?: SurveyAnswer;
}

function isAnswer(value: unknown): value is SurveyAnswer {
    if (typeof value === "number") return Number.isFinite(value);
    if (typeof value === "string") return value.trim().length > 0;
    return Array.isArray(value) && value.length > 0 &&
        value.every(option => typeof option === "string" && option.trim().length > 0);
}

const responseItemSchema = new mongoose.Schema<ResponseItem>({
    questionId: { type: String, required: true },
    state: { type: String, enum: answerStates, required: true },
    value: { type: mongoose.Schema.Types.Mixed },
}, { _id: false, strict: "throw" });

responseItemSchema.pre("validate", function () {
    const valid = this.state === "answered" ? isAnswer(this.value) : this.value === undefined;
    if (!valid) this.invalidate("value", "Only answered questions must contain an answer value");
});

const surveyResponseSchema = new mongoose.Schema({
    surveyId: { type: mongoose.Schema.Types.ObjectId, ref: "Survey", required: true, immutable: true },
    versionId: { type: mongoose.Schema.Types.ObjectId, ref: "SurveyVersion", required: true, immutable: true },
    attemptId: { type: String, required: true, match: surveyAttemptIdPattern, immutable: true },
    channelId: { type: mongoose.Schema.Types.ObjectId, ref: "SurveyChannel", immutable: true },
    locale: { type: String, required: true, trim: true, immutable: true },
    completedAt: { type: Date, required: true, immutable: true },
    items: {
        type: [responseItemSchema],
        required: true,
        default: undefined,
        validate: (items: ResponseItem[]) =>
            items.length > 0 && new Set(items.map(item => item.questionId)).size === items.length,
    },
}, { strict: "throw", autoCreate: false, autoIndex: false });

surveyResponseSchema.index({ surveyId: 1, attemptId: 1 }, { unique: true });
surveyResponseSchema.index({ versionId: 1, completedAt: -1 });
surveyResponseSchema.index({ versionId: 1, channelId: 1, completedAt: -1 });

attachNotificationSchema(surveyResponseSchema, false);
export const SurveyResponse = mongoose.model("SurveyResponse", surveyResponseSchema);
