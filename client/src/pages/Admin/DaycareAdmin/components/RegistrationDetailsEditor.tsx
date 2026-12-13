import { useState } from "react";
import { useForm } from "react-hook-form";
import { AdminButton, AdminDialog } from "../../../../components/AdminUI";
import type { DaycareRegistrationFormValues } from "../../../../types/daycareRegistration";
import { israelToday, validBirthDate } from "../../../../utils/daycareRegistration";
import styles from "./DaycareRegistrations.styles";

type Props = {
    initial: { parentName: string; phone: string; childName?: string; birthDate?: string };
    onClose: () => void;
    onSave: (values: DaycareRegistrationFormValues) => Promise<boolean>;
};
export default function RegistrationDetailsEditor({ initial, onClose, onSave }: Props) {
    const [error, setError] = useState("");
    const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<DaycareRegistrationFormValues>({
        defaultValues: { parentName: initial.parentName, phone: initial.phone, childName: initial.childName ?? "", birthDate: initial.birthDate?.slice(0, 10) ?? "" },
    });
    return <AdminDialog labelledBy="edit-registration-title" onClose={onClose}>
        <h2 id="edit-registration-title">עריכת פרטי הרשמה</h2>
        <form className={styles.onboardingForm} noValidate onSubmit={handleSubmit(async values => {
            setError("");
            if (await onSave({ ...values, parentName: values.parentName.trim(), childName: values.childName.trim(), phone: values.phone.replace(/\D/g, "") })) onClose();
            else setError("לא הצלחנו לשמור את הפרטים. בדקו את השדות ונסו שוב.");
        })}>
            <label className={styles.compactField}>שם ההורה
                <input data-dialog-initial-focus maxLength={120} aria-invalid={Boolean(errors.parentName)} {...register("parentName", { validate: value => value.trim().length >= 2 || "יש למלא שם הורה", maxLength: 120 })} />
                {errors.parentName && <span role="alert">{errors.parentName.message}</span>}
            </label>
            <label className={styles.compactField}>מספר טלפון
                <input type="tel" dir="ltr" maxLength={30} aria-invalid={Boolean(errors.phone)} {...register("phone", { validate: value => (/^[\d\s()+-]+$/.test(value) && /^05\d{8}$/.test(value.replace(/\D/g, ""))) || "יש למלא מספר נייד ישראלי תקין" })} />
                {errors.phone && <span role="alert">{errors.phone.message}</span>}
            </label>
            <label className={styles.compactField}>שם התינוק/ת
                <input maxLength={120} aria-invalid={Boolean(errors.childName)} {...register("childName", { validate: value => Boolean(value.trim()) || "יש למלא שם תינוק/ת", maxLength: 120 })} />
                {errors.childName && <span role="alert">{errors.childName.message}</span>}
            </label>
            <label className={styles.compactField}>תאריך לידה
                <input type="date" dir="ltr" min="0001-01-01" max={israelToday()} aria-invalid={Boolean(errors.birthDate)} {...register("birthDate", { validate: value => validBirthDate(value) || "יש להזין תאריך לידה תקין שאינו בעתיד" })} />
                {errors.birthDate && <span role="alert">{errors.birthDate.message}</span>}
            </label>
            {error && <p role="alert">{error}</p>}
            <div className={styles.modalActions}>
                <AdminButton type="button" onClick={onClose}>ביטול</AdminButton>
                <AdminButton variant="primary" type="submit" disabled={isSubmitting}>{isSubmitting ? "שומר..." : "שמירת פרטים"}</AdminButton>
            </div>
        </form>
    </AdminDialog>;
}
