import type { SelectionCondition, SurveyChapter, SurveyOption, SurveyQuestion } from "../../../../../server/src/survey/types";
import { surveyQuestionFields } from "../../../../../server/src/survey/validateSurveySubmission";

export const questionTypes = {
    "single-choice": "בחירה יחידה",
    "multiple-choice": "בחירה מרובה",
    "verbal-scale": "סולם מילולי",
    rating: "דירוג מספרי",
    text: "טקסט חופשי",
    ranking: "דירוג לפי סדר בחירה",
} as const;

export type EditorQuestionType = keyof typeof questionTypes;
export type QuestionForm = {
    type: EditorQuestionType;
    prompt: string;
    options: SurveyOption[];
    exclusive: string[];
    max: string;
    min: string;
    otherRating: string;
    visibility: "" | "hidden" | "archived";
    details: boolean;
    detailsLabel: string;
    detailsTrigger: string;
    condition?: SelectionCondition;
};

export function editorType(question: SurveyQuestion): EditorQuestionType {
    return question.type === "single-choice" && question.presentation === "scale" ? "verbal-scale" : question.type;
}

export function newOption(): SurveyOption { return [crypto.randomUUID(), ""]; }

export function questionForm(question?: SurveyQuestion): QuestionForm {
    const followUp = question && "followUp" in question ? question.followUp : undefined;
    return {
        type: question ? editorType(question) : "single-choice",
        prompt: question?.prompt ?? "",
        options: question && "options" in question ? [...question.options] : [newOption(), newOption()],
        exclusive: question && "exclusiveOptionIds" in question ? [...question.exclusiveOptionIds ?? []] : [],
        max: question?.type === "rating" ? String(question.max) :
            question && "maxSelections" in question && question.maxSelections !== undefined ? String(question.maxSelections) : "",
        min: question?.type === "rating" ? String(question.min) : "1",
        otherRating: question?.type === "rating" ? question.extraOption[1] : "לא יודע",
        visibility: question?.visibility ?? "",
        details: followUp?.type === "text" && !followUp.visibility,
        detailsLabel: followUp?.type === "text" ? followUp.prompt : "פירוט",
        detailsTrigger: "",
        condition: question?.visibleWhen,
    };
}

export function fromQuestionForm(form: QuestionForm, current?: SurveyQuestion): SurveyQuestion {
    const base = {
        id: current?.id ?? crypto.randomUUID(), prompt: form.prompt.trim(),
        ...(form.condition ? { visibleWhen: form.condition } : {}),
        ...(form.visibility ? { visibility: form.visibility } : {}),
    };
    if (form.type === "text") return { ...base, type: "text" };
    if (form.type === "rating") return {
        ...base, type: "rating", min: Number(form.min), max: Number(form.max),
        extraOption: [current?.type === "rating" ? current.extraOption[0] : "unknown", form.otherRating.trim()],
    };
    const existing = current && "followUp" in current ? current.followUp : undefined;
    let followUp = existing;
    if (existing?.type === "text") {
        const { visibility, ...field } = existing;
        followUp = { ...field, prompt: form.detailsLabel.trim(), ...(form.details ? {} : { visibility: visibility ?? "hidden" }) };
    } else if (!existing && form.details) {
        followUp = {
            id: crypto.randomUUID(), type: "text", prompt: form.detailsLabel.trim(),
            ...(form.detailsTrigger ? { visibleWhen: { questionId: base.id, includesOption: form.detailsTrigger } } : {}),
        };
    }
    const choice = {
        ...base, options: form.options.map(([id, label]) => [id, label.trim()] as const),
        ...(form.exclusive.length ? { exclusiveOptionIds: form.exclusive } : {}),
        ...(followUp ? { followUp } : {}),
    };
    if (form.type === "ranking") return { ...choice, type: "ranking", maxSelections: Number(form.max) };
    if (form.type === "multiple-choice") return {
        ...choice, type: "multiple-choice", ...(form.max === "" ? {} : { maxSelections: Number(form.max) }),
    };
    return { ...choice, type: "single-choice", ...(form.type === "verbal-scale" ? { presentation: "scale" } : {}) };
}

export function duplicateQuestion(original: SurveyQuestion): SurveyQuestion {
    const ids = new Map<string, string>();
    for (let current: SurveyQuestion | undefined = original; current; current = "followUp" in current ? current.followUp : undefined) {
        ids.set(current.id, crypto.randomUUID());
    }
    function remap(rule: SelectionCondition): SelectionCondition {
        if ("all" in rule) return { all: rule.all.map(remap) };
        if ("any" in rule) return { any: rule.any.map(remap) };
        return { ...rule, questionId: ids.get(rule.questionId) ?? rule.questionId };
    }
    function copy(question: SurveyQuestion): SurveyQuestion {
        const base = { ...question, id: ids.get(question.id)!, ...(question.visibleWhen ? { visibleWhen: remap(question.visibleWhen) } : {}) };
        return "followUp" in base && base.followUp ? { ...base, followUp: copy(base.followUp) } : base;
    }
    return { ...copy(original), prompt: `${original.prompt} (עותק)` };
}

export function moved<T>(items: readonly T[], from: number, to: number): T[] {
    if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return [...items];
    const result = [...items];
    result.splice(to, 0, result.splice(from, 1)[0]);
    return result;
}

export type ConditionSource = { id: string; prompt: string; options: readonly SurveyOption[] };

export function precedingConditionSources(
    chapters: readonly SurveyChapter[], chapterId: string, currentId?: string,
): ConditionSource[] {
    const sources: ConditionSource[] = [];
    for (const chapter of chapters) {
        for (const question of chapter.questions) {
            let hidden = false;
            for (const field of surveyQuestionFields(question)) {
                if (field.id === currentId) return sources;
                hidden ||= Boolean(field.visibility);
                if (hidden || field.type === "text") continue;
                const options: readonly SurveyOption[] = "options" in field ? field.options : [
                    ...Array.from({ length: field.max - field.min + 1 }, (_, index) => {
                        const score = String(field.min + index);
                        return [score, score] as const;
                    }),
                    field.extraOption,
                ];
                if (options.length) sources.push({ id: field.id, prompt: field.prompt, options });
            }
        }
        if (chapter.id === chapterId) return sources;
    }
    return sources;
}
