import { useId, type ChangeEvent, type RefObject } from "react";
import type { FieldErrors, UseFormRegister } from "react-hook-form";

import styles from "../../DonationCampaignPage.module.scss";
import type { DonorForm } from "../../types";

type CampaignDonorFieldsProps = {
  detailsOnly?: boolean;
  amountMode?: "preset" | "custom";
  amountToShow?: number;
  customInputRef?: RefObject<HTMLInputElement | null>;
  customRaw?: string;
  errors: FieldErrors<DonorForm>;
  register: UseFormRegister<DonorForm>;
  setCustomRaw?: (value: string) => void;
  collectBlessingNames?: boolean;
};

const CampaignDonorFields = ({
  detailsOnly = false,
  amountMode,
  amountToShow,
  customInputRef,
  customRaw,
  errors,
  register,
  setCustomRaw,
  collectBlessingNames = false,
}: CampaignDonorFieldsProps) => {
  const fieldId = useId();
  const keepDigitsOnly = (event: ChangeEvent<HTMLInputElement>) => {
    event.target.value = event.target.value.replace(/\D/g, "");
  };

  return (
    <div className={styles.formContainer}>
      {!detailsOnly && <div className={styles.modalAmountBox}>
      <span className={styles.modalAmountLabel}>סכום התרומה</span>
      <span className={styles.modalAmountValue}>₪{amountToShow}</span>
      </div>}

      {!detailsOnly && amountMode === "custom" && (
        <div className={styles.customAmountRow}>
          <input
            ref={customInputRef}
            className={styles.customAmountInput}
            inputMode="numeric"
            placeholder="0"
            value={customRaw}
            onChange={(event) =>
              setCustomRaw?.(event.target.value.replace(/[^0-9]/g, ""))
            }
          />
        </div>
      )}

      <div className={styles.formGrid}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor={`${fieldId}-firstName`}>שם פרטי</label>
          <input
            className={`${styles.input} ${errors.firstName ? styles.inputError : ""}`}
            id={`${fieldId}-firstName`}
            autoComplete="given-name"
            aria-invalid={Boolean(errors.firstName)}
            aria-describedby={`${fieldId}-firstName-error`}
            {...register("firstName", {
              ...(detailsOnly ? { setValueAs: (value: string) => value.trim(), pattern: { value: /^[a-zA-Zא-ת\s-]+$/, message: "שם לא תקין" } } : {}),
              required: "חובה להזין שם פרטי",
              minLength: { value: 2, message: "מינימום 2 תווים" },
            })}
          />
          <span id={`${fieldId}-firstName-error`} role={errors.firstName ? "alert" : undefined} className={styles.errorText}>{errors.firstName?.message || ""}</span>
        </div>

        <div className={styles.field}>
          <label className={styles.label} htmlFor={`${fieldId}-lastName`}>שם משפחה</label>
          <input
            className={`${styles.input} ${errors.lastName ? styles.inputError : ""}`}
            id={`${fieldId}-lastName`}
            autoComplete="family-name"
            aria-invalid={Boolean(errors.lastName)}
            aria-describedby={`${fieldId}-lastName-error`}
            {...register("lastName", {
              ...(detailsOnly ? { setValueAs: (value: string) => value.trim(), pattern: { value: /^[a-zA-Zא-ת\s-]+$/, message: "שם לא תקין" } } : {}),
              required: "חובה להזין שם משפחה",
              minLength: { value: 2, message: "מינימום 2 תווים" },
            })}
          />
          <span id={`${fieldId}-lastName-error`} role={errors.lastName ? "alert" : undefined} className={styles.errorText}>{errors.lastName?.message || ""}</span>
        </div>

        <div className={styles.field}>
          <label className={styles.label} htmlFor={`${fieldId}-phone`}>טלפון</label>
          <input
            className={`${styles.input} ${styles.ltrInput} ${errors.phone ? styles.inputError : ""}`}
            id={`${fieldId}-phone`}
            autoComplete="tel"
            aria-invalid={Boolean(errors.phone)}
            aria-describedby={`${fieldId}-phone-error`}
            type="tel"
            {...register("phone", {
              required: "חובה להזין טלפון",
              pattern: { value: /^[0-9]{9,10}$/, message: "מספר טלפון לא תקין" },
              onChange: keepDigitsOnly,
            })}
          />
          <span id={`${fieldId}-phone-error`} role={errors.phone ? "alert" : undefined} className={styles.errorText}>{errors.phone?.message || ""}</span>
        </div>

        <div className={styles.field}>
          <label className={styles.label} htmlFor={`${fieldId}-email`}>אימייל</label>
          <input
            className={`${styles.input} ${styles.ltrInput} ${errors.email ? styles.inputError : ""}`}
            id={`${fieldId}-email`}
            autoComplete="email"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={`${fieldId}-email-error`}
            type="email"
            {...register("email", {
              required: "חובה להזין אימייל",
              pattern: {
                value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                message: "כתובת אימייל לא תקינה",
              },
            })}
          />
          <span id={`${fieldId}-email-error`} role={errors.email ? "alert" : undefined} className={styles.errorText}>{errors.email?.message || ""}</span>
        </div>
      </div>

      {collectBlessingNames && (
        <div className={styles.field}>
          <label className={styles.label} htmlFor="modal-blessing-names">
            שמות בני המשפחה לברכה לחתימה טובה (לא חובה)
          </label>
          <textarea
            id="modal-blessing-names"
            className={styles.input}
            rows={3}
            placeholder="לדוגמה: ישראל בן שרה, רחל בת לאה"
            {...register("blessingNames")}
          />
        </div>
      )}
    </div>
  );
};

export default CampaignDonorFields;
