import { useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { AdminButton, AdminDialog, AdminInput, AdminSelect, AdminTextarea } from "../../../components/AdminUI";
import type { SurveyQuestion } from "../../../../../server/src/survey/types";
import { fromQuestionForm, moved, newOption, questionForm, questionTypes, type ConditionSource, type EditorQuestionType, type QuestionForm } from "./surveyEditorQuestions";
import styles from "./SurveyEditor.module.scss";
import SurveyConditionEditor from "./SurveyConditionEditor";

export function OrderButtons({ label, index, count, move }: { label: string; index: number; count: number; move: (to: number) => void }) {
    return <span className={styles.order}>
        <AdminButton disabled={index === 0} aria-label={`העלאת ${label}`} onClick={() => move(index - 1)}><ArrowUp size={15} aria-hidden="true" /></AdminButton>
        <AdminButton disabled={index === count - 1} aria-label={`הורדת ${label}`} onClick={() => move(index + 1)}><ArrowDown size={15} aria-hidden="true" /></AdminButton>
    </span>;
}

export default function SurveyQuestionEditor({ question, nested, sources, onClose, onApply }: {
    question?: SurveyQuestion; nested?: boolean; sources: readonly ConditionSource[];
    onClose: () => void; onApply: (question: SurveyQuestion) => void;
}) {
    const [form, setForm] = useState(() => questionForm(question));
    const update = <K extends keyof QuestionForm>(key: K, value: QuestionForm[K]) =>
        setForm(previous => ({ ...previous, [key]: value }));
    const hasChoices = form.type !== "text" && form.type !== "rating";
    const followUp = question && "followUp" in question ? question.followUp : undefined;
    const canAddDetails = !nested && (!followUp || followUp.type === "text");

    function apply(event: FormEvent) {
        event.preventDefault();
        onApply(fromQuestionForm(form, question));
    }

    return <AdminDialog className={styles.dialog} labelledBy="question-editor-title" onClose={onClose}>
        <form onSubmit={apply} className={styles.form}>
            <h2 id="question-editor-title">{question ? "עריכת שאלה" : "שאלה חדשה"}</h2>
            <label>נוסח השאלה<AdminTextarea data-dialog-initial-focus required rows={2} maxLength={2000} value={form.prompt}
                onChange={event => update("prompt", event.target.value)} /></label>
            <div className={styles.fields}>
                <label>סוג שאלה<AdminSelect value={form.type} onChange={event => {
                    const type = event.target.value as EditorQuestionType;
                    setForm(previous => ({
                        ...previous, type,
                        max: type === "rating" ? "5" : type === "ranking" ? String(Math.min(3, previous.options.length)) : "",
                    }));
                }}>
                    {Object.entries(questionTypes).map(([type, label]) =>
                        <option key={type} value={type} disabled={Boolean(followUp) && (type === "text" || type === "rating")}>{label}</option>)}
                </AdminSelect></label>
                <label>מצב תצוגה<AdminSelect value={form.visibility} onChange={event => update("visibility", event.target.value as QuestionForm["visibility"])}>
                    <option value="">מוצגת</option><option value="hidden">מוסתרת</option><option value="archived">בארכיון</option>
                </AdminSelect></label>
            </div>
            {form.type === "rating" && <div className={styles.fields}>
                <label>ערך מזערי<AdminInput type="number" required value={form.min} onChange={event => update("min", event.target.value)} /></label>
                <label>ערך מרבי<AdminInput type="number" required min={Number(form.min)} max={Number(form.min) + 99}
                    value={form.max} onChange={event => update("max", event.target.value)} /></label>
                <label>אפשרות נוספת<AdminInput required maxLength={240} value={form.otherRating} onChange={event => update("otherRating", event.target.value)} /></label>
            </div>}
            {hasChoices && <fieldset className={styles.options}>
                <legend>אפשרויות תשובה</legend>
                {form.options.map(([id, label], index) => <div className={styles.optionRow} key={id}>
                    <AdminInput aria-label={`אפשרות ${index + 1}`} required maxLength={240} value={label} onChange={event =>
                        update("options", form.options.map(item => item[0] === id ? [id, event.target.value] : item))} />
                    {(form.type === "multiple-choice" || form.type === "ranking") && <label className={styles.inline}>
                        <input type="checkbox" checked={form.exclusive.includes(id)} aria-label={`אפשרות ${index + 1} בלעדית`}
                            onChange={event => update("exclusive", event.target.checked ? [...form.exclusive, id] : form.exclusive.filter(key => key !== id))} />
                        בלעדית
                    </label>}
                    <OrderButtons label={`אפשרות ${index + 1}`} index={index} count={form.options.length}
                        move={to => update("options", moved(form.options, index, to))} />
                </div>)}
                <div className={styles.actions}>
                    <AdminButton onClick={() => update("options", [...form.options, newOption()])}><Plus size={15} aria-hidden="true" /> הוספת אפשרות</AdminButton>
                    {(form.type === "multiple-choice" || form.type === "ranking") && <label className={styles.limit}>
                        מספר בחירות מרבי<AdminInput type="number" min={1} max={form.options.length}
                            required={form.type === "ranking"} value={form.max} onChange={event => update("max", event.target.value)} />
                    </label>}
                </div>
            </fieldset>}
            {hasChoices && canAddDetails && <>
                <label className={styles.inline}>
                    <input type="checkbox" checked={form.details} onChange={event => update("details", event.target.checked)} />
                    שדה פירוט אופציונלי
                </label>
                {form.details && <div className={styles.fields}>
                    <label>תווית שדה הפירוט<AdminInput required maxLength={240} value={form.detailsLabel} onChange={event => update("detailsLabel", event.target.value)} /></label>
                    {!followUp && <label>הצגת הפירוט<AdminSelect value={form.detailsTrigger} onChange={event => update("detailsTrigger", event.target.value)}>
                        <option value="">לכל תשובה</option>
                        {form.options.map(([id, label], index) => <option key={id} value={id}>{label || `אפשרות ${index + 1}`}</option>)}
                    </AdminSelect></label>}
                </div>}
            </>}
            <SurveyConditionEditor value={form.condition} sources={sources} onChange={value => update("condition", value)} />
            <div className={styles.actions}>
                <AdminButton type="submit" variant="primary">עדכון בטיוטה</AdminButton>
                <AdminButton onClick={onClose}>ביטול</AdminButton>
            </div>
        </form>
    </AdminDialog>;
}
