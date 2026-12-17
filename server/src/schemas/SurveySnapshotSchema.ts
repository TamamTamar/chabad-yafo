import { Schema } from "mongoose";
import type { SurveyChapter } from "../survey/types";

export interface SurveySnapshot {
    locale: string;
    direction: "rtl" | "ltr";
    title: string;
    introduction: string;
    completionMessage: string;
    allowSkipping: boolean;
    chapters: readonly SurveyChapter[];
}

const chapterSchema = new Schema<SurveyChapter>({
    id: { type: String, required: true },
    title: { type: String, required: true },
    // Preserve the discriminated question types, ordered option tuples and nested conditions.
    questions: { type: [Schema.Types.Mixed], required: true, default: undefined },
}, { _id: false, strict: "throw" });

export const surveySnapshotSchema = new Schema<SurveySnapshot>({
    locale: { type: String, required: true, trim: true },
    direction: { type: String, enum: ["rtl", "ltr"], required: true },
    title: { type: String, required: true },
    introduction: { type: String, default: "" },
    completionMessage: { type: String, default: "" },
    allowSkipping: { type: Boolean, required: true },
    chapters: { type: [chapterSchema], required: true, default: undefined },
}, { _id: false, strict: "throw" });

export const surveyAttemptIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const surveySlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
