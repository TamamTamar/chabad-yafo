import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import daycareLogo from "../../../../assets/logo-maon.png";
import { usePublicDaycareSettings } from "../../../../hooks/usePublicDaycareSettings";
import { daycareAgeRange, daycareOpeningLabel } from "../../../../utils/publicDaycareSettings";
import styles from "./DaycareRegistrationPromo.module.scss";

const DaycareRegistrationPromo = () => {
    const resource = usePublicDaycareSettings();
    const settings = resource.status === "ready" && resource.data?.initialized ? resource.data : null;
    const registrationClosed = settings?.registrationOpen === false;

    return (
        <section id="daycare-promo" className={styles.section} aria-labelledby="daycare-promo-title">
            <div className={styles.scene}>
                <figure className={styles.visual}>
                    <img
                        className={styles.photo}
                        src="/daycare/personal-campaign.webp"
                        width={1536}
                        height={1024}
                        alt="תמונת אווירה של תינוק מחייך בסריג בגוון שמנת, עם כבשת בד ברקע"
                        loading="lazy"
                        decoding="async"
                    />
                </figure>
                <div className={styles.content}>
                    <div className={styles.identity}>
                        <img className={styles.logo} src={daycareLogo} alt="" width={64} height={64} loading="lazy" decoding="async" />
                        <div>
                            <span>מעון חב״ד יפו</span>
                            <span className={styles.eyebrow}>{registrationClosed ? "פרטי המעון" : "רישום מוקדם"}</span>
                        </div>
                    </div>
                    <h2 id="daycare-promo-title" className={styles.title}>
                        <span>לגדול</span>{" "}<span>עם חיוך.</span>
                    </h2>
                    <p className={styles.description}>
                        {settings
                            ? <>נפתחת קבוצת תינוקות<br />{" "}במעון חב״ד יפו</>
                            : "מעון חב״ד יפו מעניק לתינוקות מסגרת חמה וחינוכית, עם יחס אישי וברוח חב״ד. אפשר להשאיר פרטים להיכרות."}
                    </p>
                    <Link to="/daycare-registration" className={styles.button}>
                        {registrationClosed ? "למידע על המעון" : "להרשמה ראשונית"}
                        <ArrowLeft size={18} aria-hidden="true" />
                    </Link>
                </div>
            </div>
            {settings && (
                <div className={styles.details}>
                    <dl className={styles.facts}>
                        <div><dt>גילאים</dt><dd>{daycareAgeRange(settings.ageMinMonths, settings.ageMaxMonths)}</dd></div>
                        <div><dt>פתיחה צפויה</dt><dd>{daycareOpeningLabel(settings.expectedOpeningMonth)}</dd></div>
                        <div><dt>כתובת</dt><dd>{settings.address}</dd></div>
                        {settings.licenseStatus === "licensed" && <div><dt>רישוי</dt><dd>מעון בעל רישיון</dd></div>}
                    </dl>
                </div>
            )}
        </section>
    );
};

export default DaycareRegistrationPromo;
