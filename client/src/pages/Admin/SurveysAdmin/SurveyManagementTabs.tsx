import { NavLink } from "react-router-dom";
import styles from "./SurveyAnalysis.module.scss";

export default function SurveyManagementTabs({ id }: { id: string }) {
    const base = `/admin/surveys/${id}`;
    return <nav aria-label="ניהול הסקר" className={styles.tabs}>
        <NavLink to={`${base}/edit`}>עריכת שאלון</NavLink>
        <NavLink to={`${base}/distribution`}>הפצה</NavLink>
        <NavLink to={`${base}/results`}>תוצאות</NavLink>
    </nav>;
}
