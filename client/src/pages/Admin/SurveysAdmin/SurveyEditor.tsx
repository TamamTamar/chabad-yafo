import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronDown, Copy, Ellipsis, GripVertical, Pencil, Plus } from "lucide-react";
import { useParams } from "react-router-dom";
import AdminPageHeader from "../../../components/AdminShell/AdminPageHeader";
import { AdminBadge, AdminButton, AdminConfirmDialog, AdminDesignScope, AdminDialog, AdminInput, AdminLink } from "../../../components/AdminUI";
import { getSurveyDetails, publishSurvey, saveSurveyChapters, surveyAdminError } from "../../../services/surveyAdminService";
import type { SurveyChapter, SurveyQuestion } from "../../../../../server/src/survey/types";
import SurveyManagementTabs from "./SurveyManagementTabs";
import SurveyQuestionEditor, { OrderButtons } from "./SurveyQuestionEditor";
import { precedingConditionSources, duplicateQuestion, editorType, moved, questionTypes } from "./surveyEditorQuestions";
import adminStyles from "./SurveysAdmin.module.scss";
import styles from "./SurveyEditor.module.scss";

type QuestionEdit = { chapterId: string; question?: SurveyQuestion; parentId?: string };
type ChapterEdit = { id?: string; title: string };
type Draft = { chapters: readonly SurveyChapter[]; revision: string; activeVersion: number | null; hasUnpublishedChanges: boolean };

export default function SurveyEditor() {
    const { id = "" } = useParams();
    const [name, setName] = useState("");
    const [draft, setDraft] = useState<Draft>();
    const [original, setOriginal] = useState<readonly SurveyChapter[]>([]);
    const [questionEdit, setQuestionEdit] = useState<QuestionEdit>();
    const [chapterEdit, setChapterEdit] = useState<ChapterEdit>();
    const [notice, setNotice] = useState("");
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);
    const [confirmPublish, setConfirmPublish] = useState(false);
    const lock = useRef(false);
    const dragged = useRef<{ chapterId: string; questionId: string } | null>(null);
    const dirty = !!draft && draft.chapters !== original;

    useEffect(() => {
        const controller = new AbortController();
        void getSurveyDetails(id, controller.signal).then(data => {
            if (controller.signal.aborted) return;
            setName(data.name);
            setOriginal(data.chapters);
            setDraft({ chapters: data.chapters, revision: data.revision, activeVersion: data.activeVersion, hasUnpublishedChanges: data.hasUnpublishedChanges });
        }).catch(failure => {
            if (!controller.signal.aborted) setError(surveyAdminError(failure, "לא ניתן לטעון את הטיוטה."));
        });
        return () => controller.abort();
    }, [id]);

    useEffect(() => {
        if (!dirty) return;
        const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);

    function change(update: (chapters: readonly SurveyChapter[]) => readonly SurveyChapter[]) {
        setError("");
        setNotice("");
        setDraft(previous => previous && { ...previous, chapters: update(previous.chapters) });
    }

    function editQuestions(chapterId: string, update: (items: readonly SurveyQuestion[]) => readonly SurveyQuestion[]) {
        change(chapters => chapters.map(chapter => chapter.id === chapterId ? { ...chapter, questions: update(chapter.questions) } : chapter));
    }

    function applyChapter(event: FormEvent) {
        event.preventDefault();
        if (!chapterEdit || !chapterEdit.title.trim()) return;
        const { id, title: rawTitle } = chapterEdit;
        const title = rawTitle.trim();
        if (id) {
            change(chapters => chapters.map(chapter => chapter.id === id ? { ...chapter, title } : chapter));
        } else {
            const chapter = { id: crypto.randomUUID(), title, questions: [] };
            change(chapters => [...chapters, chapter]);
        }
        setChapterEdit(undefined);
    }

    function applyQuestion(question: SurveyQuestion) {
        if (!questionEdit) return;
        const { chapterId, parentId, question: previous } = questionEdit;
        editQuestions(chapterId, questions => {
            if (parentId) return questions.map(item => item.id === parentId && "options" in item ? { ...item, followUp: question } : item);
            if (!previous) return [...questions, question];
            return questions.map(item => item.id === previous.id ? question : item);
        });
        setQuestionEdit(undefined);
    }

    async function save() {
        if (!draft || !dirty || lock.current) return;
        lock.current = true;
        setSaving(true);
        setError("");
        try {
            const result = await saveSurveyChapters(id, draft.chapters, draft.revision);
            setOriginal(result.chapters);
            setDraft({ ...draft, ...result });
            setNotice("טיוטת השאלון נשמרה.");
        } catch (failure) {
            setError(surveyAdminError(failure, "שמירת הטיוטה נכשלה."));
        } finally {
            lock.current = false;
            setSaving(false);
        }
    }

    async function publish() {
        if (!draft?.hasUnpublishedChanges || dirty || lock.current) return;
        lock.current = true;
        setSaving(true);
        setError("");
        setNotice("");
        try {
            const result = await publishSurvey(id, draft.revision);
            setOriginal(result.chapters);
            setDraft({ ...result, activeVersion: result.version });
            setNotice(`גרסה ${result.version} פורסמה.`);
        } catch (failure) {
            setError(surveyAdminError(failure, "פרסום הגרסה נכשל."));
        } finally {
            lock.current = false;
            setSaving(false);
            setConfirmPublish(false);
        }
    }

    return <AdminDesignScope className={adminStyles.page}>
        <AdminPageHeader
            title={name ? `עריכת שאלון · ${name}` : "עריכת שאלון"}
            description={draft?.activeVersion ? `גרסה פעילה ${draft.activeVersion}` : "טרם פורסמה גרסה"}
            actions={<div className={styles.actions}>
                <AdminLink href="/admin/surveys">חזרה לסקרים</AdminLink>
                {draft && !dirty && <AdminLink href={`/admin/surveys/${id}/preview`} target="_blank" rel="noopener">תצוגה מקדימה</AdminLink>}
                <AdminButton disabled={!draft || saving} onClick={() => setChapterEdit({ title: "" })}>
                    <Plus size={15} aria-hidden="true" /> פרק חדש
                </AdminButton>
                <AdminButton variant="primary" disabled={!dirty || saving} onClick={() => void save()}>
                    {saving ? "שומר…" : "שמירת טיוטה"}
                </AdminButton>
                <AdminButton variant="primary" disabled={!draft?.hasUnpublishedChanges || dirty || saving}
                    onClick={() => setConfirmPublish(true)}>פרסום גרסה</AdminButton>
            </div>}
        />
        {!dirty && <SurveyManagementTabs id={id} />}
        {draft && (!dirty || draft.hasUnpublishedChanges) && <p className={styles.feedback}><AdminBadge tone={draft.hasUnpublishedChanges ? "info" : "neutral"}>
            {draft.hasUnpublishedChanges ? "טיוטה ממתינה לפרסום" : "אין שינויים שממתינים לפרסום"}
        </AdminBadge></p>}
        {dirty && <p className={styles.feedback} role="status"><AdminBadge tone="warning">שינויים שטרם נשמרו</AdminBadge></p>}
        {error && <p className={styles.feedback} role="alert">{error}</p>}
        {notice && <p className={styles.feedback} role="status">{notice}</p>}
        {!draft && !error && <p role="status">טוען פרקים ושאלות…</p>}
        {draft?.chapters.length === 0 && <p>בטיוטה עדיין אין פרקים.</p>}
        <fieldset className={styles.chapterList} disabled={saving} aria-label="פרקי השאלון">
            {draft?.chapters.map((chapter, chapterIndex) => <section className={styles.chapter} key={chapter.id}>
                <details open={chapterIndex === 0}>
                    <summary className={styles.summary}>
                        <ChevronDown size={17} aria-hidden="true" />
                        <strong>{chapter.title}</strong>
                        <span className={styles.count}>{chapter.questions.length} שאלות</span>
                    </summary>
                    <div className={styles.chapterBody}>
                        <ol className={styles.questionList}>
                            {chapter.questions.map((question, index) => {
                                const followUp = "followUp" in question ? question.followUp : undefined;
                                return <li key={question.id} data-question={question.id} className={styles.questionRow}
                                    onDragOver={event => { if (dragged.current?.chapterId === chapter.id) event.preventDefault(); }}
                                    onDrop={event => {
                                        event.preventDefault();
                                        const source = dragged.current;
                                        dragged.current = null;
                                        if (source?.chapterId !== chapter.id || source.questionId === question.id) return;
                                        editQuestions(chapter.id, items => moved(items, items.findIndex(item => item.id === source.questionId), index));
                                    }}>
                                    <div className={styles.questionLine}>
                                        <span className={styles.grip} draggable={!saving} aria-hidden="true" title="גרירה לשינוי סדר"
                                            onDragStart={event => {
                                                dragged.current = { chapterId: chapter.id, questionId: question.id };
                                                event.dataTransfer.effectAllowed = "move";
                                                event.dataTransfer.setData("text/plain", question.id);
                                            }}
                                            onDragEnd={() => { dragged.current = null; }}><GripVertical size={16} /></span>
                                        <div className={styles.questionCopy}>
                                            <strong>{question.prompt}</strong>
                                            <span>{questionTypes[editorType(question)]}</span>
                                        </div>
                                        {question.visibility && <AdminBadge tone="warning">{question.visibility === "archived" ? "בארכיון" : "מוסתרת"}</AdminBadge>}
                                        <div className={styles.actions}>
                                            <AdminButton onClick={() => setQuestionEdit({ chapterId: chapter.id, question })}><Pencil size={14} aria-hidden="true" /> עריכה</AdminButton>
                                            <details className={styles.questionActions} onBlur={event => {
                                                if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
                                            }} onKeyDown={event => {
                                                if (event.key === "Escape") {
                                                    event.stopPropagation();
                                                    event.currentTarget.open = false;
                                                    event.currentTarget.querySelector("summary")?.focus();
                                                }
                                            }}>
                                                <summary aria-label={`פעולות לשאלה ${index + 1}`}><Ellipsis size={18} aria-hidden="true" /></summary>
                                                <div className={styles.actionMenu}>
                                                    <OrderButtons label={`שאלה ${index + 1}`} index={index} count={chapter.questions.length}
                                                        move={to => editQuestions(chapter.id, items => moved(items, index, to))} />
                                                    <AdminButton onClick={event => {
                                                        const menu = event.currentTarget.closest("details");
                                                        menu?.removeAttribute("open");
                                                        menu?.querySelector("summary")?.focus();
                                                        const duplicate = duplicateQuestion(question);
                                                        editQuestions(chapter.id, items => [...items.slice(0, index + 1), duplicate, ...items.slice(index + 1)]);
                                                    }}><Copy size={14} aria-hidden="true" /> שכפול</AdminButton>
                                                </div>
                                            </details>
                                        </div>
                                    </div>
                                    {followUp && <div className={styles.followUp}>
                                        <span>{followUp.prompt}{followUp.visibility ? " · מוסתרת" : ""}</span>
                                        <AdminButton onClick={() => setQuestionEdit({ chapterId: chapter.id, parentId: question.id, question: followUp })}>עריכת שאלת המשך</AdminButton>
                                    </div>}
                                </li>;
                            })}
                        </ol>
                        <AdminButton onClick={() => setQuestionEdit({ chapterId: chapter.id })}>
                            <Plus size={15} aria-hidden="true" /> שאלה חדשה
                        </AdminButton>
                    </div>
                </details>
                <div className={styles.chapterActions}>
                    <OrderButtons label={`פרק ${chapterIndex + 1}`} index={chapterIndex} count={draft.chapters.length}
                        move={to => change(chapters => moved(chapters, chapterIndex, to))} />
                    <AdminButton onClick={() => setChapterEdit({ id: chapter.id, title: chapter.title })}>עריכת פרק</AdminButton>
                </div>
            </section>)}
        </fieldset>
        {questionEdit && draft && <SurveyQuestionEditor question={questionEdit.question} nested={Boolean(questionEdit.parentId)}
            sources={precedingConditionSources(draft.chapters, questionEdit.chapterId, questionEdit.question?.id)}
            onClose={() => setQuestionEdit(undefined)} onApply={applyQuestion} />}
        {chapterEdit && <AdminDialog labelledBy="chapter-edit-title" onClose={() => setChapterEdit(undefined)}>
            <form className={styles.form} onSubmit={applyChapter}>
                <h2 id="chapter-edit-title">{chapterEdit.id ? "עריכת פרק" : "פרק חדש"}</h2>
                <label>כותרת הפרק<AdminInput data-dialog-initial-focus value={chapterEdit.title} required maxLength={240}
                    onChange={event => setChapterEdit({ ...chapterEdit, title: event.target.value })} /></label>
                <div className={styles.actions}>
                    <AdminButton type="submit" variant="primary">עדכון בטיוטה</AdminButton>
                    <AdminButton onClick={() => setChapterEdit(undefined)}>ביטול</AdminButton>
                </div>
            </form>
        </AdminDialog>}
        <AdminConfirmDialog open={confirmPublish} title="פרסום גרסה חדשה"
            message="הטיוטה תהפוך לגרסה הפעילה. גרסאות קודמות והתשובות שנשמרו בהן יישארו זמינות."
            confirmLabel="פרסום גרסה" busy={saving} onConfirm={() => { void publish(); }}
            onClose={() => setConfirmPublish(false)} />
    </AdminDesignScope>;
}
