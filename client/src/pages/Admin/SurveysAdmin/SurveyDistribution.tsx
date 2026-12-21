import { useEffect, useRef, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import AdminPageHeader from "../../../components/AdminShell/AdminPageHeader";
import { AdminButton, AdminDesignScope, AdminDialog, AdminInput, AdminLink, AdminSelect, AdminTable } from "../../../components/AdminUI";
import {
    addSurveyChannel, getSurveyDistribution, setSurveyMeasurement, surveyAdminError, type SurveyDistributionSettings,
} from "../../../services/surveyAdminService";
import { surveyPublicUrl } from "../../../services/surveyService";
import SurveyBars from "./SurveyBars";
import SurveyManagementTabs from "./SurveyManagementTabs";
import adminStyles from "./SurveysAdmin.module.scss";
import styles from "./SurveyDistribution.module.scss";

const percent = new Intl.NumberFormat("he", { style: "percent", maximumFractionDigits: 1 });

function QrDialog({ url, filename, onClose }: { url: string; filename: string; onClose: () => void }) {
    const [src, setSrc] = useState("");
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        let mounted = true;
        void import("qrcode").then(({ toDataURL }) => toDataURL(url, {
            width: 512, margin: 4, errorCorrectionLevel: "M",
        })).then(result => {
            if (mounted) setSrc(result);
        }).catch(() => { if (mounted) setFailed(true); });
        return () => { mounted = false; };
    }, [url]);

    return <AdminDialog labelledBy="survey-qr-title" onClose={onClose}>
        <h2 id="survey-qr-title">קוד QR לסקר</h2>
        {src ? <img className={styles.qr} src={src} alt="קוד QR לפתיחת הסקר" width={224} height={224} />
            : failed ? <p role="alert">יצירת קוד ה־QR נכשלה.</p> : <p role="status">מכין קוד QR…</p>}
        <div className={styles.actions}>
            {src && <AdminLink href={src} download={filename}>הורדת QR</AdminLink>}
            <AdminButton data-dialog-initial-focus onClick={onClose}>סגירה</AdminButton>
        </div>
    </AdminDialog>;
}

export default function SurveyDistribution() {
    const { id = "" } = useParams();
    const [data, setData] = useState<SurveyDistributionSettings>();
    const [reload, setReload] = useState(0);
    const [version, setVersion] = useState<number>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [channelName, setChannelName] = useState("");
    const [channelCode, setChannelCode] = useState("");
    const [qr, setQr] = useState<{ url: string; filename: string }>();
    const locked = useRef(false);

    useEffect(() => {
        const controller = new AbortController();
        void getSurveyDistribution(id, controller.signal).then(result => {
            if (!controller.signal.aborted) setData(result);
        }).catch(failure => {
            if (!controller.signal.aborted) setError(surveyAdminError(failure, "טעינת נתוני ההפצה נכשלה."));
        });
        return () => controller.abort();
    }, [id, reload]);

    async function update(operation: () => Promise<void>, feedback: string) {
        if (locked.current) return;
        locked.current = true;
        setBusy(true);
        setError("");
        setNotice("");
        try {
            await operation();
            setNotice(feedback);
            setReload(value => value + 1);
        } catch (failure) {
            setError(surveyAdminError(failure, "השמירה נכשלה."));
        } finally {
            locked.current = false;
            setBusy(false);
        }
    }

    function createChannel(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        void update(async () => {
            await addSurveyChannel(id, channelName, channelCode);
            setChannelName("");
            setChannelCode("");
        }, "ערוץ ההפצה נוצר.");
    }

    function linkTools(slug: string, code?: string) {
        const url = surveyPublicUrl(slug, code);
        return <>
            <a className={styles.url} href={url} dir="ltr" target="_blank" rel="noreferrer">{url}</a>
            <div className={styles.actions}>
                <AdminButton onClick={() => {
                    void navigator.clipboard.writeText(url).then(() => {
                        setError(""); setNotice("הקישור הועתק.");
                    }).catch(() => setError("לא ניתן להעתיק אוטומטית. אפשר לסמן ולהעתיק את הכתובת."));
                }}>העתקת קישור</AdminButton>
                <AdminButton onClick={() => setQr({ url, filename: `${slug}${code ? `-${code}` : ""}-qr.png` })}>קוד QR</AdminButton>
            </div>
        </>;
    }

    const breakdown = data?.breakdown.find(entry => entry.version === version) ?? data?.breakdown[0];
    return <AdminDesignScope className={adminStyles.page}>
        <AdminPageHeader title={data ? `הפצה · ${data.name}` : "הפצת סקר"}
            actions={<AdminLink href="/admin/surveys">חזרה לסקרים</AdminLink>} />
        <SurveyManagementTabs id={id} />
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {!data && !error && <p role="status">טוען נתוני הפצה…</p>}
        {data && <>
            <section className={styles.section} aria-labelledby="survey-public-link">
                <h2 id="survey-public-link">קישור ציבורי</h2>
                {data.published ? linkTools(data.slug) : <p>הקישור וקוד ה־QR יהיו זמינים לאחר פרסום גרסה.</p>}
            </section>
            <section className={styles.section} aria-labelledby="survey-channels">
                <h2 id="survey-channels">ערוצי הפצה</h2>
                <form className={styles.form} onSubmit={createChannel}>
                    <label>שם הערוץ<AdminInput required maxLength={100} value={channelName} onChange={event => setChannelName(event.target.value)} /></label>
                    <label>קוד לקישור<AdminInput required dir="ltr" maxLength={64} pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                        placeholder="whatsapp" value={channelCode} onChange={event => setChannelCode(event.target.value)} /></label>
                    <AdminButton variant="primary" type="submit" disabled={busy}>יצירת ערוץ</AdminButton>
                </form>
                <AdminTable aria-label="ערוצי הפצה">
                    <thead><tr><th scope="col">ערוץ</th><th scope="col">הגשות</th><th scope="col">קישור וקוד QR</th></tr></thead>
                    <tbody>
                        <tr><th scope="row">ללא ערוץ</th><td>{data.withoutChannel}</td><td>—</td></tr>
                        {data.channels.map(channel => <tr key={channel.code}>
                            <th scope="row">{channel.name}<br /><bdi>{channel.code}</bdi></th>
                            <td>{channel.submissions}</td>
                            <td>{data.published ? linkTools(data.slug, channel.code) : "זמין לאחר פרסום"}</td>
                        </tr>)}
                    </tbody>
                </AdminTable>
            </section>
            <section className={styles.section} aria-labelledby="survey-measurement">
                <h2 id="survey-measurement">מדידת נטישה</h2>
                <label className={styles.toggle}>
                    <input type="checkbox" checked={data.measureAbandonment} disabled={busy}
                        onChange={event => {
                            const enabled = event.target.checked;
                            void update(async () => {
                                await setSurveyMeasurement(id, enabled);
                                setData(previous => previous && { ...previous, measureAbandonment: enabled });
                            }, enabled ? "מדידת הנטישה הופעלה." : "מדידת הנטישה כובתה.");
                        }} />
                    הפעלת מדידה לאחר אישור מדיניות הפרטיות
                </label>
                <p className={styles.explanation}>מילוי מתחיל במענה לשאלה או במעבר פרק. ניסיון שהתחיל וטרם הוגש נספר כנטישה אחרי {data.inactivityHours} שעות ללא פעילות. בחזרה מאותו דפדפן, אם הטיוטה נשמרה, הניסיון חוזר למצב בתהליך. שיעור ההתחלה מחושב מתוך הפתיחות, ושאר השיעורים מתוך ההתחלות.</p>
                <dl className={styles.metrics}>
                    <div><dt>פתיחות</dt><dd>{data.opened ?? data.started}</dd></div>
                    <div><dt>התחלות</dt><dd>{data.started}</dd></div>
                    <div><dt>השלמות</dt><dd>{data.complete}</dd></div>
                    <div><dt>שיעור התחלה</dt><dd>{(data.opened ?? data.started) ? percent.format(data.started / (data.opened ?? data.started)) : "—"}</dd></div>
                    <div><dt>שיעור השלמה</dt><dd>{data.started ? percent.format(data.complete / data.started) : "—"}</dd></div>
                    <div><dt>בתהליך</dt><dd>{data.inProgress}</dd></div>
                    <div><dt>נטישות</dt><dd>{data.abandoned}</dd></div>
                    <div><dt>שיעור נטישה</dt><dd>{data.started ? percent.format(data.abandoned / data.started) : "—"}</dd></div>
                    <div><dt>שיעור בתהליך</dt><dd>{data.started ? percent.format(data.inProgress / data.started) : "—"}</dd></div>
                </dl>
                {(data.opened ?? data.started) === 0 && <p>עדיין אין ניסיונות שנמדדו.</p>}
                {data.started > 0 && breakdown && <>
                    <div className={styles.actions}>
                        <h3>נטישות לפי פרק אחרון</h3>
                        <AdminSelect aria-label="גרסה למדידת נטישה" value={breakdown.version} onChange={event => setVersion(Number(event.target.value))}>
                            {data.breakdown.map(entry => <option key={entry.version} value={entry.version}>גרסה {entry.version}</option>)}
                        </AdminSelect>
                    </div>
                    <SurveyBars label="נטישות לפי פרק אחרון"
                        rows={breakdown.chapters.map(chapter => ({ label: chapter.title, count: chapter.count }))} />
                </>}
            </section>
        </>}
        {qr && <QrDialog {...qr} onClose={() => setQr(undefined)} />}
    </AdminDesignScope>;
}
