import { NavLink } from "react-router-dom";
import styles from "./SurveyAnalysis.module.scss";

export default function SurveyResultsTabs({ id }: { id: string }) {
    const base = `/admin/surveys/${id}/results`;
    return <nav aria-label="תוצאות הסקר" className={styles.tabs}>
        <NavLink to={base} end>סקירה כללית</NavLink>
        <NavLink to={`${base}/questions`}>ניתוח לפי שאלות</NavLink>
        <NavLink to={`${base}/submissions`}>הגשות אישיות</NavLink>
    </nav>;
}
