import { ArrowLeft, Baby, CalendarDays, MapPin, ShieldCheck } from "lucide-react";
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
        <section className={styles.section} aria-labelledby="daycare-promo-title">
            <figure className={styles.visual}>
                <img
                    className={styles.photo}
                    src="/daycare/infant-room-illustration-960.webp"
                    srcSet="/daycare/infant-room-illustration-480.webp 480w, /daycare/infant-room-illustration-960.webp 960w"
                    sizes="(max-width: 700px) calc(100vw - 32px), (max-width: 1232px) 66vw, 800px"
                    width={960}
                    height={640}
                    alt="המחשה של חלל מעון לתינוקות עם מיטות, משטח פעילות וצעצועים"
                    loading="lazy"
                    decoding="async"
                />
                <figcaption className={styles.caption}>תמונה להמחשה</figcaption>
            </figure>
            <div className={styles.content}>
                <div className={styles.identity}>
                    <img className={styles.logo} src={daycareLogo} alt="" width={48} height={48} loading="lazy" decoding="async" />
                    <div>
                        <span>מעון חב״ד יפו</span>
                        <span className={styles.eyebrow}>{registrationClosed ? "פרטי המעון" : "רישום מוקדם"}</span>
                    </div>
                </div>
                <h2 id="daycare-promo-title" className={styles.title}>נפתחת קבוצת תינוקות</h2>
                <p className={styles.description}>
                    {settings
                        ? "מסגרת חמה לתינוקות, עם יחס אישי ובאווירה ביתית ברוח יהודית."
                        : "מעון חב״ד יפו מעניק לתינוקות מסגרת חמה וחינוכית, עם יחס אישי וברוח חב״ד. אפשר להשאיר פרטים להיכרות."}
                </p>
                {settings && (
                    <ul className={styles.facts}>
                        <li><Baby aria-hidden="true" /><span>{daycareAgeRange(settings.ageMinMonths, settings.ageMaxMonths)}</span></li>
                        <li><CalendarDays aria-hidden="true" /><span>צפי: <span className={styles.month}>{daycareOpeningLabel(settings.expectedOpeningMonth)}</span></span></li>
                        <li><MapPin aria-hidden="true" /><span>{settings.address}</span></li>
                        {settings.licenseStatus === "licensed" && (
                            <li><ShieldCheck aria-hidden="true" /><span>מעון בעל רישיון</span></li>
                        )}
                    </ul>
                )}
                <Link to="/daycare-registration" className={styles.button}>
                    {registrationClosed ? "למידע על המעון" : "להרשמה ראשונית"}
                    <ArrowLeft size={18} aria-hidden="true" />
                </Link>
            </div>
        </section>
    );
};

export default DaycareRegistrationPromo;
