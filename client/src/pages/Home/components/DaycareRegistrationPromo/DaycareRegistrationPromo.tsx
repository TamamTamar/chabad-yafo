import { Link } from "react-router-dom";
import daycareLogo from "../../../../assets/logo-maon.png";

import { usePublicDaycareSettings } from "../../../../hooks/usePublicDaycareSettings";
import { daycareAgeRange, daycareOpeningLabel } from "../../../../utils/publicDaycareSettings";
import styles from "./DaycareRegistrationPromo.module.scss";

const DaycareRegistrationPromo = () => {
    const resource = usePublicDaycareSettings();
    const settings = resource.status === 'ready' && resource.data?.initialized ? resource.data : null;
    return (
        <section className={styles.section} aria-labelledby="daycare-promo-title">
            <div className={styles.content}>
                <div className={styles.heading}>
                    <img className={styles.logo} src={daycareLogo} alt="מעון חב״ד יפו" width={64} height={64} loading="lazy" decoding="async" />
                    <div>
                        <span className={styles.eyebrow}>{settings?.registrationOpen === false ? "פרטי המעון" : "רישום מוקדם"}</span>
                        <h2 id="daycare-promo-title" className={styles.title}>
                            נפתחת קבוצת תינוקות במעון חב״ד יפו
                        </h2>
                    </div>
                </div>

                <p className={styles.description}>
                    {settings ? <><strong>{daycareAgeRange(settings.ageMinMonths, settings.ageMaxMonths)}.</strong> פתיחה צפויה במהלך {daycareOpeningLabel(settings.expectedOpeningMonth)}. {settings.address}. {settings.licenseStatus === 'licensed' && <strong>מעון בעל רישיון, </strong>}באווירה ביתית ברוח יהודית.</> : 'מעון חב״ד יפו מעניק לתינוקות מסגרת חמה וחינוכית, עם יחס אישי וברוח חב״ד. אפשר להשאיר פרטים להיכרות.'}
                </p>

                <Link
                    to="/daycare-registration"
                    className={styles.button}
                >
                    {settings?.registrationOpen === false ? "למידע על המעון" : "להרשמה ראשונית"}
                </Link>
            </div>
            <figure className={styles.visual}>
                <img
                    className={styles.photo}
                    src="/daycare/infant-room-illustration-960.webp"
                    srcSet="/daycare/infant-room-illustration-480.webp 480w, /daycare/infant-room-illustration-960.webp 960w"
                    sizes="(max-width: 700px) calc(100vw - 32px), (max-width: 1232px) calc((100vw - 32px) * 0.4), 480px"
                    width={960}
                    height={640}
                    alt="המחשה של חלל מעון לתינוקות עם מיטות, משטח פעילות וצעצועים"
                    loading="lazy"
                    decoding="async"
                />
                <figcaption className={styles.caption}>תמונה להמחשה</figcaption>
            </figure>
        </section>
    );
};

export default DaycareRegistrationPromo;
