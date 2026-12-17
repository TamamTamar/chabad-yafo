import { useEffect, useRef, useState, type FormEvent } from "react";
import { surveyPublicUrl } from "../../../services/surveyService";
import { Copy, Eye, Pencil, Plus } from "lucide-react";
import AdminPageHeader from "../../../components/AdminShell/AdminPageHeader";
import { AdminBadge, AdminButton, AdminDesignScope, AdminDialog, AdminInput, AdminLink, AdminTable, AdminTextarea } from "../../../components/AdminUI";
import { getSurveyDetails, listSurveys, saveSurveySettings, setSurveyStatus, surveyAdminError, type SurveySettings, type SurveySummary } from "../../../services/surveyAdminService";
import styles from "./SurveysAdmin.module.scss";

const emptySettings: SurveySettings = { name: "", slug: "", title: "", introduction: "", completionMessage: "" };
const statusLabels = { draft: "טיוטה", active: "פעיל", closed: "סגור" } as const;
const statusTones = { draft: "neutral", active: "success", closed: "warning" } as const;
const dateFormat = new Intl.DateTimeFormat("he-IL", {
    dateStyle: "short", timeStyle: "short", timeZone: "Asia/Jerusalem",
});

type SettingsModal = { id?: string; addressLocked: boolean; fields: SurveySettings };

export default function SurveysAdmin() {
    const [rows, setRows] = useState<SurveySummary[]>();
    const [loadError, setLoadError] = useState("");
    const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
    const [modal, setModal] = useState<SettingsModal>();
    const [modalError, setModalError] = useState("");
    const [busy, setBusy] = useState(false);
    const lock = useRef(false);
    const [reload, setReload] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        void listSurveys(controller.signal).then(data => {
            if (!controller.signal.aborted) { setRows(data); setLoadError(""); }
        }).catch(error => {
            if (!controller.signal.aborted) setLoadError(surveyAdminError(error, "לא ניתן לטעון את הסקרים."));
        });
        return () => controller.abort();
    }, [reload]);

    async function run(action: () => Promise<void>, onError: (message: string) => void) {
        if (lock.current) return;
        lock.current = true;
        setBusy(true);
        try { await action(); }
        catch (error) { onError(surveyAdminError(error, "הפעולה לא הושלמה. נסו שוב.")); }
        finally { lock.current = false; setBusy(false); }
    }

    function edit(row: SurveySummary) {
        setModalError("");
        void run(async () => {
            const { id, addressLocked, name, slug, title, introduction, completionMessage } = await getSurveyDetails(row.id);
            setModal({ id, addressLocked, fields: { name, slug, title, introduction, completionMessage } });
        }, text => setFeedback({ text, error: true }));
    }

    function save(event: FormEvent) {
        event.preventDefault();
        if (!modal) return;
        setModalError("");
        void run(async () => {
            await saveSurveySettings(modal.fields, modal.id);
            setModal(undefined);
            setFeedback({ text: modal.id ? "פרטי הטיוטה נשמרו." : "נוצרה טיוטת סקר." });
            setReload(value => value + 1);
        }, setModalError);
    }

    function toggle(row: SurveySummary) {
        const opening = row.status !== "active";
        void run(async () => {
            await setSurveyStatus(row.id, opening ? "active" : "closed");
            setFeedback({ text: opening ? "הסקר נפתח למענה." : "הסקר נסגר למענה." });
            setReload(value => value + 1);
        }, text => setFeedback({ text, error: true }));
    }

    function copy(row: SurveySummary) {
        const url = surveyPublicUrl(row.slug);
        void run(async () => {
            await navigator.clipboard.writeText(url);
            setFeedback({ text: "הקישור הציבורי הועתק." });
        }, () => setFeedback({ text: url }));
    }

    function field(key: keyof SurveySettings, value: string) {
        setModal(current => current && { ...current, fields: { ...current.fields, [key]: value } });
    }

    return (
        <AdminDesignScope className={styles.page}>
            <AdminPageHeader title="סקרים ומחקר" actions={
                <AdminButton variant="primary" disabled={busy} onClick={() => {
                    setModalError(""); setModal({ addressLocked: false, fields: emptySettings });
                }}><Plus size={16} aria-hidden="true" /> סקר חדש</AdminButton>
            } />
            {feedback && <p className={styles.feedback} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
            {loadError && <div className={styles.feedback} role="alert">
                {loadError} <AdminButton onClick={() => setReload(value => value + 1)}>ניסיון חוזר</AdminButton>
            </div>}
            {!rows && !loadError && <p role="status">טוען סקרים…</p>}
            {rows?.length === 0 && <p>אין עדיין סקרים.</p>}
            {Boolean(rows?.length) && <AdminTable aria-label="רשימת סקרים">
                <thead><tr>
                    <th scope="col">שם הסקר</th><th scope="col">סטטוס</th><th scope="col">שאלות</th><th scope="col">פרקים</th>
                    <th scope="col">תשובות</th><th scope="col">גרסה פעילה</th><th scope="col">עדכון אחרון</th><th scope="col">פעולות</th>
                </tr></thead>
                <tbody>{rows?.map(row => <tr key={row.id}>
                    <th scope="row">{row.name}<bdi className={styles.slug} dir="ltr">{row.slug}</bdi></th>
                    <td><AdminBadge tone={statusTones[row.status]}>{statusLabels[row.status]}</AdminBadge></td>
                    <td>{row.questions}</td><td>{row.chapters}</td>
                    <td><AdminLink href={`/admin/surveys/${row.id}/results`} aria-label={`${row.responses} תשובות · ${row.name}`}>{row.responses}</AdminLink></td>
                    <td>{row.activeVersion ?? "—"}</td>
                    <td>{row.updatedAt ? <time dateTime={row.updatedAt}>{dateFormat.format(new Date(row.updatedAt))}</time> : "—"}</td>
                    <td><div className={styles.actions}>
                        <AdminLink href={`/admin/surveys/${row.id}/edit`}><Pencil size={14} aria-hidden="true" /> עריכת שאלון</AdminLink>
                        <AdminButton disabled={busy} onClick={() => edit(row)}>פרטי סקר</AdminButton>
                        <AdminLink href={`/admin/surveys/${row.id}/results`}>תוצאות</AdminLink>
                        <AdminLink href={`/admin/surveys/${row.id}/distribution`}>הפצה</AdminLink>
                        <AdminLink href={`/admin/surveys/${row.id}/preview`} target="_blank" rel="noopener"><Eye size={14} aria-hidden="true" /> תצוגה מקדימה</AdminLink>
                        {row.activeVersion !== null && <>
                            <AdminButton disabled={busy} onClick={() => copy(row)}><Copy size={14} aria-hidden="true" /> העתקת קישור</AdminButton>
                            <AdminButton disabled={busy} onClick={() => toggle(row)}>{row.status === "active" ? "סגירה" : "פתיחה"}</AdminButton>
                        </>}
                    </div></td>
                </tr>)}</tbody>
            </AdminTable>}
            {modal && <AdminDialog labelledBy="survey-settings-title" onClose={() => { if (!busy) setModal(undefined); }}>
                <h2 id="survey-settings-title">{modal.id ? "עריכת פרטי הסקר" : "סקר חדש"}</h2>
                <form className={styles.settings} onSubmit={save}>
                    <label>שם הסקר<AdminInput data-dialog-initial-focus required maxLength={160} value={modal.fields.name} onChange={event => field("name", event.target.value)} /></label>
                    <label>כתובת הסקר<AdminInput dir="ltr" required={!modal.addressLocked} readOnly={modal.addressLocked} maxLength={100}
                        pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={modal.fields.slug} onChange={event => field("slug", event.target.value)} />
                        <small>{modal.addressLocked ? "הכתובת נעולה לאחר פרסום." : "אותיות לטיניות קטנות, ספרות ומקפים."}</small>
                    </label>
                    <label>כותרת השאלון<AdminInput required maxLength={160} value={modal.fields.title} onChange={event => field("title", event.target.value)} /></label>
                    <label>פתיח<AdminTextarea rows={2} maxLength={6000} value={modal.fields.introduction} onChange={event => field("introduction", event.target.value)} /></label>
                    <label>הודעת סיום<AdminTextarea rows={2} maxLength={3000} value={modal.fields.completionMessage} onChange={event => field("completionMessage", event.target.value)} /></label>
                    {modalError && <p role="alert">{modalError}</p>}
                    <div className={styles.actions}>
                        <AdminButton variant="primary" type="submit" disabled={busy}>{modal.id ? "שמירת טיוטה" : "יצירת טיוטה"}</AdminButton>
                        <AdminButton disabled={busy} onClick={() => setModal(undefined)}>ביטול</AdminButton>
                    </div>
                </form>
            </AdminDialog>}
        </AdminDesignScope>
    );
}
