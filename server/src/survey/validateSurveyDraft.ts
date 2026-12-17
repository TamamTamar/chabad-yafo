import { surveyConditionSelections } from "./resolveSurveyRoute";
import { surveyQuestionFields } from "./validateSurveySubmission";
import type { SelectionCondition, SurveyChapter, SurveyOption, SurveyQuestion } from "./types";

const invalid = (message = "מבנה הטיוטה אינו תקין."): never => { throw new Error(message); };
const record = (value: unknown) => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return invalid();
    return value as Record<string, unknown>;
};
const list = (value: unknown, max: number): unknown[] =>
    Array.isArray(value) && value.length <= max ? value : invalid();
const id = (value: unknown) => typeof value === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(value) ? value : invalid();
const text = (value: unknown, max: number) =>
    typeof value === "string" && value.trim() && value.length <= max ? value.trim() : invalid();
const integer = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) ? value : invalid();

function option(value: unknown): SurveyOption {
    const tuple = list(value, 2);
    return [id(tuple[0]), text(tuple[1], 240)];
}

function condition(value: unknown, depth = 0): SelectionCondition {
    if (depth >= 12) return invalid();
    const item = record(value);
    if ("all" in item || "any" in item) {
        if ("all" in item && "any" in item) return invalid();
        const key = "all" in item ? "all" : "any";
        const children = list(item[key], 50).map(child => condition(child, depth + 1));
        if (!children.length) return invalid("קבוצת תנאים צריכה לכלול לפחות תנאי אחד.");
        return key === "all" ? { all: children } : { any: children };
    }
    if (item.operator !== undefined && item.operator !== "not-selected") return invalid();
    const includesOption = item.includesOption;
    if (typeof includesOption !== "string" || !/^-?[a-zA-Z0-9_-]{1,80}$/.test(includesOption)) return invalid();
    return {
        questionId: id(item.questionId), includesOption,
        ...(item.operator ? { operator: item.operator } : {}),
    };
}

function question(value: unknown, depth = 0): SurveyQuestion {
    if (depth >= 6) return invalid();
    const item = record(value);
    const base: Pick<SurveyQuestion, "id" | "prompt" | "visibleWhen" | "visibility"> = {
        id: id(item.id), prompt: text(item.prompt, 2000),
        ...(item.visibleWhen === undefined ? {} : { visibleWhen: condition(item.visibleWhen) }),
        ...(item.visibility === undefined ? {} : {
            visibility: item.visibility === "hidden" || item.visibility === "archived" ? item.visibility : invalid(),
        }),
    } as const;
    switch (item.type) {
        case "text":
            return { ...base, type: "text" };
        case "rating": {
            const min = integer(item.min);
            const max = integer(item.max);
            if (max < min || max - min >= 100) return invalid("יש להגדיר טווח דירוג תקין.");
            return { ...base, type: "rating", min, max, extraOption: option(item.extraOption) };
        }
        case "single-choice":
        case "multiple-choice":
        case "ranking": {
            const options = list(item.options, 100).map(option);
            const ids = new Set(options.map(([key]) => key));
            if (options.length < 2 || ids.size !== options.length) return invalid("נדרשות לפחות שתי אפשרויות עם מזהים ייחודיים.");
            const exclusive = item.exclusiveOptionIds === undefined ? [] : list(item.exclusiveOptionIds, 100).map(id);
            if (exclusive.some(key => !ids.has(key)) || new Set(exclusive).size !== exclusive.length) return invalid();
            const choice = {
                ...base, options,
                ...(exclusive.length ? { exclusiveOptionIds: exclusive } : {}),
                ...(item.followUp === undefined ? {} : { followUp: question(item.followUp, depth + 1) }),
            };
            if (item.type === "single-choice") {
                return { ...choice, type: "single-choice", ...(item.presentation === "scale" ? { presentation: "scale" } : {}) };
            }
            const limit = item.maxSelections === undefined && item.type === "multiple-choice" ? undefined : integer(item.maxSelections);
            if (limit !== undefined && (limit < 1 || limit > options.length)) return invalid("מגבלת הבחירות צריכה להיות בין 1 למספר האפשרויות.");
            return item.type === "ranking"
                ? { ...choice, type: "ranking", maxSelections: limit! }
                : { ...choice, type: "multiple-choice", ...(limit === undefined ? {} : { maxSelections: limit }) };
        }
        default:
            return invalid();
    }
}

function indexQuestions(chapters: readonly SurveyChapter[]) {
    const index = new Map<string, { question: SurveyQuestion; order: number; hidden: boolean }>();
    for (const chapter of chapters) {
        for (const root of chapter.questions) {
            let hidden = false;
            for (const field of surveyQuestionFields(root)) {
                if (index.has(field.id)) return invalid("מזהי השאלות צריכים להיות ייחודיים.");
                hidden ||= Boolean(field.visibility);
                index.set(field.id, { question: field, order: index.size, hidden });
            }
        }
    }
    return index;
}

export function validateSurveyDraft(raw: unknown, previous: readonly SurveyChapter[]): SurveyChapter[] {
    const chapters = list(raw, 150).map(value => {
        const entry = record(value);
        return { id: id(entry.id), title: text(entry.title, 240), questions: list(entry.questions, 300).map(item => question(item)) };
    });
    const chapterIds = new Set(chapters.map(chapter => chapter.id));
    if (chapterIds.size !== chapters.length || previous.some(chapter => !chapterIds.has(chapter.id))) {
        return invalid("יש לשמור על מזהי הפרקים הקיימים.");
    }
    const fields = indexQuestions(chapters);
    for (const [key, old] of indexQuestions(previous)) {
        const updated = fields.get(key)?.question;
        if (!updated) {
            return invalid("יש לשמור על מזהי השאלות. להסרה מהתצוגה השתמשו בהסתרה או בארכוב.");
        }
        if ("options" in old.question && "options" in updated) {
            const optionIds = new Set(updated.options.map(([key]) => key));
            if (old.question.options.some(([key]) => !optionIds.has(key))) return invalid("יש לשמור על מזהי האפשרויות הקיימים.");
        }
    }
    for (const { question: field, order, hidden } of fields.values()) {
        if (!field.visibleWhen) continue;
        for (const ref of surveyConditionSelections(field.visibleWhen)) {
            const target = fields.get(ref.questionId);
            const source = target?.question;
            const validOption = source && ("options" in source
                ? source.options.some(([key]) => key === ref.includesOption)
                : source.type === "rating" && (source.extraOption[0] === ref.includesOption ||
                    (String(Number(ref.includesOption)) === ref.includesOption && Number.isSafeInteger(Number(ref.includesOption)) &&
                        Number(ref.includesOption) >= source.min && Number(ref.includesOption) <= source.max)));
            if (!target || !validOption || target.order >= order || (!hidden && target.hidden)) {
                return invalid("השינוי מפר תנאי קיים. השאלה והאפשרות שאליהן התנאי מפנה צריכות להופיע לפני השאלה התלויה בהן.");
            }
        }
    }
    return chapters;
}
