import { useState, type FormEvent } from "react";
import { UsersRound, PhoneCall, HeartHandshake, CircleCheck } from "lucide-react";
import { DAYCARE_OPENING } from "../../../../config/daycareOpening";
import { AdminButton, AdminDialog, AdminInput } from "../../../../components/AdminUI";
import { updateDaycareOpeningTarget } from "../daycareAdminService";
import styles from "./DaycareDashboard.module.scss";
import type { DaycareOverview } from "../types";

type Props = { overview: DaycareOverview | null; onChanged?: () => void | Promise<void> };

const DaycareDashboard = ({ overview, onChanged }: Props) => {
    const [editing, setEditing] = useState(false);
    const [draftTarget, setDraftTarget] = useState("");
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState("");
    const [feedback, setFeedback] = useState("");
    const target = overview?.openingTargetChildren;
    const actual = overview?.actualRegistrations;
    const hasProgress = target != null && target > 0 && actual != null;
    const unavailable = "המידע אינו זמין";
    const metrics = [
        { label: "מתעניינים פעילים", value: overview?.interestedCount, icon: UsersRound, tone: "info" },
        { label: "פניות חדשות הממתינות לשיחה", value: overview?.newInquiriesCount, icon: PhoneCall, tone: "warning" },
        { label: "משפחות שרוצות להירשם", value: overview?.readyToRegisterFamiliesCount, icon: HeartHandshake, tone: "info" },
        { label: "הרשמות סופיות מול יעד הפתיחה", value: hasProgress ? <bdi>{actual} / {target}</bdi> : undefined, icon: CircleCheck, tone: "success" },
    ];
    const saveTarget = async (event: FormEvent) => {
        event.preventDefault();
        if (saving) return;
        const value = Number(draftTarget);
        if (!Number.isSafeInteger(value) || value < 1) { setSaveError("יש להזין יעד חיובי במספר תינוקות שלם"); return; }
        setSaving(true); setSaveError("");
        try { await updateDaycareOpeningTarget(value); }
        catch { setSaveError("לא הצלחנו לשמור את היעד. נסו שוב."); setSaving(false); return; }
        try { await onChanged?.(); setFeedback("יעד ההרשמות נשמר"); }
        catch { setFeedback("היעד נשמר. רעננו את העמוד כדי לראות את המדדים המעודכנים."); }
        finally { setEditing(false); setSaving(false); }
    };
    return <section className={styles.dashboard} aria-labelledby="daycare-dashboard">
        <header className={styles.heading}>
            <div>
                <h2 id="daycare-dashboard">גיוס משפחות לקראת הפתיחה</h2>
                <p>מחזור הפתיחה הנוכחי · צפי פתיחה: {overview?.targetOpeningDate ?? DAYCARE_OPENING.label}</p>
            </div>
            <AdminButton disabled={!overview || saving} onClick={() => {
                setDraftTarget(String(target)); setSaveError(""); setFeedback(""); setEditing(true);
            }}>עריכת יעד ההרשמות</AdminButton>
        </header>
        <dl className={styles.metrics}>{metrics.map(metric => <div key={metric.label} data-tone={metric.tone}>
            <dt><span className={styles.metricIcon} aria-hidden="true"><metric.icon size={20} strokeWidth={1.6} /></span>{metric.label}</dt>
            <dd className={metric.value == null ? styles.unavailable : undefined}>{metric.value ?? unavailable}</dd>
        </div>)}</dl>
        {hasProgress && <div className={styles.progress}>
            <div><strong>{actual} מתוך {target} תינוקות נרשמו</strong><span>{Math.min(100, Math.round(actual / target * 100))}% מהיעד</span></div>
            <progress aria-label="התקדמות ליעד ההרשמות" aria-valuetext={`${actual} מתוך ${target} תינוקות`} max={target} value={actual} />
            <p>{actual >= target ? "יעד ההרשמות הושג" : `עוד ${target - actual} הרשמות סופיות להשלמת היעד`}</p>
        </div>}
        {feedback && <p className={styles.feedback} role="status">{feedback}</p>}
        {editing && <AdminDialog labelledBy="opening-target-title" onClose={() => { if (!saving) setEditing(false); }}>
            <h2 id="opening-target-title">יעד ההרשמות לפתיחה</h2>
            <form className={styles.targetForm} noValidate onSubmit={event => { void saveTarget(event); }}>
                <label>מספר תינוקות ליעד הפתיחה
                    <AdminInput data-dialog-initial-focus type="number" min={1} step={1} disabled={saving} value={draftTarget} onChange={event => setDraftTarget(event.target.value)} aria-invalid={Boolean(saveError)} aria-describedby="opening-target-error" />
                </label>
                <p>היעד נשמר בהגדרות המעון. שינוי היעד אינו משנה פניות או נתונים כספיים.</p>
                {saveError && <p id="opening-target-error" role="alert">{saveError}</p>}
                <div className={styles.targetActions}>
                    <AdminButton disabled={saving} onClick={() => setEditing(false)}>ביטול</AdminButton>
                    <AdminButton variant="primary" type="submit" disabled={saving}>{saving ? "שומר..." : "שמירת יעד ההרשמות"}</AdminButton>
                </div>
            </form>
        </AdminDialog>}
    </section>;
};
export default DaycareDashboard;
