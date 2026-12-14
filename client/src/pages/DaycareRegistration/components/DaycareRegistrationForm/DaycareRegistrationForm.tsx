import { useRef } from "react";
import { useForm, type SubmitHandler } from "react-hook-form";
import axios from "axios";
import { createDaycareRegistration } from "../../../../services/daycareRegistrationService";
import { trackDaycareFormStart, trackDaycareFormSubmit } from "../../../../services/googleAnalyticsService";
import { trackLead } from "../../../../services/metaPixelService";
import type { DaycareRegistrationFormValues } from "../../../../types/daycareRegistration";
import { israelToday, validBirthDate } from "../../../../utils/daycareRegistration";
import DaycareContactFields from "../DaycareContactFields/DaycareContactFields";
import styles from "./DaycareRegistrationForm.module.scss";

type Props = { onSuccess: () => void };

const DaycareRegistrationForm = ({ onSuccess }: Props) => {
    const hasTrackedFormStart = useRef(false);
    const sending = useRef(false);
    const { register, handleSubmit, reset, setError, formState: { errors, isSubmitting } } = useForm<DaycareRegistrationFormValues>({ mode: "onBlur" });
    const onSubmit: SubmitHandler<DaycareRegistrationFormValues> = async (data) => {
        if (sending.current) return;
        sending.current = true;
        try {
            await createDaycareRegistration({
                parentName: data.parentName.trim(),
                phone: data.phone.replace(/\D/g, ""),
                childName: data.childName.trim(),
                birthDate: data.birthDate,
            });
            // Never send names, phones, birthdays or ages to analytics.
            trackLead({ content_name: "daycare_registration", content_category: "daycare" });
            trackDaycareFormSubmit({ content_name: "daycare_registration" });
            reset();
            onSuccess();
        } catch (error) {
            setError("root", { type: "server", message: axios.isAxiosError(error) && error.response?.status === 429
                ? "יותר מדי ניסיונות. נסו שוב בעוד מספר דקות."
                : "אירעה שגיאה בשליחת הטופס. בדקו את הפרטים ונסו שוב." });
        } finally { sending.current = false; }
    };
    return (
        <section className={styles.formSection} id="daycare-form" aria-labelledby="form-title">
            <div className={styles.formBox}>
                <div className={styles.formHeader}>
                    <h2 className={styles.formTitle} id="form-title">נשמח להכיר אתכם</h2>
                    <p className={styles.formIntro}>ארבעה פרטים קצרים, וניצור איתכם קשר להיכרות.</p>
                </div>
                <form className={styles.form} noValidate onSubmit={event => { void handleSubmit(onSubmit)(event); }} onFocus={() => {
                    if (!hasTrackedFormStart.current) {
                        hasTrackedFormStart.current = true;
                        trackDaycareFormStart({ content_name: "daycare_registration", location: "daycare_form" });
                    }
                }}>
                    <DaycareContactFields errors={errors} register={register} />
                    <div className={styles.fieldGroup}>
                        <label className={styles.fieldLabel} htmlFor="childName">שם התינוק/ת <span className={styles.required}>(חובה)</span></label>
                        <input id="childName" className={styles.fieldInput} type="text" maxLength={120} autoComplete="off" aria-invalid={Boolean(errors.childName)} aria-describedby="childName-error"
                            {...register("childName", { required: "יש למלא את שם התינוק/ת", validate: value => Boolean(value.trim()) || "יש למלא את שם התינוק/ת", maxLength: { value: 120, message: "אפשר לכתוב עד 120 תווים" } })} />
                        <span id="childName-error" className={styles.errorText}>{errors.childName?.message}</span>
                    </div>
                    <div className={styles.fieldGroup}>
                        <label className={styles.fieldLabel} htmlFor="birthDate">תאריך לידה <span className={styles.required}>(חובה)</span></label>
                        <input id="birthDate" className={styles.fieldInput} type="date" dir="ltr" min="0001-01-01" max={israelToday()} aria-invalid={Boolean(errors.birthDate)} aria-describedby="birthDate-error"
                            {...register("birthDate", { required: "יש למלא תאריך לידה", validate: value => validBirthDate(value) || "יש להזין תאריך לידה תקין שאינו בעתיד" })} />
                        <span id="birthDate-error" className={styles.errorText}>{errors.birthDate?.message}</span>
                    </div>
                    {errors.root && <p className={styles.formError} role="alert">{errors.root.message}</p>}
                    <button type="submit" className={styles.submitButton} disabled={isSubmitting} aria-busy={isSubmitting}>{isSubmitting ? "שולח..." : "שליחת הרשמה ראשונית"}</button>
                    <p className={styles.reassurance}>מילוי הטופס אינו כרוך בתשלום או בהתחייבות ואינו מבטיח שמירת מקום במעון.</p>
                </form>
            </div>
        </section>
    );
};
export default DaycareRegistrationForm;
