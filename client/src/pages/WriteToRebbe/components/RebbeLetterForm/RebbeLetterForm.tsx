import { useForm, type SubmitHandler } from "react-hook-form";

import styles from "./RebbeLetterForm.module.scss";
import { trackRebbeLetterSubmit } from "../../../../services/googleAnalyticsService";
import { createRebbeLetter } from "../../../../services/rebbeLetterService";
import type { WriteToRebbeConfig } from "../../writeToRebbeConfig";

type RebbeLetterFormValues = {
    fullName: string;
    motherName: string;
    phone: string;
    email: string;
    letter: string;
    wantsUpdates: boolean;
};

type RebbeLetterFormProps = {
    config: WriteToRebbeConfig;
    onSuccess: () => void;
};

const RebbeLetterForm = ({ onSuccess, config }: RebbeLetterFormProps) => {
    const {
        register,
        handleSubmit,
        reset,
        formState: { errors, isSubmitting },
    } = useForm<RebbeLetterFormValues>({
        mode: "onChange",
        reValidateMode: "onChange",
        defaultValues: {
            fullName: "",
            motherName: "",
            phone: "",
            email: "",
            letter: "",
            wantsUpdates: false,
        },
    });

    const onSubmit: SubmitHandler<RebbeLetterFormValues> = async (data) => {
        try {
            await createRebbeLetter({
                ...data,
                occasion: config.occasion,
            });

            trackRebbeLetterSubmit({
                content_name: "rebbe_letter",
                occasion: config.occasion,
                wants_updates: data.wantsUpdates,
                has_phone: Boolean(data.phone?.trim()),
                has_email: Boolean(data.email?.trim()),
            });

            reset();
            onSuccess();
        } catch (error) {
            console.error("Failed to send Rebbe letter:", error);
        }
    };

    return (
        <form className={styles.form} onSubmit={handleSubmit(onSubmit)} noValidate aria-busy={isSubmitting}>
            <div className={styles.header}>
                <h2 className={styles.title}>מה תרצו להביא לתפילה?</h2>

                <p className={styles.subtitle}>
                    מלאו את שמכם ואת שם האם, והוסיפו בקשה אם תרצו. להזכרת אנשים נוספים, כתבו בתוכן הבקשה את שמם המלא ואת שם אימם.
                </p>
            </div>

            <div className={styles.row}>
                <div className={styles.field}>
                    <label className={styles.labelText} htmlFor="fullName">
                        שם מלא
                        <span className={styles.required}>(חובה)</span>
                    </label>

                    <input
                        id="fullName"
                        aria-invalid={Boolean(errors.fullName)}
                        aria-describedby={errors.fullName ? "rebbe-fullName-error" : undefined}
                        className={styles.input}
                        type="text"
                        placeholder="ישראל ישראלי"
                        {...register("fullName", {
                            required: "יש להזין שם מלא",
                            minLength: {
                                value: 2,
                                message: "יש להזין לפחות 2 אותיות",
                            },
                        })}
                    />

                    <span id="rebbe-fullName-error" className={styles.errorText}>
                        {errors.fullName?.message || ""}
                    </span>
                </div>

                <div className={styles.field}>
                    <label className={styles.labelText} htmlFor="motherName">
                        שם האם
                        <span className={styles.required}>(חובה)</span>
                    </label>

                    <input
                        id="motherName"
                        aria-invalid={Boolean(errors.motherName)}
                        aria-describedby={errors.motherName ? "rebbe-motherName-error" : undefined}
                        className={styles.input}
                        type="text"
                        placeholder="לברכה ותפילה"
                        {...register("motherName", {
                            required: "יש להזין שם האם",
                            minLength: {
                                value: 2,
                                message: "יש להזין לפחות 2 אותיות",
                            },
                        })}
                    />

                    <span id="rebbe-motherName-error" className={styles.errorText}>
                        {errors.motherName?.message || ""}
                    </span>
                </div>
            </div>

            <div className={styles.row}>
                <div className={styles.field}>
                    <label className={styles.labelText} htmlFor="phone">
                        טלפון
                    </label>

                    <input
                        id="phone"
                        aria-invalid={Boolean(errors.phone)}
                        aria-describedby={errors.phone ? "rebbe-phone-error" : undefined}
                        className={styles.input}
                        type="tel"
                        dir="ltr"
                        inputMode="numeric"
                        placeholder="0500000000"
                        {...register("phone", {
                            pattern: {
                                value: /^05\d{8}$/,
                                message: "מספר טלפון לא תקין",
                            },
                        })}
                    />

                    <span id="rebbe-phone-error" className={styles.errorText}>
                        {errors.phone?.message || ""}
                    </span>
                </div>

                <div className={styles.field}>
                    <label className={styles.labelText} htmlFor="email">
                        אימייל
                    </label>

                    <input
                        id="email"
                        aria-invalid={Boolean(errors.email)}
                        aria-describedby={errors.email ? "rebbe-email-error" : undefined}
                        className={styles.input}
                        type="email"
                        placeholder="name@example.com"
                        {...register("email", {
                            pattern: {
                                value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                                message: "אימייל לא תקין",
                            },
                        })}
                    />

                    <span id="rebbe-email-error" className={styles.errorText}>
                        {errors.email?.message || ""}
                    </span>
                </div>
            </div>

            <div className={styles.field}>
                <label className={styles.labelText} htmlFor="letter">
                    תוכן הבקשה
                </label>

                <textarea
                    id="letter"
                    aria-invalid={Boolean(errors.letter)}
                    aria-describedby={errors.letter ? "rebbe-letter-error" : undefined}
                    className={styles.textarea}
                    placeholder="אפשר לשתף בבקשה, להזכיר אדם יקר או לבקש ברכה לדרך חדשה…"
                    {...register("letter", {
                        maxLength: {
                            value: 1500,
                            message: "עד 1500 תווים",
                        },
                    })}
                />

                <span id="rebbe-letter-error" className={styles.errorText}>
                    {errors.letter?.message || ""}
                </span>
            </div>

            <label className={styles.checkbox}>
                <input
                    className={styles.checkboxInput}
                    type="checkbox"
                    {...register("wantsUpdates")}
                />

                <span className={styles.checkboxText}>
                    אשמח לקבל עדכונים מבית חב״ד יפו
                </span>
            </label>

            <button
                className={styles.submitButton}
                type="submit"
                disabled={isSubmitting}
                aria-busy={isSubmitting}
            >
                {isSubmitting ? "שולח..." : "לשליחת הבקשה"}
            </button>
        </form>
    );
};

export default RebbeLetterForm;
