import { useEffect, useState } from "react";
import {
    trackDaycarePageView,
} from "../../services/googleAnalyticsService";
import { usePublicDaycareSettings, refreshPublicDaycareSettings } from "../../hooks/usePublicDaycareSettings";
import { daycareWhatsAppLink } from "../../utils/publicDaycareSettings";
import { MessageCircle } from "lucide-react";
import styles from "./DaycareRegistration.module.scss";
import DaycareRegistrationForm from "./components/DaycareRegistrationForm/DaycareRegistrationForm";
import DaycareRegistrationHero from "./components/DaycareRegistrationHero/DaycareRegistrationHero";
import DaycareSuccessModal from "./components/DaycareSuccessModal/DaycareSuccessModal";

const DaycareRegistration = () => {
    const [showSuccess, setShowSuccess] = useState(false);
    const resource = usePublicDaycareSettings();
    const settings = resource.status === 'ready' && resource.data?.initialized ? resource.data : null;
    const closed = settings?.registrationOpen === false;
    const whatsapp = settings ? daycareWhatsAppLink(settings.whatsappE164) : undefined;
    useEffect(() => {
        const previousTitle = document.title;
        const description = document.querySelector('meta[name="description"]');
        const previousDescription = description?.getAttribute("content");
        document.title = "נפתחת קבוצת תינוקות במעון חב״ד יפו";
        description?.setAttribute(
            "content",
            "הרשמה ראשונית לקבוצת התינוקות במעון חב״ד יפו. פרטי הפעילות והאפשרות להשאיר פרטים להיכרות."
        );
        return () => {
            document.title = previousTitle;
            if (previousDescription != null) {
                description?.setAttribute("content", previousDescription);
            }
        };
    }, []);

    useEffect(() => {
        trackDaycarePageView({
            page_path: "/daycare-registration",
            content_name: "daycare_registration",
        });
    }, []);

    const handleSuccess = () => {
        setShowSuccess(true);
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    return (
        <main className={styles.page} dir="rtl">
            {showSuccess && (
                <DaycareSuccessModal onClose={() => setShowSuccess(false)} />
            )}

            <div className={styles.registrationIntro}>
                <DaycareRegistrationHero settings={settings} status={resource.status} />
                <div className={`${styles.formRegion} ${resource.status === 'loading' ? styles.formLoading : ''}`}>
                    {resource.status === 'error' && <div className={`${styles.settingsNotice} ${styles.errorNotice}`} role="status"><p>לא ניתן לטעון כרגע את פרטי המעון. אפשר להשאיר פרטים.</p><button type="button" className={styles.retry} onClick={() => void refreshPublicDaycareSettings()}>לנסות שוב</button></div>}
                    {resource.status === 'ready' && !resource.data?.initialized && <p className={styles.settingsNotice}>פרטי המעון יעודכנו בהמשך. אפשר להשאיר פרטים להיכרות.</p>}
                    {closed ? <section id="daycare-form" className={styles.closedBox} aria-labelledby="closed-registration-title"><h2 id="closed-registration-title">ההרשמה סגורה כרגע לפניות חדשות</h2><p>אפשר לפנות אלינו בוואטסאפ לקבלת מידע.</p>{whatsapp && <a className={styles.whatsapp} href={whatsapp} target="_blank" rel="noopener noreferrer"><MessageCircle size={21} aria-hidden="true" />לשיחה בוואטסאפ</a>}</section> : <DaycareRegistrationForm onSuccess={handleSuccess} whatsappHref={whatsapp} onRegistrationClosed={() => void refreshPublicDaycareSettings()} />}
                </div>
            </div>
        </main>
    );
};

export default DaycareRegistration;
