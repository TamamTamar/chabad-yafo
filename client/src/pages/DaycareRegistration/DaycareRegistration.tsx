import { useEffect, useState } from "react";
import {
    trackDaycarePageView,
} from "../../services/googleAnalyticsService";
import styles from "./DaycareRegistration.module.scss";
import DaycarePrinciplesSection from "./components/DaycarePrinciplesSection/DaycarePrinciplesSection";
import DaycareRegistrationForm from "./components/DaycareRegistrationForm/DaycareRegistrationForm";
import DaycareRegistrationHero from "./components/DaycareRegistrationHero/DaycareRegistrationHero";
import DaycareSuccessModal from "./components/DaycareSuccessModal/DaycareSuccessModal";

const DaycareRegistration = () => {
    const [showSuccess, setShowSuccess] = useState(false);

    useEffect(() => {
        const previousTitle = document.title;
        const description = document.querySelector('meta[name="description"]');
        const previousDescription = description?.getAttribute("content");
        document.title = "נפתחת קבוצת תינוקות במעון חב״ד יפו";
        description?.setAttribute(
            "content",
            "הרשמה ראשונית לקבוצת התינוקות במעון חב״ד יפו, לגילאי 3 חודשים עד שנה. פתיחה צפויה במהלך ינואר 2027. יוסי בן יוסי 1, צפון יפו."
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
                <DaycareRegistrationHero />
                <DaycareRegistrationForm onSuccess={handleSuccess} />
            </div>
            <DaycarePrinciplesSection />
        </main>
    );
};

export default DaycareRegistration;
