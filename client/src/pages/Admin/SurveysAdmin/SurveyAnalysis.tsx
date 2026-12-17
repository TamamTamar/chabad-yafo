import { useEffect, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import AdminPageHeader from "../../../components/AdminShell/AdminPageHeader";
import { AdminButton, AdminDesignScope, AdminInput, AdminLink, AdminSelect } from "../../../components/AdminUI";
import {
    getSurveyAnalysis, surveyAdminError, type SurveyAnalysis as Analysis,
    type SurveyAnalysisRequest, type SurveyDistribution,
} from "../../../services/surveyAdminService";
import SurveyBars from "./SurveyBars";
import SurveyExport from "./SurveyExport";
import SurveyResultsTabs from "./SurveyResultsTabs";
import adminStyles from "./SurveysAdmin.module.scss";
import styles from "./SurveyAnalysis.module.scss";

const defaults: SurveyAnalysisRequest = { version: "", from: "", to: "", channel: "", segment: [], question: "", textPage: 1 };
function Distribution({ data, page }: { data: SurveyDistribution; page?: (number: number) => void }) {
    return <>
        <p className={styles.counts}>ענו: <strong>{data.answered}</strong> · דילגו: {data.skipped} · לא הוצגה: {data.not_shown}
            {data.not_recorded > 0 && ` · אין נתון: ${data.not_recorded}`}
        </p>
        {data.type === "text" ? <>
            {data.texts.length > 0 ? <ul className={styles.texts}>{data.texts.map((text, index) => <li key={index}>{text}</li>)}</ul>
                : <p>אין תשובות טקסט להצגה.</p>}
            {page && data.textPageCount > 1 && <nav className={styles.actions} aria-label="עמודי תשובות טקסט">
                <AdminButton disabled={data.textPage <= 1} onClick={() => page(data.textPage - 1)}>הקודם</AdminButton>
                <span>עמוד {data.textPage} מתוך {data.textPageCount}</span>
                <AdminButton disabled={data.textPage >= data.textPageCount} onClick={() => page(data.textPage + 1)}>הבא</AdminButton>
            </nav>}
        </> : <>
            <p className={styles.counts}>בסיס האחוזים: {data.answered} משיבים שענו לשאלה.</p>
            {data.type === "multiple-choice" && <p className={styles.counts}>אפשר לבחור יותר מתשובה אחת, ולכן סכום האחוזים עשוי לעבור 100%.</p>}
            {data.type === "ranking" && <p className={styles.counts}>העמודות מציגות את מספר המשיבים שבחרו באפשרות בכל מקום בדירוג.</p>}
            <SurveyBars label={data.prompt} rows={data.options} denominator={data.answered} />
            {data.type === "ranking" && data.options[0]?.ranks.map((_, index) =>
                <section key={index}><h4>מקום {index + 1}</h4><SurveyBars label={`מקום ${index + 1}`}
                    rows={data.options.map(row => ({ label: row.label, count: row.ranks[index] }))} denominator={data.answered} /></section>)}
        </>}
    </>;
}

export default function SurveyAnalysis({ questions = false }: { questions?: boolean }) {
    const { id = "" } = useParams();
    const [fields, setFields] = useState(defaults);
    const [query, setQuery] = useState(defaults);
    const [data, setData] = useState<Analysis>();
    const [chapterId, setChapterId] = useState("");
    const [questionId, setQuestionId] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        const controller = new AbortController();
        void getSurveyAnalysis(id, query, controller.signal).then(next => {
            if (controller.signal.aborted) return;
            setData(next);
            setLoading(false);
        }).catch(failure => {
            if (controller.signal.aborted) return;
            setError(surveyAdminError(failure, "לא ניתן לטעון את ניתוח התוצאות."));
            setLoading(false);
        });
        return () => controller.abort();
    }, [id, query]);

    function request(next: SurveyAnalysisRequest) {
        setLoading(true);
        setError("");
        setQuery({ ...next });
    }

    function change(event: FormEvent) {
        event.preventDefault();
        const switching = fields.version !== "" && Number(fields.version) !== data?.version;
        if (switching) {
            setChapterId("");
            setQuestionId("");
            setFields({ ...fields, segment: [] });
        }
        request({ ...fields, segment: switching ? [] : fields.segment, question: questions && !switching ? questionId : "", textPage: 1 });
    }

    const chapter = data?.chapters.find(entry => entry.id === chapterId) ?? data?.chapters[0];
    const pendingVersion = fields.version !== "" && Number(fields.version) !== data?.version;
    const exportFilters = !loading && !error && data?.version != null ? { ...query, version: String(data.version) } : undefined;
    const trendTotal = data?.filtered ?? 0;

    return <AdminDesignScope className={adminStyles.page}>
        <AdminPageHeader title={data ? `תוצאות · ${data.name}` : "תוצאות הסקר"}
            description={data && `סה״כ הגשות לסקר: ${data.total}`}
            actions={<><SurveyExport id={id} filters={exportFilters} /><AdminLink href="/admin/surveys">חזרה לסקרים</AdminLink></>} />
        <SurveyResultsTabs id={id} />
        {data?.version != null && <>
            <p className={styles.counts}>גרסה {data.version} · {data.filtered} הגשות לפי הסינון. הניתוח מחושב לכל גרסה בנפרד.</p>
            <form onSubmit={change} className={styles.filters} aria-label="פילוח תוצאות">
                <label>גרסת שאלון<AdminSelect value={fields.version || String(data.version)} onChange={event => setFields({ ...fields, version: event.target.value })}>
                    {data.versions.map(version => <option key={version} value={version}>גרסה {version}</option>)}
                </AdminSelect></label>
                <label>מתאריך<AdminInput type="date" value={fields.from} max={fields.to || undefined}
                    onChange={event => setFields({ ...fields, from: event.target.value })} /></label>
                <label>עד תאריך<AdminInput type="date" value={fields.to} min={fields.from || undefined}
                    onChange={event => setFields({ ...fields, to: event.target.value })} /></label>
                <label>ערוץ הפצה<AdminSelect value={fields.channel} onChange={event => setFields({ ...fields, channel: event.target.value })}>
                    <option value="">כל הערוצים</option><option value="none">ללא ערוץ</option>
                    {data.channels.map(channel => <option key={channel.id} value={channel.id}>{channel.label}</option>)}
                </AdminSelect></label>
                {data.segments.length > 0 && <details className={styles.segments}>
                    <summary>פילוח לפי מאפייני משיבים{query.segment.length > 0 && ` · ${query.segment.length} פעילים`}</summary>
                    <div className={styles.segmentFields}>{data.segments.map(field => {
                    const prefix = `${field.questionId}:`;
                    return <label key={field.questionId}>{field.label}<AdminSelect disabled={pendingVersion}
                        value={fields.segment.find(value => value.startsWith(prefix)) ?? ""}
                        onChange={event => {
                            const segment = fields.segment.filter(value => !value.startsWith(prefix));
                            if (event.target.value) segment.push(event.target.value);
                            setFields({ ...fields, segment });
                        }}>
                        <option value="">הכול</option>
                        {field.options.map(([id, label]) => <option key={id} value={prefix + id}>{label}</option>)}
                    </AdminSelect></label>;
                    })}</div>
                </details>}
                {questions && chapter && <>
                    <label>פרק<AdminSelect disabled={pendingVersion} value={chapter.id} onChange={event => {
                        setChapterId(event.target.value);
                        setQuestionId("");
                    }}>
                        {data.chapters.map(entry => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
                    </AdminSelect></label>
                    <label className={styles.question}>שאלה<AdminSelect aria-label="שאלה" disabled={pendingVersion} value={questionId} onChange={event => setQuestionId(event.target.value)}>
                        <option value="">בחירת שאלה</option>
                        {chapter.questions.map(entry => <option key={entry.id} value={entry.id}>{entry.prompt}</option>)}
                    </AdminSelect></label>
                </>}
                <div className={styles.actions}>
                    <AdminButton variant="primary" type="submit" disabled={loading}>הצגה</AdminButton>
                    <AdminButton disabled={loading} onClick={() => {
                        setFields(defaults); setChapterId(""); setQuestionId(""); request(defaults);
                    }}>ניקוי</AdminButton>
                </div>
            </form>
        </>}
        {error && <p role="alert">{error} <AdminButton onClick={() => request(query)}>ניסיון חוזר</AdminButton></p>}
        {loading && <p role="status">טוען תוצאות…</p>}
        {data && !loading && !error && (data.version === null ? <p>הסקר טרם פורסם.</p> : <>
            {!data.filtered && <p role="status">אין הגשות שמתאימות לפילוח שנבחר.</p>}
            {questions ? (data.question ? <section className={styles.panel}>
                <h2>{data.question.prompt}</h2>
                <Distribution data={data.question} page={textPage => request({ ...query, textPage })} />
            </section> : <p>בחרו פרק ושאלה ולחצו על ״הצגה״.</p>) : <div className={styles.overview}>
                {data.overview.map(item => <section key={item.distribution.id} className={styles.panel}>
                    <h2>{item.label}</h2><Distribution data={item.distribution} />
                </section>)}
                <section className={styles.panel}>
                    <h2>מגמת הגשות לאורך זמן</h2>
                    {data.trend.length > 0 ? <><p className={styles.counts}>בסיס האחוזים: {trendTotal} הגשות לפי הסינון.</p>
                        <SurveyBars label="הגשות לפי יום" rows={data.trend.map(entry => ({ label: entry.date, count: entry.count }))} denominator={trendTotal} />
                    </> : <p>אין הגשות להצגה.</p>}
                </section>
            </div>}
        </>)}
    </AdminDesignScope>;
}
