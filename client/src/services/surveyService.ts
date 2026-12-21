import { isAxiosError } from "axios";
import type { SurveySnapshot } from "../../../server/src/survey/types";
import { resolveSurveyRoute, type SurveyAnswers } from "../../../server/src/survey/resolveSurveyRoute";
import http from "./http";

export type PublicSurvey = SurveySnapshot & {
    readonly slug: string;
    readonly version: number;
    readonly channel: string | null;
    readonly measureAbandonment?: boolean;
};

export function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isOption(value: unknown) {
    return Array.isArray(value) && value.length === 2 && value.every(item => typeof item === "string");
}

function isCondition(value: unknown): boolean {
    if (!isRecord(value)) return false;
    if ("all" in value) return Array.isArray(value.all) && value.all.every(isCondition);
    if ("any" in value) return Array.isArray(value.any) && value.any.every(isCondition);
    return typeof value.questionId === "string" && typeof value.includesOption === "string" &&
        (value.operator === undefined || value.operator === "not-selected");
}

function isQuestion(value: unknown): boolean {
    if (!isRecord(value) || typeof value.id !== "string" || typeof value.prompt !== "string" ||
        (value.visibleWhen !== undefined && !isCondition(value.visibleWhen))) return false;

    switch (value.type) {
        case "text":
            return true;
        case "rating":
            return typeof value.min === "number" && typeof value.max === "number" &&
                Number.isSafeInteger(value.min) && Number.isSafeInteger(value.max) &&
                value.max >= value.min && value.max - value.min < 100 && isOption(value.extraOption);
        case "single-choice":
        case "multiple-choice":
        case "ranking":
            return Array.isArray(value.options) && value.options.every(isOption) &&
                (value.exclusiveOptionIds === undefined || (Array.isArray(value.exclusiveOptionIds) &&
                    value.exclusiveOptionIds.every(id => typeof id === "string"))) &&
                (value.followUp === undefined || isQuestion(value.followUp)) &&
                (value.type !== "ranking" || (typeof value.maxSelections === "number" &&
                    Number.isSafeInteger(value.maxSelections) && value.maxSelections >= 1));
        default:
            return false;
    }
}

export function isPublicSurvey(value: unknown): value is PublicSurvey {
    return isRecord(value) && typeof value.slug === "string" &&
        typeof value.version === "number" && Number.isSafeInteger(value.version) && value.version >= 1 &&
        (value.channel === null || typeof value.channel === "string") &&
        (value.measureAbandonment === undefined || typeof value.measureAbandonment === "boolean") && typeof value.title === "string" &&
        typeof value.locale === "string" && (value.direction === "rtl" || value.direction === "ltr") &&
        typeof value.introduction === "string" && typeof value.completionMessage === "string" &&
        typeof value.allowSkipping === "boolean" && Array.isArray(value.chapters) && value.chapters.length > 0 &&
        value.chapters.every(chapter => isRecord(chapter) && typeof chapter.id === "string" &&
            typeof chapter.title === "string" && Array.isArray(chapter.questions) && chapter.questions.every(isQuestion));
}

const publicRequest = { withCredentials: false, timeout: 15_000 };

export async function getPublicSurvey(slug: string, channel: string | null, signal: AbortSignal) {
    const { data } = await http.get<{ success: boolean; data?: unknown }>(`/surveys/${encodeURIComponent(slug)}`, {
        params: channel === null ? undefined : { channel },
        signal,
        ...publicRequest,
    });
    if (data?.success !== true || !isPublicSurvey(data.data) || data.data.slug !== slug) {
        throw new Error("Invalid survey response");
    }
    if (resolveSurveyRoute(data.data.chapters, {}).chapters.length === 0) {
        throw new Error("Survey has no visible chapters");
    }
    return data.data;
}

export async function submitPublicSurvey(survey: PublicSurvey, attemptId: string, answers: SurveyAnswers) {
    const { data } = await http.post<{ success: boolean; data?: { alreadySubmitted: boolean } }>(
        `/surveys/${encodeURIComponent(survey.slug)}/responses`,
        { version: survey.version, attemptId, answers },
        { params: survey.channel === null ? undefined : { channel: survey.channel }, ...publicRequest },
    );
    if (data?.success !== true || typeof data.data?.alreadySubmitted !== "boolean") {
        throw new Error("Missing survey submission confirmation");
    }
}

export function surveyHttpStatus(error: unknown) {
    return isAxiosError(error) ? error.response?.status : undefined;
}

export async function recordSurveyActivity(survey: PublicSurvey, attemptId: string, chapterId: string, started: boolean) {
    await http.post(`/surveys/${encodeURIComponent(survey.slug)}/activity`,
        { version: survey.version, attemptId, chapterId, started },
        { params: survey.channel === null ? undefined : { channel: survey.channel }, ...publicRequest });
}

export function surveyPublicUrl(slug: string, channel?: string) {
    const origin = import.meta.env.PROD && import.meta.env.VITE_SURVEY_PUBLIC_ORIGIN || window.location.origin;
    const url = new URL(`/surveys/${encodeURIComponent(slug)}`, origin);
    if (channel) url.searchParams.set("channel", channel);
    return url.href;
}
