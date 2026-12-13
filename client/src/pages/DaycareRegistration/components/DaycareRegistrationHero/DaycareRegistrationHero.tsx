import { CalendarDays, Clock3, MapPin, ShieldCheck } from "lucide-react";
import DaycareLogo from "../../../../components/DaycareLogo/DaycareLogo";
import { trackDaycareCtaClick, trackDaycareWhatsAppClick } from "../../../../services/googleAnalyticsService";
import styles from "./DaycareRegistrationHero.module.scss";

const DaycareRegistrationHero = () => (
    <section className={styles.hero} aria-labelledby="daycare-title">
        <div className={styles.brandRow}>
            <DaycareLogo />
            <span className={styles.eyebrow}>הרשמה ראשונית לקראת הפתיחה</span>
        </div>
        <h1 className={styles.title} id="daycare-title">נפתחת קבוצת תינוקות במעון חב״ד יפו</h1>
        <p className={styles.intro}>יחס אישי לכל תינוק, באווירה ביתית וברוח יהודית.</p>
        <div className={styles.badges}>
            <span>גילאי 3 חודשים עד שנה</span>
            <span><ShieldCheck size={17} aria-hidden="true" />מעון בעל רישיון</span>
        </div>
        <ul className={styles.details} aria-label="פרטי המעון">
            <li><CalendarDays size={19} aria-hidden="true" /><span>פתיחה צפויה במהלך <strong>ינואר 2027</strong></span></li>
            <li><MapPin size={19} aria-hidden="true" /><span>יוסי בן יוסי 1, צפון יפו</span></li>
            <li><Clock3 size={19} aria-hidden="true" /><span>ראשון עד שישי · א׳–ה׳: <bdi>7:30–16:00</bdi></span></li>
        </ul>
        <div className={styles.actions}>
            <a className={styles.primaryCta} href="#daycare-form" onClick={() => trackDaycareCtaClick({ location: "hero_primary", cta_text: "הרשמה ראשונית" })}>להרשמה ראשונית</a>
            <a className={styles.whatsappLink} href={`https://wa.me/972537700339?text=${encodeURIComponent('שלום, אשמח לשמוע על קבוצת התינוקות במעון חב״ד יפו לקראת פתיחת ינואר 2027.')}`} target="_blank" rel="noopener noreferrer" onClick={() => trackDaycareWhatsAppClick({ location: "hero_secondary" })}>לשאלות בוואטסאפ</a>
        </div>
    </section>
);
export default DaycareRegistrationHero;
