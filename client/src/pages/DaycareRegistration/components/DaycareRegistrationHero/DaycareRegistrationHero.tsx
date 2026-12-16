import { CalendarDays, Clock3, Coins, MapPin, ShieldCheck } from "lucide-react";
import DaycareLogo from "../../../../components/DaycareLogo/DaycareLogo";
import type { InitializedPublicDaycareSettings } from "../../../../types/daycareRegistrationSettings";
import { daycareAgeRange, daycareHoursLines, daycareOpeningLabel } from "../../../../utils/publicDaycareSettings";
import styles from "./DaycareRegistrationHero.module.scss";

type Props = { settings: InitializedPublicDaycareSettings | null; status: 'loading' | 'ready' | 'error' };
const DaycareRegistrationHero = ({ settings, status }: Props) => (
    <section className={styles.hero} aria-label="הרשמה לקבוצת התינוקות במעון חב״ד יפו" aria-busy={status === "loading"}>
        <div className={styles.mobileIntro}>
            <svg className={styles.cloud} viewBox="0 0 52 36" fill="none" aria-hidden="true"><path d="M13 29C2 30 2 16 12 16C10 3 29 1 32 12C44 3 57 22 43 27C37 30 31 27 28 25C25 33 17 34 13 29Z" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <svg className={styles.heart} viewBox="0 0 30 34" fill="none" aria-hidden="true"><path d="M15 29C12 24 2 13 5 7C8 1 14 6 15 11C18 1 27 3 25 11C24 17 18 25 15 29Z" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <svg className={styles.yellowLines} viewBox="0 0 42 38" fill="none" aria-hidden="true"><path d="M7 15L4 8M18 9L19 2M28 15L34 10M31 26L40 25" stroke="currentColor" strokeWidth="4" strokeLinecap="round" /></svg>
            <svg className={styles.yellowAccent} viewBox="0 0 34 30" fill="none" aria-hidden="true"><path d="M4 8L12 6M10 20L16 15M24 27L25 20" stroke="currentColor" strokeWidth="4" strokeLinecap="round" /></svg>
            <div className={styles.mobileBrand}><DaycareLogo /><p>מבית מרכז חב״ד יפו</p></div>
            <h1 className={styles.mobileTitle} id="daycare-title">נפתחת קבוצת<br />תינוקות</h1>
            {(settings || status === 'loading') && (
            <div className={styles.mobileBadges}>
                {settings && <span>{daycareAgeRange(settings.ageMinMonths, settings.ageMaxMonths)}</span>}
                {settings?.licenseStatus === "licensed" && <span className={styles.licenseBadge}><ShieldCheck size={17} aria-hidden="true" />מעון בעל רישיון</span>}
            </div>
            )}
            <p className={styles.mobileDescription}>מעון חב״ד יפו מעניק לתינוקות מסגרת חמה וחינוכית, עם יחס אישי וברוח חב״ד.</p>
            {(settings || status === 'loading') && (
            <ul className={`${styles.mobileDetails} ${!settings?.showPrice ? styles.withoutPrice : ''}`} aria-label="פרטי המעון">
                <li className={styles.openingCard}><CalendarDays aria-hidden="true" /><span>פתיחה צפויה<br />{settings ? <><span className={styles.desktopOnly}>במהלך </span><strong>{daycareOpeningLabel(settings.expectedOpeningMonth)}</strong></> : <span className={styles.pending}>{status === 'loading' ? 'טוען פרטים…' : 'יעודכן בהמשך'}</span>}</span></li>
                <li><MapPin aria-hidden="true" /><span className={styles.addressText}>{settings ? <><span className={styles.desktopOnly}>{settings.address}</span><strong className={styles.mobileOnly}>{settings.address.replace(/^רחוב\s+/u, '').replace(/(?:,\s*|\s+)צפון יפו$/u, '')}</strong></> : (status === 'loading' ? 'טוען כתובת…' : 'הפרטים אינם זמינים כרגע')}</span></li>
                <li className={styles.hoursCard}><Clock3 aria-hidden="true" /><span className={styles.hoursText}><strong className={styles.desktopOnly}>שעות פעילות</strong>{settings ? daycareHoursLines(settings.weeklyHours).map(line => <span className={styles.hoursLine} key={line.label}><span>{line.label}:</span><bdi dir="ltr">{line.time}</bdi></span>) : <span className={styles.pending}>{status === 'loading' ? 'טוען שעות…' : 'יעודכן בהמשך'}</span>}</span></li>
                {settings?.showPrice && <li className={styles.priceCard}><Coins aria-hidden="true" /><span><span className={styles.desktopOnly}>שכר לימוד:<br /></span><strong><bdi dir="ltr">{settings.monthlyPrice?.toLocaleString('he-IL')} ₪</bdi></strong><br />לחודש</span></li>}
            </ul>
            )}
        </div>
    </section>
);
export default DaycareRegistrationHero;
