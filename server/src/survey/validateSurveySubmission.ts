import type { SurveySnapshot } from "../schemas/SurveySnapshotSchema";
import { resolveSurveyRoute, type SurveyAnswer } from "./resolveSurveyRoute";
import type { SurveyQuestion } from "./types";

export type SurveyResponseItem =
    | { questionId: string; state: "answered"; value: SurveyAnswer }
    | { questionId: string; state: "skipped" | "not_shown" };

const maxTextLength = 4000;
const invalid = Symbol("invalid survey answer");

function normalizeAnswer(question: SurveyQuestion, value: unknown): SurveyAnswer | undefined | typeof invalid {
    if (value == null) return undefined;

    switch (question.type) {
        case "text":
            if (typeof value !== "string" || value.length > maxTextLength) return invalid;
            return value.trim() || undefined;
        case "rating":
            if (value === question.extraOption[0]) return question.extraOption[0];
            return typeof value === "number" && Number.isInteger(value) && value >= question.min && value <= question.max
                ? value
                : invalid;
        case "single-choice":
            return typeof value === "string" && question.options.some(([id]) => id === value) ? value : invalid;
        case "multiple-choice":
        case "ranking": {
            const maxSelections = question.maxSelections ?? question.options.length;
            if (!Array.isArray(value) || value.length > maxSelections || new Set(value).size !== value.length) return invalid;
            if (value.length === 0) return undefined;
            const options = new Set(question.options.map(([id]) => id));
            if (!value.every((id): id is string => typeof id === "string" && options.has(id))) return invalid;
            if (value.length > 1 && value.some(id => question.exclusiveOptionIds?.includes(id))) return invalid;
            return value;
        }
    }
}

export function isValidDraftAnswer(question: SurveyQuestion, value: unknown): value is SurveyAnswer {
    // Drafts preserve text as typed. The server trims and limits it at submission.
    if (question.type === "text") return typeof value === "string";
    const answer = normalizeAnswer(question, value);
    return answer !== invalid && answer !== undefined;
}

export function* surveyQuestionFields(question: SurveyQuestion): Iterable<SurveyQuestion> {
    yield question;
    if ("followUp" in question && question.followUp) yield* surveyQuestionFields(question.followUp);
}

export function validateSurveySubmission(snapshot: Pick<SurveySnapshot, "chapters" | "allowSkipping">, raw: Record<string, unknown>) {
    const questions = snapshot.chapters.flatMap(chapter => chapter.questions.flatMap(question => [...surveyQuestionFields(question)]));
    const questionIds = new Set(questions.map(question => question.id));
    if (Object.keys(raw).some(id => !questionIds.has(id))) return { valid: false } as const;

    const invalidIds = new Set<string>();
    const candidates: [string, SurveyAnswer][] = [];
    for (const question of questions) {
        if (!Object.prototype.hasOwnProperty.call(raw, question.id)) continue;
        const answer = normalizeAnswer(question, raw[question.id]);
        if (answer === invalid) invalidIds.add(question.id);
        else if (answer !== undefined) candidates.push([question.id, answer]);
    }

    const route = resolveSurveyRoute(snapshot.chapters, Object.fromEntries(candidates));
    const visible = new Set(route.chapters.flatMap(chapter => chapter.questionIds));
    const invalidQuestionIds = [...visible].filter(id => invalidIds.has(id) ||
        (!snapshot.allowSkipping && !Object.prototype.hasOwnProperty.call(route.answers, id)));
    if (invalidQuestionIds.length) return { valid: false, invalidQuestionIds } as const;

    const items = questions.map<SurveyResponseItem>(({ id: questionId }) => {
        if (!visible.has(questionId)) return { questionId, state: "not_shown" };
        if (!Object.prototype.hasOwnProperty.call(route.answers, questionId)) return { questionId, state: "skipped" };
        return { questionId, state: "answered", value: route.answers[questionId]! };
    });

    return { valid: true, items } as const;
}
