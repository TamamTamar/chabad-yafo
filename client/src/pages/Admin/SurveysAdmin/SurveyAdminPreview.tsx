import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import AdminPageHeader from "../../../components/AdminShell/AdminPageHeader";
import { AdminDesignScope, AdminLink } from "../../../components/AdminUI";
import { getSurveyDetails, surveyAdminError } from "../../../services/surveyAdminService";
import { SurveyForm } from "../../Survey/SurveyPreview";
import styles from "./SurveysAdmin.module.scss";

export default function SurveyAdminPreview() {
    const { id = "" } = useParams();
    const [result, setResult] = useState<Awaited<ReturnType<typeof getSurveyDetails>>>();
    const [error, setError] = useState("");
    useEffect(() => {
        const controller = new AbortController();
        void getSurveyDetails(id, controller.signal).then(data => {
            if (!controller.signal.aborted) setResult(data);
        }).catch(failure => {
            if (!controller.signal.aborted) setError(surveyAdminError(failure, "לא ניתן לטעון את התצוגה המקדימה."));
        });
        return () => controller.abort();
    }, [id]);

    return <>
        <AdminDesignScope className={styles.page}>
            <AdminPageHeader title="תצוגה מקדימה" actions={<AdminLink href="/admin/surveys">חזרה לסקרים</AdminLink>} />
            {error && <p role="alert">{error}</p>}
            {!result && !error && <p role="status">טוען את השאלון…</p>}
            {result && !result.preview && <p>טיוטת הסקר עדיין אינה כוללת שאלות.</p>}
        </AdminDesignScope>
        {result?.preview && <SurveyForm key={result.id} activeSurvey={result.preview} preview />}
    </>;
}
