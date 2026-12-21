import { useState } from "react";
import { useWatch } from "react-hook-form";
import { X } from "lucide-react";
import {
    AdminButton, AdminChoiceGroup, AdminConditionalField, AdminDialog, AdminFormAction, AdminFormLayout,
    AdminFormSummary, AdminInput, AdminQuestion, AdminSelect, AdminTextarea,
} from "../../../../components/AdminUI";
import { daycareMonthTuitionCents } from "../../../../../../server/src/services/daycareMonthProration";
import type { useDaycareRegistrations } from "./useDaycareRegistrations";
import styles from "./InfantOnboardingDialog.module.scss";

type Model = ReturnType<typeof useDaycareRegistrations>;
const formatMoney = (value: number) => `${value.toLocaleString("he-IL", { maximumFractionDigits: 2 })} ₪`;
const money = (value: number) => <bdi>{formatMoney(value)}</bdi>;
const formatDate = (value: string) => value.split("-").reverse().join(".");

function firstMonth(entryDate: string, endDate: string, monthlyPrice: number) {
    if (!/^20\d{2}-\d{2}-\d{2}$/.test(entryDate) || entryDate > endDate) return null;
    const [year, month, day] = entryDate.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.toISOString().slice(0, 10) !== entryDate) return null;
    const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const billableDays = days - day + 1;
    return { days, billableDays, cents: daycareMonthTuitionCents(monthlyPrice, billableDays, days) };
}

export default function InfantOnboardingDialog({ model, draft }: { model: Model; draft: NonNullable<Model["draft"]> }) {
    const { register, control, setValue, caseSettings, creating, families, familiesLoading, familiesError, loadFamilies,
        createFormErrors, createError, setDraft, handleSubmit, handleCreate, familyMatchesPhone, familyOptionLabel } = model;
    const [hasDate, setHasDate] = useState(false);
    const [linkFamily, setLinkFamily] = useState(false);
    const [editYear, setEditYear] = useState(false);
    const [editNote, setEditNote] = useState(false);
    const [entryDate, joinMode, schoolYear, internalNote, familyId] = useWatch({
        control, name: ["entryDate", "joinMode", "schoolYear", "internalNote", "existingFamilyId"],
    });
    const settings = caseSettings?.openingCycleId === draft.openingCycle ? caseSettings : null;
    const deposit = settings?.financialTerms.depositAmount;
    const amount = joinMode === "activeGroup" ? 0 : joinMode === "beforeOpening" ? deposit : undefined;
    const month = settings && entryDate
        ? firstMonth(entryDate, settings.financialTerms.contractEndDate ?? "2027-08-31", settings.monthlyPrice)
        : null;
    const family = families.find(item => item.id === familyId);
    const showYear = editYear || Boolean(createFormErrors.schoolYear);
    const close = () => setDraft(null);

    return <AdminDialog labelledBy="infant-onboarding-title" onClose={close} className={styles.dialog}>
        <header className={styles.header}>
            <div>
                <h2 id="infant-onboarding-title" tabIndex={-1} data-dialog-initial-focus>פתיחת תיק לקבוצת התינוקות</h2>
                <p>{draft.parentName} · <bdi>{draft.phone}</bdi> · {draft.childAge || "גיל לא צוין"} · {draft.sourceLabel}</p>
            </div>
            <AdminButton variant="navigation" className={styles.close} onClick={close} aria-label="סגירת חלון פתיחת תיק"><X size={20} /></AdminButton>
        </header>
        <form className={styles.form} noValidate aria-busy={creating} onSubmit={handleSubmit(handleCreate)}>
            <AdminFormLayout
                summary={<AdminFormSummary title="מה יישמר בתיק" highlighted={[
                    { label: "שכר לימוד חודשי", value: settings ? money(settings.monthlyPrice) : "לא זמין", emphasis: true },
                    { label: month ? `לחודש הראשון · ${month.billableDays} מתוך ${month.days} ימים` : "לחודש הראשון",
                        value: month ? money(month.cents / 100) : entryDate ? "סכום לא זמין" : "ייקבע לאחר בחירת תאריך" },
                    { label: "מקדמה", value: amount === undefined ? "לפי המסלול" : amount ? money(amount) : "ללא מקדמה" },
                    ...(month && amount && month.cents >= amount * 100
                        ? [{ label: "יתרה לחודש הראשון לאחר קיזוז", value: money((month.cents - amount * 100) / 100) }]
                        : []),
                ]} rows={[
                    { label: "תאריך כניסה", value: entryDate ? <bdi>{formatDate(entryDate)}</bdi> : "ייקבע בהמשך" },
                    { label: "מסלול", value: joinMode === "beforeOpening" ? "לקראת פתיחת הקבוצה" : joinMode === "activeGroup" ? "קבוצה פעילה" : "טרם נבחר" },
                    { label: "שנת לימודים", value: <bdi>{schoolYear || "טרם נקבעה"}</bdi> },
                    { label: "קישור למשפחה", value: family ? familyOptionLabel(family) : "ללא קישור" },
                ]}><p>יוכנו טיוטת הסכם וקישור להורה. חתימה וגבייה חסומות.</p></AdminFormSummary>}
                actions={<>
                    <AdminButton onClick={close}>ביטול</AdminButton>
                    <AdminButton variant="primary" type="submit" aria-busy={creating}
                        disabled={creating || familiesLoading || Boolean(familiesError)}>
                        {creating ? "יוצר תיק וקישור..." : "יצירת תיק וקישור להורה"}
                    </AdminButton>
                </>}
            >
                <fieldset className={styles.controls} disabled={creating}>
                    <AdminQuestion title="האם כבר נקבע תאריך כניסה?">{() => <>
                        <AdminChoiceGroup name="infant-entry-choice" value={hasDate ? "known" : "later"} options={[
                            { value: "known", label: "כן, יש תאריך" }, { value: "later", label: "ייקבע בהמשך" },
                        ]} onChange={value => {
                            setHasDate(value === "known");
                            if (value === "later") setValue("entryDate", "");
                        }} />
                        <AdminConditionalField visible={hasDate} compact>
                            <label>תאריך כניסה מתוכנן · אופציונלי<AdminInput type="date" {...register("entryDate")} /></label>
                        </AdminConditionalField>
                    </>}</AdminQuestion>
                    <AdminQuestion title="איך מצטרפים לקבוצה?" error={createFormErrors.joinMode?.message}
                        hint={settings?.exactOpeningDate ? `פתיחת הקבוצה: ${formatDate(settings.exactOpeningDate)}. אפשר לשנות את ההצעה.` : undefined}>
                        {descriptionId => <>
                            <input type="hidden" {...register("joinMode", { required: "יש לבחור סוג הצטרפות" })} />
                            <AdminChoiceGroup stacked name="infant-join-choice" value={joinMode} describedBy={descriptionId}
                                invalid={Boolean(createFormErrors.joinMode)} options={[
                                    { value: "beforeOpening", label: "לקראת פתיחת הקבוצה",
                                        hint: deposit ? `מקדמה של ${formatMoney(deposit)} מתקזזת משכר הלימוד לחודש הראשון.` : deposit === 0 ? "ללא מקדמה." : undefined },
                                    { value: "activeGroup", label: "לקבוצה שכבר פעילה", hint: "ללא מקדמה. חודש ראשון חלקי מחושב לפי ימי החודש." },
                                ]} onChange={value => setValue("joinMode", value, { shouldDirty: true, shouldValidate: true })} />
                        </>}
                    </AdminQuestion>
                    <AdminQuestion title="האם לקשר למשפחה קיימת?">{() => <>
                        <AdminChoiceGroup name="infant-family-choice" value={linkFamily ? "link" : "none"} options={[
                            { value: "none", label: "ללא קישור" }, { value: "link", label: "כן, לבחור משפחה" },
                        ]} onChange={value => {
                            setLinkFamily(value === "link");
                            if (value === "none") setValue("existingFamilyId", "");
                        }} />
                        <AdminConditionalField visible={linkFamily}>
                            <label htmlFor="infant-family">משפחה קיימת</label><AdminSelect id="infant-family" {...register("existingFamilyId")} disabled={familiesLoading || Boolean(familiesError)}>
                                <option value="">בחרו משפחה</option>
                                {[...families].sort((a, b) => Number(familyMatchesPhone(b, draft.phone)) - Number(familyMatchesPhone(a, draft.phone)))
                                    .map(item => <option key={item.id} value={item.id}>
                                        {familyMatchesPhone(item, draft.phone) ? "התאמה לפי טלפון · " : ""}{familyOptionLabel(item)}
                                    </option>)}
                            </AdminSelect>
                        </AdminConditionalField>
                    </>}</AdminQuestion>
                    <div className={styles.details}>
                        <span>שנת לימודים <bdi>{schoolYear || "טרם נקבעה"}</bdi> <AdminFormAction
                            aria-expanded={showYear} aria-label="עריכת שנת לימודים" onClick={() => setEditYear(!showYear)}>עריכה</AdminFormAction></span>
                        <AdminFormAction aria-expanded={editNote}
                            onClick={() => setEditNote(!editNote)}>{editNote ? "סגירת הערה" : internalNote ? "עריכת הערה פנימית" : "+ הוספת הערה"}</AdminFormAction>
                    </div>
                    <div hidden={!showYear}>
                        <label>שנת לימודים<AdminInput dir="ltr" aria-invalid={Boolean(createFormErrors.schoolYear)}
                            aria-describedby={createFormErrors.schoolYear ? "infant-year-error" : undefined} pattern="[0-9]{4}-[0-9]{4}"
                            {...register("schoolYear", { required: "יש להזין שנת לימודים",
                                pattern: { value: /^[0-9]{4}-[0-9]{4}$/, message: "יש להזין שנה בפורמט 2026-2027" } })} /></label>
                        {createFormErrors.schoolYear && <p id="infant-year-error" className={styles.error} role="alert">{createFormErrors.schoolYear.message}</p>}
                    </div>
                    <div hidden={!editNote}><label>הערה פנימית · אופציונלית<AdminTextarea maxLength={2000} {...register("internalNote")} /></label></div>
                    {!editNote && internalNote && <p className={styles.note}>{internalNote}</p>}
                </fieldset>
                {familiesLoading && <p role="status">טוען משפחות קיימות…</p>}
                {familiesError && <div role="alert"><p className={styles.error}>{familiesError}</p><AdminButton onClick={() => void loadFamilies()}>טעינה מחדש של המשפחות</AdminButton></div>}
                {createError && <p role="alert" className={styles.error}>{createError}</p>}
            </AdminFormLayout>
        </form>
    </AdminDialog>;
}
