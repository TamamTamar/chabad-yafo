import { useEffect, useState, type FormEvent } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import AdminPageHeader from "../../../components/AdminShell/AdminPageHeader";
import { AdminBadge, AdminButton, AdminDesignScope, AdminDialog, AdminInput, AdminLink, AdminSelect, AdminTable } from "../../../components/AdminUI";
import {
    getSurveySubmission, listSurveySubmissions, surveyAdminError,
    type SurveyResponseFilters, type SurveySubmission, type SurveySubmissionList,
} from "../../../services/surveyAdminService";
import adminStyles from "./SurveysAdmin.module.scss";
import SurveyExport from "./SurveyExport";
import SurveyResultsTabs from "./SurveyResultsTabs";
import styles from "./SurveyResponses.module.scss";

const emptyFilters: SurveyResponseFilters = { from: "", to: "", version: "", channel: "" };
const dateFormat = new Intl.DateTimeFormat("he-IL", {
    dateStyle: "short", timeStyle: "short", timeZone: "Asia/Jerusalem",
});
const states = {
    answered: { label: "נענתה", tone: "success" },
    skipped: { label: "דולגה", tone: "neutral" },
    not_shown: { label: "לא הוצגה", tone: "info" },
    not_recorded: { label: "אין נתון", tone: "neutral" },
} as const;

function SubmissionDialog({ surveyId, responseId, close }: { surveyId: string; responseId: string; close: () => void }) {
    const [detail, setDetail] = useState<SurveySubmission>();
    const [error, setError] = useState("");

    useEffect(() => {
        const controller = new AbortController();
        void getSurveySubmission(surveyId, responseId, controller.signal).then(data => {
            if (!controller.signal.aborted) setDetail(data);
        }).catch(failure => {
            if (!controller.signal.aborted) setError(surveyAdminError(failure, "פרטי ההגשה אינם זמינים."));
        });
        return () => controller.abort();
    }, [surveyId, responseId]);

    return <AdminDialog className={styles.dialog} labelledBy="survey-submission-title" onClose={close}>
        <header className={styles.detailHeader}>
            <div>
                <h2 id="survey-submission-title">פרטי הגשה</h2>
                {detail && <p>
                    <time dateTime={detail.completedAt}>{dateFormat.format(new Date(detail.completedAt))}</time>
                    {" · "}גרסה {detail.version}{" · "}{detail.channel ?? "ללא ערוץ"}
                </p>}
            </div>
            <AdminButton data-dialog-initial-focus onClick={close}>סגירה</AdminButton>
        </header>
        {error && <p role="alert">{error}</p>}
        {!detail && !error && <p role="status">טוען את פרטי ההגשה…</p>}
        {detail?.chapters.map(chapter => <section className={styles.chapter} key={chapter.id}>
            <h3>{chapter.title}</h3>
            <dl>
                {chapter.questions.map(question => {
                    const state = states[question.state];
                    return <div className={styles.answer} key={question.id}>
                        <dt>{question.prompt}</dt>
                        <dd><AdminBadge tone={state.tone}>{state.label}</AdminBadge>
                            {question.ranked && question.answers.length > 0 ? (
                                <ol>{question.answers.map((text, index) => <li key={index}>{text}</li>)}</ol>
                            ) : question.answers.length > 0 && (
                                <span>{question.answers.join(" · ")}</span>
                            )}
                        </dd>
                    </div>;
                })}
            </dl>
        </section>)}
    </AdminDialog>;
}

export default function SurveyResponses() {
    const { id = "" } = useParams();
    const [params, setParams] = useSearchParams();
    const [fields, setFields] = useState(emptyFilters);
    const [query, setQuery] = useState({ filters: emptyFilters, page: 1 });
    const [data, setData] = useState<SurveySubmissionList>();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const selected = params.get('response') ?? undefined;
    const setSelected = (value: string | undefined) => setParams(current => { const next = new URLSearchParams(current); if (value) next.set('response', value); else next.delete('response'); return next; }, { replace: value === undefined });

    useEffect(() => {
        const controller = new AbortController();
        void listSurveySubmissions(id, query.filters, query.page, controller.signal).then(data => {
            if (controller.signal.aborted) return;
            setData(data);
            setLoading(false);
        }).catch(failure => {
            if (controller.signal.aborted) return;
            setError(surveyAdminError(failure, "טעינת ההגשות נכשלה."));
            setLoading(false);
        });
        return () => controller.abort();
    }, [id, query]);

    function request(filters: SurveyResponseFilters, page = 1) {
        setLoading(true);
        setError("");
        setQuery({ filters, page });
    }

    function apply(event: FormEvent) {
        event.preventDefault();
        request(fields);
    }

    function change(key: keyof SurveyResponseFilters, value: string) {
        setFields(previous => ({ ...previous, [key]: value }));
    }

    return <AdminDesignScope className={`${adminStyles.page} ${styles.page}`}>
        <AdminPageHeader title={data ? `תשובות · ${data.name}` : "תשובות לסקר"}
            description={data && <>סה״כ הגשות: <strong>{data.total}</strong></>}
            actions={<><SurveyExport id={id} filters={!loading && !error && data ? query.filters : undefined} /><AdminLink href="/admin/surveys">חזרה לסקרים</AdminLink></>} />
        <SurveyResultsTabs id={id} />

        {data && <form className={styles.filters} aria-label="סינון הגשות" onSubmit={apply}>
            <label>מתאריך<AdminInput type="date" value={fields.from} max={fields.to || undefined}
                onChange={event => change("from", event.target.value)} /></label>
            <label>עד תאריך<AdminInput type="date" value={fields.to} min={fields.from || undefined}
                onChange={event => change("to", event.target.value)} /></label>
            <label>גרסת שאלון<AdminSelect value={fields.version} onChange={event => change("version", event.target.value)}>
                <option value="">כל הגרסאות</option>
                {data.versions.map(version => <option key={version} value={version}>גרסה {version}</option>)}
            </AdminSelect></label>
            <label>ערוץ הפצה<AdminSelect value={fields.channel} onChange={event => change("channel", event.target.value)}>
                <option value="">כל הערוצים</option><option value="none">ללא ערוץ</option>
                {data.channels.map(channel => <option key={channel.id} value={channel.id}>{channel.label}</option>)}
            </AdminSelect></label>
            <div className={styles.actions}>
                <AdminButton variant="primary" type="submit" disabled={loading}>סינון</AdminButton>
                <AdminButton disabled={loading} onClick={() => { setFields(emptyFilters); request(emptyFilters); }}>ניקוי</AdminButton>
            </div>
        </form>}

        {error && <p className={styles.feedback} role="alert">
            {error} <AdminButton onClick={() => request(query.filters, query.page)}>ניסיון חוזר</AdminButton>
        </p>}
        {loading && <p className={styles.feedback} role="status">טוען הגשות…</p>}
        {data && !loading && !error && (data.submissions.length ? <>
            {data.filtered !== data.total && <p className={styles.feedback} role="status">{data.filtered} מתוך {data.total} הגשות</p>}
            <AdminTable aria-label="רשימת הגשות">
                <thead><tr><th scope="col">תאריך הגשה</th><th scope="col">גרסת שאלון</th><th scope="col">ערוץ הפצה</th></tr></thead>
                <tbody>{data.submissions.map(row => <tr key={row.id}>
                    <td><AdminButton variant="navigation" onClick={() => setSelected(row.id)}>
                        <time dateTime={row.completedAt}>{dateFormat.format(new Date(row.completedAt))}</time>
                    </AdminButton></td>
                    <td>{row.version ?? "—"}</td><td>{row.channel ?? "ללא ערוץ"}</td>
                </tr>)}</tbody>
            </AdminTable>
            {data.pageCount > 1 && <nav className={styles.pagination} aria-label="עמודי הגשות">
                <AdminButton disabled={data.page <= 1} onClick={() => request(query.filters, data.page - 1)}>הקודם</AdminButton>
                <span>עמוד {data.page} מתוך {data.pageCount}</span>
                <AdminButton disabled={data.page >= data.pageCount} onClick={() => request(query.filters, data.page + 1)}>הבא</AdminButton>
            </nav>}
        </> : <p className={styles.feedback} role="status">
            {data.total ? "אין הגשות שמתאימות לסינון." : "עדיין לא התקבלו תשובות לסקר."}
        </p>)}
        {selected && <SubmissionDialog key={selected} surveyId={id} responseId={selected} close={() => setSelected(undefined)} />}
    </AdminDesignScope>;
}
