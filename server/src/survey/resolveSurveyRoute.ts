import type { SelectionCondition, SurveyChapter, SurveyQuestion } from "./types";

export type SurveyAnswer = string | number | readonly string[];
export type SurveyAnswers = Readonly<Partial<Record<string, SurveyAnswer>>>;

type RouteChapter = {
    readonly id: string;
    readonly title: string;
    readonly step: number;
    readonly questionIds: readonly string[];
};

export type SurveyRoute = {
    readonly chapters: readonly RouteChapter[];
    readonly answers: SurveyAnswers;
    readonly progress: {
        readonly totalSteps: number;
        readonly totalQuestions: number;
        readonly answeredQuestions: number;
    };
};

type Field = {
    readonly question: SurveyQuestion;
    readonly parentId?: string;
};

function matches(condition: SelectionCondition, resolveAnswer: (id: string) => SurveyAnswer | undefined): boolean {
    if ("all" in condition) {
        return condition.all.every(child => matches(child, resolveAnswer));
    }
    if ("any" in condition) {
        return condition.any.some(child => matches(child, resolveAnswer));
    }
    const answer = resolveAnswer(condition.questionId);
    if (answer === undefined || answer === "" || (typeof answer === "object" && answer.length === 0)) return false;
    const selected = typeof answer === "object" ? answer.includes(condition.includesOption)
        : String(answer) === condition.includesOption;
    return condition.operator === "not-selected" ? !selected : selected;
}

export function* surveyConditionSelections(condition: SelectionCondition): Iterable<Extract<SelectionCondition, { questionId: string }>> {
    if ("questionId" in condition) {
        yield condition;
        return;
    }
    for (const child of "all" in condition ? condition.all : condition.any) {
        yield* surveyConditionSelections(child);
    }
}

function isAnswered(answer: SurveyAnswer | undefined): answer is SurveyAnswer {
    if (typeof answer === "string") return answer.trim().length > 0;
    if (typeof answer === "number") return Number.isFinite(answer);
    return answer !== undefined && answer.length > 0;
}

/**
 * Resolve from the full draft after every edit. Store the returned answers so
 * values removed from the route cannot reappear when a field becomes visible again.
 */
export function resolveSurveyRoute(chapters: readonly SurveyChapter[], draft: SurveyAnswers): SurveyRoute {
    const fields = new Map<string, Field>();

    function register(question: SurveyQuestion, parentId?: string): string[] {
        if (fields.has(question.id)) throw new Error(`Duplicate survey question ID: ${question.id}`);
        fields.set(question.id, { question, parentId });
        const followUp = "followUp" in question ? question.followUp : undefined;
        return followUp ? [question.id, ...register(followUp, question.id)] : [question.id];
    }

    const indexedChapters = chapters.map(chapter => ({
        id: chapter.id,
        title: chapter.title,
        questionIds: chapter.questions.flatMap(question => register(question)),
    }));

    const visible = new Map<string, boolean>();
    const visiting = new Set<string>();

    function isVisible(id: string): boolean {
        const resolved = visible.get(id);
        if (resolved !== undefined) return resolved;
        if (visiting.has(id)) throw new Error(`Circular survey question dependency: ${id}`);

        const field = fields.get(id);
        if (!field) throw new Error(`Unknown survey question dependency: ${id}`);

        visiting.add(id);
        const parentVisible = field.parentId === undefined || isVisible(field.parentId);
        const condition = field.question.visibleWhen;

        // Validate every reference, including branches a respondent would short-circuit.
        if (condition) {
            for (const reference of surveyConditionSelections(condition)) isVisible(reference.questionId);
        }

        const result = !field.question.visibility && parentVisible && (!condition || matches(condition, reference => (
            visible.get(reference) ? draftAnswer(reference) : undefined
        )));
        visiting.delete(id);
        visible.set(id, result);
        return result;
    }

    function draftAnswer(id: string): SurveyAnswer | undefined {
        return Object.prototype.hasOwnProperty.call(draft, id) ? draft[id] : undefined;
    }

    const routeChapters: RouteChapter[] = [];
    const answers: [string, SurveyAnswer][] = [];
    let totalQuestions = 0;
    for (const chapter of indexedChapters) {
        const questionIds = chapter.questionIds.filter(isVisible);
        if (questionIds.length === 0) continue;

        routeChapters.push({ ...chapter, questionIds, step: routeChapters.length + 1 });
        totalQuestions += questionIds.length;
        for (const id of questionIds) {
            const answer = draftAnswer(id);
            if (isAnswered(answer)) answers.push([id, answer]);
        }
    }

    return {
        chapters: routeChapters,
        answers: Object.fromEntries(answers),
        progress: {
            totalSteps: routeChapters.length,
            totalQuestions,
            answeredQuestions: answers.length,
        },
    };
}
