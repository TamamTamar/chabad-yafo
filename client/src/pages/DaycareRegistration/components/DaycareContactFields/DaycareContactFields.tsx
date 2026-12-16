import type { FieldErrors, UseFormRegister } from "react-hook-form";
import type { DaycareRegistrationFormValues } from "../../../../types/daycareRegistration";
import styles from "./DaycareContactFields.module.scss";

type Props = {
    errors: FieldErrors<DaycareRegistrationFormValues>;
    register: UseFormRegister<DaycareRegistrationFormValues>;
};

const DaycareContactFields = ({ errors, register }: Props) => (
    <>
        <div className={styles.row}>
            <div className={styles.fieldGroup}>
                <label className={styles.fieldLabel} htmlFor="parentName">
                    שם ההורה
                    <span className={styles.required}><span className={styles.desktopText}>(חובה)</span><span className={styles.mobileText} aria-hidden="true">*</span></span>
                </label>
                <input
                    id="parentName"
                    aria-required="true"
                    className={styles.fieldInput}
                    type="text"
                    maxLength={120}
                    aria-invalid={Boolean(errors.parentName)}
                    aria-describedby="parentName-error"
                    autoComplete="name"
                    {...register("parentName", {
                        required: "יש למלא שם ההורה",
                        validate: value => value.trim().length >= 2 || "השם קצר מדי",
                        maxLength: { value: 120, message: "אפשר לכתוב עד 120 תווים" },
                        minLength: {
                            value: 2,
                            message: "השם קצר מדי",
                        },
                    })}
                />
                <span id="parentName-error" className={styles.errorText}>
                    {errors.parentName?.message || ""}
                </span>
            </div>

            <div className={styles.fieldGroup}>
                <label className={styles.fieldLabel} htmlFor="phone">
                    טלפון נייד
                    <span className={styles.required}><span className={styles.desktopText}>(חובה)</span><span className={styles.mobileText} aria-hidden="true">*</span></span>
                </label>
                <input
                    id="phone"
                    aria-required="true"
                    className={styles.fieldInput}
                    type="tel"
                    maxLength={30}
                    aria-invalid={Boolean(errors.phone)}
                    aria-describedby="phone-error"
                    dir="ltr"
                    inputMode="numeric"
                    autoComplete="tel"
                    placeholder="0501234567"
                    {...register("phone", {
                        required: "יש למלא טלפון נייד",
                        validate: (value) =>
                            (/^[\d\s()+-]+$/.test(value) && /^05\d{8}$/.test(value.replace(/\D/g, ""))) ||
                            "מספר נייד ישראלי צריך להתחיל ב-05 ולהכיל 10 ספרות",
                    })}
                />
                <span id="phone-error" className={styles.errorText}>
                    {errors.phone?.message || ""}
                </span>
            </div>
        </div>
    </>
);

export default DaycareContactFields;
