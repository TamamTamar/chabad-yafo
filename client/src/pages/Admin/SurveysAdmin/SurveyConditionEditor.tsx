import { Plus, X } from "lucide-react";
import { AdminButton, AdminSelect } from "../../../components/AdminUI";
import type { SelectionCondition } from "../../../../../server/src/survey/types";
import type { ConditionSource } from "./surveyEditorQuestions";
import styles from "./SurveyEditor.module.scss";

type ConditionProps = { sources: readonly ConditionSource[]; onChange: (value: SelectionCondition | undefined) => void };

function firstRule(source: ConditionSource): Extract<SelectionCondition, { questionId: string }> {
    return { questionId: source.id, includesOption: source.options[0][0] };
}

function Rule({ value, sources, onChange }: ConditionProps & { value: SelectionCondition }) {
    if ("questionId" in value) {
        const source = sources.find(item => item.id === value.questionId);
        return <div className={styles.rule}>
            <label>שאלה קודמת<AdminSelect value={value.questionId} onChange={event => {
                const source = sources.find(item => item.id === event.target.value);
                if (source) onChange({ ...firstRule(source), operator: value.operator });
            }}>
                {!source && <option value={value.questionId}>שאלה שאינה זמינה</option>}
                {sources.map(item => <option key={item.id} value={item.id}>{item.prompt}</option>)}
            </AdminSelect></label>
            <label>תנאי<AdminSelect value={value.operator ?? ""} onChange={event => onChange({
                questionId: value.questionId, includesOption: value.includesOption,
                ...(event.target.value === "not-selected" ? { operator: "not-selected" } : {}),
            })}>
                <option value="">נבחרה התשובה</option>
                <option value="not-selected">התשובה לא נבחרה (השאלה נענתה)</option>
            </AdminSelect></label>
            <label>תשובה<AdminSelect value={value.includesOption} onChange={event => onChange({ ...value, includesOption: event.target.value })}>
                {!source?.options.some(([id]) => id === value.includesOption) &&
                    <option value={value.includesOption}>תשובה שאינה זמינה</option>}
                {source?.options.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </AdminSelect></label>
            <AdminButton aria-label="הסרת תנאי" onClick={() => onChange(undefined)}><X size={16} aria-hidden="true" /></AdminButton>
        </div>;
    }

    const all = "all" in value;
    const children = all ? value.all : value.any;
    const group = (items: readonly SelectionCondition[], requireAll = all) => {
        if (items.length === 0) onChange(undefined);
        else onChange(requireAll ? { all: items } : { any: items });
    };
    const first = sources[0];
    return <fieldset className={styles.conditionGroup}>
        <legend>קבוצת תנאים</legend>
        <div className={styles.actions}>
            <label>התאמת התנאים<AdminSelect value={all ? "all" : "any"} onChange={event => group(children, event.target.value === "all")}>
                <option value="all">כל התנאים מתקיימים</option>
                <option value="any">לפחות תנאי אחד מתקיים</option>
            </AdminSelect></label>
            <AdminButton onClick={() => onChange(undefined)}>הסרת קבוצה</AdminButton>
        </div>
        {children.map((item, index) => <Rule key={index} value={item} sources={sources} onChange={updated => {
            group(updated ? children.map((child, position) => position === index ? updated : child)
                : children.filter((_, position) => position !== index));
        }} />)}
        {first && <div className={styles.actions}>
            <AdminButton onClick={() => group([...children, firstRule(first)])}><Plus size={15} aria-hidden="true" /> הוספת תנאי</AdminButton>
            <AdminButton onClick={() => group([...children, { all: [firstRule(first)] }])}>הוספת קבוצת תנאים</AdminButton>
        </div>}
    </fieldset>;
}

export default function SurveyConditionEditor({ value, sources, onChange }: ConditionProps & { value?: SelectionCondition }) {
    return <details className={styles.conditions} open={Boolean(value)}>
        <summary>תנאי הצגה{value ? " · מוגדרים" : ""}</summary>
        {value ? <>
            <Rule value={value} sources={sources} onChange={onChange} />
            {"questionId" in value && sources[0] && <AdminButton onClick={() => onChange({ all: [value, firstRule(sources[0])] })}>
                <Plus size={15} aria-hidden="true" /> הוספת תנאי
            </AdminButton>}
        </> : sources[0] ? <AdminButton onClick={() => onChange(firstRule(sources[0]))}>
            <Plus size={15} aria-hidden="true" /> הוספת תנאי
        </AdminButton> : <p>תנאי הצגה יכולים להתבסס על תשובות לשאלות קודמות.</p>}
    </details>;
}
