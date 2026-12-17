import InfantTermsSummary from '../../../DaycareOnboarding/components/InfantTermsSummary';
import type { InfantJoinMode, InfantTermsSnapshot } from '../../../../types/daycareInfantTerms';
import { useEffect, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import axios from 'axios';
import { AdminBadge, AdminButton, AdminCard, AdminConfirmDialog, AdminDesignScope, AdminDialog, AdminInput, AdminSelect } from '../../../../components/AdminUI';
import { getInfantAgreementPreview, getRegistrationSettings, saveRegistrationSettings } from '../../../../services/daycareRegistrationSettingsService';
import type { RegistrationSettings, RegistrationSettingsResult } from '../../../../types/daycareRegistrationSettings';
import styles from './RegistrationSettingsEditor.module.scss';
import { settingsChanges, validateRegistrationDraft } from './registrationSettingsUtils';

const days = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
export default function RegistrationSettingsEditor() {
    const [base, setBase] = useState<RegistrationSettingsResult | null>(null);
    const [draft, setDraft] = useState<RegistrationSettings | null>(null);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [saving, setSaving] = useState(false);
    const [preview, setPreview] = useState(false);
    const [agreementMode, setAgreementMode] = useState<InfantJoinMode>();
    const [agreement, setAgreement] = useState<InfantTermsSnapshot>();
    const [agreementError, setAgreementError] = useState(false);
    useEffect(() => {
        if (!agreementMode) return;
        const controller = new AbortController();
        void getInfantAgreementPreview(agreementMode, controller.signal).then(setAgreement).catch(() => {
            if (!controller.signal.aborted) setAgreementError(true);
        });
        return () => controller.abort();
    }, [agreementMode]);
    function chooseAgreement(mode?: InfantJoinMode) {
        setAgreement(undefined);
        setAgreementError(false);
        setAgreementMode(mode);
    }
    const [confirmation, setConfirmation] = useState<'close' | 'reload' | null>(null);
    const changes = base && draft ? settingsChanges(base.settings, draft) : {};
    const edited = Object.keys(changes).length > 0;
    const validation = draft ? validateRegistrationDraft(draft) : '';
    const blocker = useBlocker(edited || saving);
    useEffect(() => {
        const controller = new AbortController();
        getRegistrationSettings(controller.signal).then(result => { setBase(result); setDraft(structuredClone(result.settings)); }).catch(e => { if (!axios.isCancel(e)) setError('טעינת ההגדרות נכשלה. ניתן לנסות שוב.'); });
        return () => controller.abort();
    }, []);
    useEffect(() => {
        if (!edited && !saving) return;
        const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
        window.addEventListener('beforeunload', handler);
        return () => window.removeEventListener('beforeunload', handler);
    }, [edited, saving]);
    async function reload() {
        try { const result = await getRegistrationSettings(); setBase(result); setDraft(structuredClone(result.settings)); setError(''); setNotice('ההגדרות נטענו מחדש.'); }
        catch { setError('טעינת ההגדרות נכשלה. נסו שוב.'); }
        setConfirmation(null);
    }
    function update<K extends keyof RegistrationSettings>(key: K, value: RegistrationSettings[K]) { setDraft(previous => previous ? { ...previous, [key]: value } : previous); setNotice(''); }
    function term<K extends keyof RegistrationSettings['financialTerms']>(key: K, value: RegistrationSettings['financialTerms'][K]) { if (draft) update('financialTerms', { ...draft.financialTerms, [key]: value }); }
    async function save() {
        if (!base || !draft || validation || saving) return;
        setSaving(true); setError(''); setNotice('');
        try {
            const result = await saveRegistrationSettings(base.settings.revision, changes);
            setBase(result); setDraft(structuredClone(result.settings)); setNotice('ההגדרות נשמרו. המידע הציבורי יתעדכן מהשרת.');
        } catch (e) {
            setError(axios.isAxiosError(e) && e.response?.status === 409 ? 'ההגדרות השתנו בחלון אחר. השינויים שלכם נשמרו בטופס. טענו מחדש ובצעו את השינוי שוב.' : axios.isAxiosError(e) && typeof e.response?.data?.message === 'string' ? e.response.data.message : 'שמירת ההגדרות נכשלה. השינויים נשארו בטופס.');
        } finally { setSaving(false); setConfirmation(null); }
    }
    const input = <K extends keyof RegistrationSettings>(key: K, label: string, type = 'text') => draft && <label>{label}<AdminInput type={type} disabled={saving} value={String(draft[key] ?? '')} onChange={e => update(key, (type === 'number' ? Number(e.target.value) : e.target.value) as RegistrationSettings[K])} dir={['number', 'month'].includes(type) || ['whatsappE164','offerId','openingCycleId','schoolYear'].includes(key) ? 'ltr' : undefined} /></label>;
    const check = (label: string, value: boolean, onChange: (v: boolean) => void) => <label className={styles.check}><AdminInput type="checkbox" disabled={saving} checked={value} onChange={e => onChange(e.target.checked)} />{label}</label>;
    return <AdminDesignScope><AdminCard className={styles.card}>
        <details><summary className={styles.summary}><strong>פרטי המעון וההרשמה באתר</strong><AdminBadge tone={edited ? 'warning' : base?.initialized ? 'success' : 'neutral'}>{edited ? 'שינויים שלא נשמרו' : base?.initialized ? `גרסה ${base.settings.revision}` : 'טרם אותחל'}</AdminBadge></summary>
            {!draft ? <p role="status">{error || 'טוען הגדרות...'}</p> : <form className={styles.editor} noValidate onSubmit={e => { e.preventDefault(); if (base?.settings.registrationOpen && !draft.registrationOpen) setConfirmation('close'); else void save(); }} aria-busy={saving}>
                <p className={styles.info}>הגדרות לקבוצת התינוקות החדשה. שמירה אינה משנה תיקים, הסכמים, חיובים או תחזיות קיימים. המידע הציבורי מתעדכן לאחר שמירה.</p>
                <div className={styles.grid}>
                    <fieldset><legend>מחיר וקבוצת גיל</legend><div className={styles.fields}>
                        {input('monthlyPrice', 'מחיר חודשי · ₪', 'number')}
                        {check('הצגת המחיר באתר', draft.showPrice, v => update('showPrice', v))}
                        {input('ageMinMonths', 'גיל מינימלי · חודשים', 'number')}{input('ageMaxMonths', 'גיל מרבי · חודשים', 'number')}
                    </div></fieldset>
                    <fieldset><legend>פרסום והרשמה</legend><div className={styles.fields}>
                        {check('ההרשמה פתוחה לפניות חדשות', draft.registrationOpen, v => update('registrationOpen', v))}
                        <label>סטטוס רישיון<AdminSelect disabled={saving} value={draft.licenseStatus} onChange={e => update('licenseStatus', e.target.value as RegistrationSettings['licenseStatus'])}><option value="licensed">מעון בעל רישיון</option><option value="pending">בתהליך רישוי</option><option value="unlicensed">ללא רישיון</option></AdminSelect></label>
                        {input('expectedOpeningMonth', 'חודש פתיחה צפוי', 'month')}
                        <label>תאריך פתיחה מדויק · אופציונלי<AdminInput type="date" disabled={saving} value={draft.exactOpeningDate ?? ''} onChange={e => update('exactOpeningDate', e.target.value || null)} /></label>
                    </div></fieldset>
                    <fieldset><legend>כתובת ויצירת קשר</legend><div className={styles.stack}>{input('address', 'כתובת')}{input('whatsappE164', 'וואטסאפ ציבורי · פורמט בינלאומי')}<p className={styles.help}>מספרי ההתראות הפנימיות למנהל לא משתנים.</p></div></fieldset>
                    <fieldset><legend>ימי ושעות פעילות</legend><div className={styles.hours}>
                        {draft.weeklyHours.map((h, index) => <div className={styles.day} key={h.day}>{check(days[h.day], h.open !== null, enabled => update('weeklyHours', draft.weeklyHours.map((day, i) => i === index ? { ...day, open: enabled ? '07:30' : null, close: enabled ? '16:00' : null } : day)))}
                            <AdminInput aria-label={`תחילת פעילות ${days[h.day]}`} type="time" dir="ltr" disabled={saving || h.open === null} value={h.open ?? ''} onChange={e => update('weeklyHours', draft.weeklyHours.map((day,i) => i === index ? { ...day, open: e.target.value } : day))} />
                            <AdminInput aria-label={`סיום פעילות ${days[h.day]}`} type="time" dir="ltr" disabled={saving || h.open === null} value={h.close ?? ''} onChange={e => update('weeklyHours', draft.weeklyHours.map((day,i) => i === index ? { ...day, close: e.target.value } : day))} /></div>)}
                    </div></fieldset>
                </div>
                <details className={styles.terms}><summary>תנאים כספיים נוספים ומזהי המחזור</summary><div className={styles.fields}>
                    {check('המחיר כולל דמי שכלול', draft.financialTerms.includesEnrichmentFee, v => term('includesEnrichmentFee', v))}
                    {check('המקדמה מתקזזת מהחודש הראשון', draft.financialTerms.depositCreditedToFirstMonth, v => term('depositCreditedToFirstMonth', v))}
                    <label>סכום מקדמה · ₪<AdminInput type="number" disabled={saving} value={draft.financialTerms.depositAmount} onChange={e => term('depositAmount', Number(e.target.value))} /></label>
                    <label>מספר חודשי חיוב · אפשר להשאיר ריק<AdminInput type="number" disabled={saving} value={draft.financialTerms.billingMonths ?? ''} onChange={e => term('billingMonths', e.target.value === '' ? null : Number(e.target.value))} /></label>
                    <label>סיום תקופת ההסכם<AdminInput type="date" disabled={saving} value={draft.financialTerms.contractEndDate ?? ''} onChange={e => term('contractEndDate', e.target.value)} /></label>{input('offerId', 'מזהה הצעה')}{input('openingCycleId', 'מזהה מחזור')}{input('schoolYear', 'שנת לימודים')}
                </div><p className={styles.help}>חודש כניסה חלקי: חיוב לפי ימים קלנדריים כולל יום הכניסה. המקדמה חלה רק בהצטרפות לקראת הפתיחה ומתקזזת מהחודש הראשון. מספר החיובים נגזר מתאריך הכניסה עד סוף אוגוסט. מחיר מתקבע בפתיחת תיק. תנאים קיימים נשמרים. אין חישוב מחיר שנתי.</p></details>
                {validation && <p className={styles.error} role="alert">{validation}</p>}
                <div className={styles.actions}><AdminButton variant="primary" type="submit" disabled={saving || !!validation || (!!base?.initialized && !edited)}>{saving ? 'שומר...' : base?.initialized ? 'שמירת הגדרות' : 'אתחול ושמירת הגדרות'}</AdminButton><AdminButton disabled={saving || !!validation} onClick={() => setPreview(true)}>תצוגה מקדימה</AdminButton><AdminButton disabled={saving || edited} onClick={() => chooseAgreement('beforeOpening')}>טיוטת הסכם לתינוקות</AdminButton><AdminButton disabled={saving} onClick={() => edited ? setConfirmation('reload') : void reload()}>טעינה מחדש</AdminButton></div>
            </form>}
            {error && <p role="alert" className={styles.error}>{error}</p>}{notice && <p role="status">{notice}</p>}
            {!draft && <AdminButton onClick={() => void reload()}>ניסיון נוסף</AdminButton>}
        </details>
    </AdminCard>
    <AdminConfirmDialog open={confirmation !== null} title={confirmation === 'close' ? 'סגירת הרשמה לפניות חדשות?' : 'לטעון מחדש ולוותר על השינויים?'} message={confirmation === 'close' ? 'פניות ציבוריות חדשות ייחסמו מיד. טיפול בפניות ובתיקים קיימים יישאר פעיל.' : 'השינויים שלא נשמרו יוחלפו בהגדרות האחרונות מהשרת.'} confirmLabel={confirmation === 'close' ? 'סגירת הרשמה ושמירה' : 'טעינה מחדש'} busy={saving} onClose={() => setConfirmation(null)} onConfirm={() => { if (confirmation === 'close') void save(); else void reload(); }} />
    <AdminConfirmDialog open={blocker.state === 'blocked'} title="יש שינויים שלא נשמרו" message={saving ? 'שמירה מתבצעת. המתינו לסיום לפני יציאה.' : 'יציאה תבטל את השינויים שלא נשמרו.'} busy={saving} confirmLabel="יציאה ללא שמירה" onClose={() => { if (blocker.state === 'blocked') blocker.reset(); }} onConfirm={() => { if (!saving && blocker.state === 'blocked') blocker.proceed(); }} />
    {preview && draft && <AdminDialog labelledBy="registration-settings-preview-title" onClose={() => setPreview(false)}><div className={styles.preview}><h2 id="registration-settings-preview-title">תצוגה מקדימה של המידע הציבורי</h2><p>טיוטה בלבד · לא נשמר ולא פורסם</p><dl><dt>קבוצת גיל</dt><dd>{draft.ageMinMonths}–{draft.ageMaxMonths} חודשים</dd><dt>רישיון</dt><dd>{draft.licenseStatus === 'licensed' ? 'מעון בעל רישיון' : draft.licenseStatus === 'pending' ? 'בתהליך רישוי' : 'ללא רישיון'}</dd><dt>כתובת</dt><dd>{draft.address}</dd><dt>פתיחה צפויה</dt><dd>{draft.expectedOpeningMonth}</dd>{draft.showPrice && <><dt>מחיר חודשי</dt><dd>{draft.monthlyPrice.toLocaleString('he-IL')} ₪</dd></>}<dt>הרשמה</dt><dd>{draft.registrationOpen ? 'פתוחה' : 'סגורה לפניות חדשות'}</dd><dt>וואטסאפ</dt><dd dir="ltr">{draft.whatsappE164}</dd><dt>שעות פעילות</dt><dd>{draft.weeklyHours.map(h => <div key={h.day}>{days[h.day]}: {h.open ? <bdi>{h.open}–{h.close}</bdi> : 'סגור'}</div>)}</dd></dl><AdminButton onClick={() => setPreview(false)}>סגירת תצוגה מקדימה</AdminButton></div></AdminDialog>}
    {agreementMode && <AdminDialog labelledBy="infant-agreement-preview-title" onClose={() => chooseAgreement()}>
        <h2 id="infant-agreement-preview-title">טיוטת הסכם לתינוקות</h2>
        <p>טיוטה לבדיקה לפי הגדרות המעון, ללא יצירת תיק.</p>
        <label>סוג הצטרפות<AdminSelect value={agreementMode} onChange={event =>
            chooseAgreement(event.target.value === 'activeGroup' ? 'activeGroup' : 'beforeOpening')}>
            <option value="beforeOpening">לקראת הפתיחה</option>
            <option value="activeGroup">לקבוצה פעילה</option>
        </AdminSelect></label>
        {agreement ? <InfantTermsSummary terms={agreement} plan={[]} />
            : agreementError ? <p role="alert">טעינת טיוטת ההסכם נכשלה.</p> : <p role="status">טוען טיוטה…</p>}
        <AdminButton onClick={() => chooseAgreement()}>סגירה</AdminButton>
    </AdminDialog>}
    </AdminDesignScope>;
}
