import { isAxiosError } from "axios";
import http from "./http";
import type { SurveyChapter } from "../../../server/src/survey/types";
import type { PublicSurvey } from "./surveyService";

export type SurveyStatus = "draft" | "active" | "closed";
export type SurveySummary = {
    id: string; name: string; slug: string; status: SurveyStatus;
    activeVersion: number | null; updatedAt: string;
    chapters: number; questions: number; responses: number;
};
export type SurveySettings = {
    name: string; slug: string; title: string; introduction: string; completionMessage: string;
};
type SurveyDetails = SurveySettings & { id: string; addressLocked: boolean; preview: PublicSurvey | null; chapters: SurveyChapter[]; revision: string; activeVersion: number | null; hasUnpublishedChanges: boolean };
const endpoint = "/admin/surveys";

export async function listSurveys(signal?: AbortSignal) {
    return (await http.get<{ data: SurveySummary[] }>(endpoint, { signal })).data.data;
}
export async function getSurveyDetails(id: string, signal?: AbortSignal) {
    return (await http.get<{ data: SurveyDetails }>(`${endpoint}/${id}`, { signal })).data.data;
}
export async function saveSurveySettings(fields: SurveySettings, id?: string) {
    if (id) await http.patch(`${endpoint}/${id}`, fields);
    else await http.post(endpoint, fields);
}
export async function setSurveyStatus(id: string, status: Exclude<SurveyStatus, "draft">) {
    await http.patch(`${endpoint}/${id}/status`, { status });
}
export function surveyAdminError(error: unknown, fallback: string) {
    const message = isAxiosError(error) ? error.response?.data?.message : undefined;
    return typeof message === "string" ? message : fallback;
}

export async function saveSurveyChapters(id: string, chapters: readonly SurveyChapter[], revision: string) {
    return (await http.put<{ data: { chapters: SurveyChapter[]; revision: string; hasUnpublishedChanges: boolean } }>(
        `${endpoint}/${id}/chapters`, { chapters, revision },
    )).data.data;
}

export async function publishSurvey(id: string, revision: string) {
    return (await http.post<{ data: {
        version: number; revision: string; chapters: SurveyChapter[]; hasUnpublishedChanges: boolean;
    } }>(`${endpoint}/${id}/publish`, { revision })).data.data;
}

export type SurveyResponseFilters = { from: string; to: string; version: string; channel: string };
type SubmissionMeta = { completedAt: string; version: number | null; channel: string | null };
export type SurveySubmissionList = {
    name: string; total: number; filtered: number; page: number; pageCount: number;
    versions: number[]; channels: { id: string; label: string }[];
    submissions: (SubmissionMeta & { id: string })[];
};
export type SurveySubmission = SubmissionMeta & {
    chapters: { id: string; title: string; questions: {
        id: string; prompt: string; state: "answered" | "skipped" | "not_shown" | "not_recorded";
        ranked: boolean; answers: string[];
    }[] }[];
};

export async function listSurveySubmissions(id: string, filters: SurveyResponseFilters, page: number, signal: AbortSignal) {
    return (await http.get<{ data: SurveySubmissionList }>(`${endpoint}/${id}/responses`, {
        params: { ...filters, page }, signal,
    })).data.data;
}

export async function getSurveySubmission(id: string, responseId: string, signal: AbortSignal) {
    return (await http.get<{ data: SurveySubmission }>(`${endpoint}/${id}/responses/${responseId}`, { signal })).data.data;
}

export type SurveyDistribution = {
    id: string; prompt: string; type: "single-choice" | "multiple-choice" | "ranking" | "rating" | "text";
    answered: number; skipped: number; not_shown: number; not_recorded: number;
    options: { label: string; count: number; ranks: number[] }[];
    texts: string[]; textPage: number; textPageCount: number;
};

export type SurveyAnalysis = {
    name: string; total: number; filtered: number; version: number | null;
    versions: number[]; channels: { id: string; label: string }[];
    segments: { questionId: string; label: string; options: [string, string][] }[];
    chapters: { id: string; title: string; questions: { id: string; prompt: string }[] }[];
    overview: { label: string; distribution: SurveyDistribution }[];
    question: SurveyDistribution | null;
    trend: { date: string; count: number }[];
};

export type SurveyAnalysisRequest = SurveyResponseFilters & { segment: string[]; question: string; textPage: number };

export async function getSurveyAnalysis(id: string, params: SurveyAnalysisRequest, signal: AbortSignal) {
    return (await http.get<{ data: SurveyAnalysis }>(`${endpoint}/${id}/analysis`, {
        params, paramsSerializer: { indexes: null }, signal,
    })).data.data;
}

export async function exportSurveyResults(
    id: string,
    mode: "raw" | "summary",
    filters?: SurveyResponseFilters & { segment?: string[] },
    signal?: AbortSignal,
) {
    const response = await http.get<Blob>(`${endpoint}/${id}/analysis/export`, {
        params: { mode, ...filters }, paramsSerializer: { indexes: null }, responseType: "blob", signal,
    });
    return response.data;
}

export type SurveyDistributionSettings = {
    name: string; slug: string; published: boolean; measureAbandonment: boolean; inactivityHours: number;
    opened: number; started: number; complete: number; abandoned: number; inProgress: number; withoutChannel: number;
    channels: { code: string; name: string; submissions: number }[];
    breakdown: { version: number; chapters: { id: string; title: string; count: number }[] }[];
};

export async function getSurveyDistribution(id: string, signal: AbortSignal) {
    return (await http.get<{ data: SurveyDistributionSettings }>(`${endpoint}/${id}/distribution`, { signal })).data.data;
}

export async function addSurveyChannel(id: string, name: string, code: string) {
    await http.post(`${endpoint}/${id}/distribution/channels`, { name, code });
}

export async function setSurveyMeasurement(id: string, measureAbandonment: boolean) {
    await http.patch(`${endpoint}/${id}/distribution/settings`, { measureAbandonment });
}
