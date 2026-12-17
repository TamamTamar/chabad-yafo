import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import type { SurveyAnswer, SurveyAnswers } from "../../../../server/src/survey/resolveSurveyRoute";
import type { SurveyQuestion } from "../../../../server/src/survey/types";
import styles from "./SurveyPreview.module.scss";

type DisplayOption = readonly [id: string | number, label: string];

interface QuestionProps {
    question: SurveyQuestion;
    answers: SurveyAnswers;
    visibleQuestionIds: ReadonlySet<string>;
    onAnswer: (questionId: string, answer: SurveyAnswer) => void;
    optionIcons?: ReadonlyMap<string, LucideIcon>;
    nested?: boolean;
}

interface OptionGroupProps {
    question: Pick<SurveyQuestion, "id" | "prompt">;
    options: readonly DisplayOption[];
    answer: SurveyAnswer | undefined;
    onAnswer: (answer: SurveyAnswer) => void;
    nested: boolean;
    multiple?: boolean;
    scale?: boolean;
    ranking?: boolean;
    maxSelections?: number;
    exclusive?: readonly string[];
    optionIcons?: ReadonlyMap<string, LucideIcon>;
    children?: ReactNode;
}

const numericLabel = /^\d+(?:[–-]\d+|\+)?$/;

function SurveyOptionGroup({
    question, options, answer, onAnswer, nested, multiple = false, scale = false,
    ranking = false, maxSelections, exclusive = [], optionIcons, children,
}: OptionGroupProps) {
    const selected = typeof answer === "object" ? answer : [];
    const hintId = `${question.id}-hint`;
    const hint = ranking ? `אפשר לדרג עד ${maxSelections} תשובות לפי סדר הבחירה`
        : maxSelections !== undefined ? `אפשר לבחור עד ${maxSelections} תשובות`
            : multiple ? "אפשר לבחור כמה תשובות" : undefined;
    const columns = [3, 6].includes(options.length) ? styles.threeOptions : styles.options;
    const longestLabel = Math.max(0, ...options.map(([, label]) => label.length));
    const grid = [
        columns,
        longestLabel <= 18 && styles.compactOptions,
        longestLabel <= 22 && styles.mobileCompactOptions,
        scale && styles.scaleOptions,
    ].filter(Boolean).join(" ");

    return (
        <fieldset className={nested ? styles.followUp : styles.question} aria-describedby={hint ? hintId : undefined}>
            <legend className={nested ? styles.sublegend : styles.legend}>{question.prompt}</legend>
            {hint && <span className={styles.hint} id={hintId}>{hint}</span>}
            <div className={grid}>
                {options.map(([id, label], index) => {
                    const Icon = typeof id === "string" ? optionIcons?.get(id) : undefined;
                    const rank = typeof id === "string" ? selected.indexOf(id) + 1 : 0;
                    const checked = multiple ? rank > 0 : answer === id;
                    const rankId = ranking && checked ? `${question.id}-rank-${index}` : undefined;
                    return (
                        <label className={rankId ? `${styles.option} ${styles.rankedOption}` : styles.option} key={id}>
                            <input
                                className={styles.choice}
                                type={multiple ? "checkbox" : "radio"}
                                name={question.id}
                                value={id}
                                checked={checked}
                                disabled={maxSelections !== undefined && !checked &&
                                    selected.filter(item => !exclusive.includes(item)).length >= maxSelections && !exclusive.includes(String(id))}
                                aria-label={ranking ? label : undefined}
                                aria-describedby={rankId}
                                onChange={event => {
                                    if (!multiple) {
                                        onAnswer(id);
                                    } else if (typeof id === "string") {
                                        const updated = event.target.checked
                                            ? exclusive.includes(id) ? [id] : [...selected.filter(item => !exclusive.includes(item)), id]
                                            : selected.filter(item => item !== id);
                                        onAnswer(updated);
                                    }
                                }}
                            />
                            {Icon && <Icon className={styles.optionIcon} size={17} aria-hidden="true" />}
                            <bdi dir={numericLabel.test(label) ? "ltr" : undefined}>{label}</bdi>
                            {rankId && (
                                <>
                                    <span className={styles.rank} aria-hidden="true">{rank}</span>
                                    <span className={styles.visuallyHidden} id={rankId}>דירוג {rank}</span>
                                </>
                            )}
                        </label>
                    );
                })}
            </div>
            {children}
        </fieldset>
    );
}

function SurveyTextField({ question, answer, onAnswer, nested }: Pick<OptionGroupProps, "question" | "answer" | "onAnswer" | "nested">) {
    const value = typeof answer === "string" ? answer : "";
    const hintId = `${question.id}-privacy-hint`;
    return (
        <div className={nested ? styles.followUp : styles.question}>
            <label className={styles.fieldLabel} htmlFor={question.id}>{question.prompt}</label>
            <p className={styles.hint} id={hintId}>נא לא להזין שמות, פרטי קשר או פרטים מזהים אחרים.</p>
            {nested ? (
                <input
                    className={styles.textInput} id={question.id} aria-describedby={hintId} type="text" value={value}
                    onChange={event => onAnswer(event.target.value)}
                />
            ) : (
                <textarea
                    className={styles.textArea} id={question.id} aria-describedby={hintId} rows={3} value={value}
                    onChange={event => onAnswer(event.target.value)}
                />
            )}
        </div>
    );
}

function SurveyScale({ question, ...props }: Omit<OptionGroupProps, "question" | "options"> & {
    question: Extract<SurveyQuestion, { type: "rating" | "single-choice" }>;
}) {
    const options = question.type === "rating"
        ? [
            ...Array.from({ length: question.max - question.min + 1 }, (_, index) => {
                const score = question.min + index;
                return [score, String(score)] as const;
            }),
            question.extraOption,
        ]
        : question.options;

    return <SurveyOptionGroup {...props} question={question} options={options} scale />;
}

export default function SurveyQuestionField({
    question, answers, visibleQuestionIds, onAnswer, optionIcons, nested = false,
}: QuestionProps) {
    if (!visibleQuestionIds.has(question.id)) return null;

    const props = {
        answer: answers[question.id],
        onAnswer: (answer: SurveyAnswer) => onAnswer(question.id, answer),
        nested,
    };

    if (question.type === "text") return <SurveyTextField {...props} question={question} />;

    const followUp = "followUp" in question && question.followUp && (
        <SurveyQuestionField
            question={question.followUp}
            answers={answers}
            visibleQuestionIds={visibleQuestionIds}
            onAnswer={onAnswer}
            nested
        />
    );

    if (question.type === "rating" || (question.type === "single-choice" && question.presentation === "scale")) {
        return <SurveyScale {...props} question={question} optionIcons={optionIcons}>{followUp}</SurveyScale>;
    }

    return (
        <SurveyOptionGroup
            {...props}
            question={question}
            options={question.options}
            multiple={question.type !== "single-choice"}
            ranking={question.type === "ranking"}
            maxSelections={question.type !== "single-choice" ? question.maxSelections : undefined}
            exclusive={question.exclusiveOptionIds}
            optionIcons={optionIcons}
        >
            {followUp}
        </SurveyOptionGroup>
    );
}
