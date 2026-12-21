import { resolveSurveyRoute, type SurveyAnswer, type SurveyAnswers } from "../../../../server/src/survey/resolveSurveyRoute";
import { isValidDraftAnswer, surveyQuestionFields } from "../../../../server/src/survey/validateSurveySubmission";
import { isPublicSurvey, isRecord, type PublicSurvey } from "../../services/surveyService";

export interface SurveyDraft {
    readonly attemptId: string;
    readonly chapterId: string;
    readonly answers: SurveyAnswers;
    readonly started: boolean;
}

const attemptIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function draftKey(slug: string, version: number) {
    return `survey-draft:${slug}:${version}`;
}

function currentDraftKey(slug: string) {
    return `survey-current-draft:${slug}`;
}

function readStoredDraft(slug: string, version: number) {
    const saved = window.localStorage.getItem(draftKey(slug, version));
    return saved === null ? null : JSON.parse(saved) as unknown;
}

function restoreDraft(survey: PublicSurvey, draft: unknown): SurveyDraft | undefined {
    if (!isRecord(draft) || typeof draft.attemptId !== "string" || !attemptIdPattern.test(draft.attemptId) ||
        !isRecord(draft.answers)) return undefined;

    const storedAnswers = draft.answers;
    const candidates: [string, SurveyAnswer][] = [];
    for (const chapter of survey.chapters) {
        for (const question of chapter.questions) {
            for (const field of surveyQuestionFields(question)) {
                if (!Object.prototype.hasOwnProperty.call(storedAnswers, field.id)) continue;
                const answer = storedAnswers[field.id];
                if (isValidDraftAnswer(field, answer)) candidates.push([field.id, answer]);
            }
        }
    }

    const route = resolveSurveyRoute(survey.chapters, Object.fromEntries(candidates));
    const chapter = route.chapters.find(item => item.id === draft.chapterId) ?? route.chapters[0];
    if (!chapter) return undefined;
    return {
        attemptId: draft.attemptId, chapterId: chapter.id, answers: route.answers,
        started: draft.started === true || candidates.length > 0 || chapter.id !== route.chapters[0]?.id,
    };
}

export function readSurveySession(activeSurvey: PublicSurvey): { survey: PublicSurvey; draft: SurveyDraft } {
    const { slug, version } = activeSurvey;
    try {
        const previousVersion = Number(window.localStorage.getItem(currentDraftKey(slug)));
        if (Number.isSafeInteger(previousVersion) && previousVersion > 0 && previousVersion < version) {
            const saved = readStoredDraft(slug, previousVersion);
            // A server-confirmed open survey can resume from its previously downloaded public snapshot.
            if (isRecord(saved) && isPublicSurvey(saved.survey) &&
                saved.survey.slug === slug && saved.survey.version === previousVersion) {
                const draft = restoreDraft(saved.survey, saved);
                if (draft) return { survey: saved.survey, draft };
            }
        }
    } catch {
        // A damaged historical draft must not block the active version.
    }

    try {
        const saved = readStoredDraft(slug, version);
        const draft = restoreDraft(activeSurvey, saved);
        if (draft) {
            const storedSurvey = isRecord(saved) ? saved.survey : undefined;
            const survey = isPublicSurvey(storedSurvey) && storedSurvey.slug === slug && storedSurvey.version === version
                ? { ...activeSurvey, channel: storedSurvey.channel }
                : activeSurvey;
            return { survey, draft };
        }
    } catch {
        // Corrupt JSON and inaccessible storage both allow a new attempt.
    }

    const route = resolveSurveyRoute(activeSurvey.chapters, {});
    return {
        survey: activeSurvey,
        draft: { attemptId: crypto.randomUUID(), chapterId: route.chapters[0]?.id ?? "", answers: {}, started: false },
    };
}

export function writeSurveyDraft(survey: PublicSurvey, draft: SurveyDraft): boolean {
    try {
        window.localStorage.setItem(draftKey(survey.slug, survey.version), JSON.stringify({ ...draft, survey }));
        window.localStorage.setItem(currentDraftKey(survey.slug), String(survey.version));
        return true;
    } catch {
        return false;
    }
}

export function clearSurveyDraft(survey: PublicSurvey, attemptId: string) {
    try {
        const saved = readStoredDraft(survey.slug, survey.version);
        if (!isRecord(saved) || saved.attemptId !== attemptId) return;
        window.localStorage.removeItem(draftKey(survey.slug, survey.version));
        const pointer = currentDraftKey(survey.slug);
        if (window.localStorage.getItem(pointer) === String(survey.version)) {
            window.localStorage.removeItem(pointer);
        }
    } catch {
        // A storage exception cannot undo a server-confirmed submission.
    }
}
