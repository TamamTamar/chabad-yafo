import InfantTermsSummary from '../../../DaycareOnboarding/components/InfantTermsSummary';
import { AdminButton, AdminInput } from "../../../../components/AdminUI";
import { useEffect, useState } from "react";
import {
    getAdminInfantCollectionState, type InfantCollectionState,
    setInfantEntryDate,
    getAdminTuitionPaymentHistory,
    updateAdminTuitionPayment,
    type DaycarePaymentHistoryItem,
} from "../../../../services/daycareOnboardingService";
import type { AdminDaycareOnboarding } from "../../../../types/daycareOnboarding";
import { formatDate } from "../daycareOnboardingAdminUtils";
import styles from "../DaycareOnboardingAdmin.module.scss";

type Props = {
    onboarding: AdminDaycareOnboarding;
    onUpdated: (value: AdminDaycareOnboarding) => void;
    onNotice: (value: string) => void;
    onError: (value: string) => void;
};

const TuitionPaymentAdmin = ({ onboarding, onUpdated, onNotice, onError }: Props) => {
    const [monthly, setMonthly] = useState(String(onboarding.tuitionPayment.monthlyTuitionAmount));
    const [infantCollection,setInfantCollection] = useState<InfantCollectionState | null>(null);
    const [entryDate, setEntryDate] = useState("");
    const [busy, setBusy] = useState(false);
    const [history, setHistory] = useState<DaycarePaymentHistoryItem[]>([]);

    useEffect(() => {
        if(onboarding.infantTerms) {void getAdminInfantCollectionState(onboarding.id).then(setInfantCollection).catch(()=>setInfantCollection(null));return;}
        void getAdminTuitionPaymentHistory(onboarding.id)
            .then(setHistory)
            .catch(() => setHistory([]));
    }, [onboarding.id, onboarding.infantTerms, onboarding.tuitionPayment.transactionId]);

    const save = async () => {
        setBusy(true);
        onError("");
        try {
            const updated = await updateAdminTuitionPayment(onboarding.id, {
                monthlyTuitionAmount: Number(monthly),
            });
            onUpdated(updated);
            onNotice("הגדרות שכר הלימוד נשמרו");
        } catch {
            onError("שמירת הגדרות שכר הלימוד נכשלה");
        } finally {
            setBusy(false);
        }
    };

    if (onboarding.infantTerms) return <section className={styles.controlSection}>
        <InfantTermsSummary className="" terms={onboarding.infantTerms} plan={onboarding.billingPlan ?? []} />
        <p>{infantCollection ? infantCollection.ready ? "פעולות הגבייה הנדרשות הושלמו; חיובים עתידיים בהוראת הקבע אינם מסומנים כשולמו." : `פעולות שאושרו: ${infantCollection.confirmed.map(p=>({deposit:"מקדמה",firstMonth:"יתרת חודש כניסה",recurring:"הקמת הוראת קבע"})[p]).join(", ") || "אין עדיין"}` : "מצב גבייה טרם נטען."}</p>
        {!onboarding.infantTerms.entryDate && <form onSubmit={event=>{event.preventDefault();setBusy(true);void setInfantEntryDate(onboarding.id,entryDate).then(onUpdated).catch(()=>onError('לא ניתן לקבוע תאריך כניסה. אם המקדמה גבוהה מהחיוב הראשון נדרשת החלטה לפני המשך.')).finally(()=>setBusy(false));}}><label>תאריך כניסה למעון<AdminInput type="date" required value={entryDate} onChange={event=>setEntryDate(event.target.value)} disabled={busy}/></label><AdminButton type="submit" disabled={busy || !entryDate}>שמירת תאריך כניסה</AdminButton><p>המחיר, סוג ההצטרפות והמקדמה המקוריים נשמרים. תאריך הכניסה ניתן לקביעה פעם אחת, לפני הכנת גבייה.</p></form>}
    </section>;
    const payment = onboarding.tuitionPayment;
    return (
        <section className={styles.controlCard} id="tuition-payment-admin">
            <h2 className={styles.controlTitle}>שכר לימוד והוראת קבע</h2>
            <div className={styles.tuitionAdminGrid}>
                <label className={styles.fieldLabel}>
                    שכר לימוד חודשי (₪)
                    <input className={styles.linkInput} type="number" min="1" step="0.01" value={monthly} disabled={payment.status === "active"} onChange={(event) => setMonthly(event.target.value)} />
                </label>
            </div>
            <dl className={styles.identityDetails}>
                <div className={styles.identityDetailItem}><dt className={styles.identityDetailLabel}>סטטוס</dt><dd className={styles.identityDetailValue}>{payment.status === "active" ? "הוראת קבע פעילה" : "ממתין להקמת הוראת קבע"}</dd></div>
                <div className={styles.identityDetailItem}><dt className={styles.identityDetailLabel}>סכום חודשי</dt><dd className={styles.identityDetailValue}>₪{payment.monthlyTuitionAmount.toLocaleString("he-IL")}</dd></div>
                <div className={styles.identityDetailItem}><dt className={styles.identityDetailLabel}>מועד הקמה</dt><dd className={styles.identityDetailValue}>{formatDate(payment.establishedAt)}</dd></div>
                <div className={styles.identityDetailItem}><dt className={styles.identityDetailLabel}>מזהה עסקה</dt><dd className={styles.identityDetailValue}>{payment.transactionId ?? "-"}</dd></div>
            </dl>
            <div className={styles.linkActions}>
                <button className={styles.primaryButton} type="button" disabled={busy || payment.status === "active"} onClick={() => void save()}>שמירת שכר הלימוד</button>
            </div>
            <p className={styles.helperText}>ההורה מקים פעם אחת הוראת קבע ל־12 חיובים חודשיים. לאחר ההקמה לא ניתן לשנות כאן את הסכום של ההוראה הפעילה.</p>
            {history.length > 0 ? (
                <details className={styles.correctionPanel}>
                    <summary className={styles.correctionSummary}>היסטוריית עסקאות ({history.length})</summary>
                    <div className={styles.paymentHistoryList}>
                        {history.map((item) => (
                            <div className={styles.paymentHistoryItem} key={item._id}>
                                <strong>הוראת קבע - 12 חודשים</strong>
                                <span>סכום חודשי: ₪{item.requestedAmount.toLocaleString("he-IL")}</span>
                                <span>סטטוס: {item.status === "confirmed" ? "פעילה" : item.status === "failed" ? "נכשלה" : "ממתינה"}</span>
                                <span>תאריך: {formatDate(item.paidAt ?? item.createdAt)}</span>
                                <span>עסקה: {item.externalTransactionId ?? "-"}</span>
                            </div>
                        ))}
                    </div>
                </details>
            ) : null}
        </section>
    );
};

export default TuitionPaymentAdmin;
