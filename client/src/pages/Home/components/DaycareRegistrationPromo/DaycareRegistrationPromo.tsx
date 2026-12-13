import { Link } from "react-router-dom";

import styles from "./DaycareRegistrationPromo.module.scss";

const DaycareRegistrationPromo = () => {
    return (
        <section className={styles.section}>
            <div className={styles.overlay} aria-hidden="true" />

            <div className={styles.content}>
                <span className={styles.eyebrow}>
                    רישום מוקדם
                </span>

                <h2 className={styles.title}>
                    נפתחת קבוצת תינוקות במעון חב״ד יפו
                </h2>

                <p className={styles.description}>
                    לגילאי 3 חודשים עד שנה. פתיחה צפויה במהלך ינואר 2027.
                    יוסי בן יוסי 1, צפון יפו. מעון בעל רישיון, באווירה ביתית ברוח יהודית.
                </p>

                <Link
                    to="/daycare-registration"
                    className={styles.button}
                >
                    להרשמה ראשונית
                </Link>
            </div>
        </section>
    );
};

export default DaycareRegistrationPromo;
