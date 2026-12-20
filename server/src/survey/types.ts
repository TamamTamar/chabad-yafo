export type SurveyOption = readonly [id: string, label: string];

export type SelectionCondition =
    | { readonly questionId: string; readonly includesOption: string; readonly operator?: "not-selected" }
    | { readonly all: readonly SelectionCondition[] }
    | { readonly any: readonly SelectionCondition[] };

type QuestionBase = {
    readonly id: string;
    readonly prompt: string;
    readonly visibleWhen?: SelectionCondition;
    readonly visibility?: "hidden" | "archived";
};

type ChoiceQuestion = QuestionBase & {
    readonly options: readonly SurveyOption[];
    readonly exclusiveOptionIds?: readonly string[];
    readonly followUp?: SurveyQuestion;
};

export type SurveyQuestion =
    | (ChoiceQuestion & { readonly type: "single-choice"; readonly presentation?: "scale" })
    | (ChoiceQuestion & { readonly type: "multiple-choice"; readonly maxSelections?: number })
    | (ChoiceQuestion & { readonly type: "ranking"; readonly maxSelections: number })
    | (QuestionBase & {
        readonly type: "rating";
        readonly min: number;
        readonly max: number;
        readonly extraOption: SurveyOption;
    })
    | (QuestionBase & { readonly type: "text" });

export type SurveyChapter = {
    readonly id: string;
    readonly title: string;
    readonly questions: readonly SurveyQuestion[];
};

export interface SurveySnapshot {
    locale: string;
    direction: "rtl" | "ltr";
    title: string;
    introduction: string;
    completionMessage: string;
    allowSkipping: boolean;
    chapters: readonly SurveyChapter[];
}
