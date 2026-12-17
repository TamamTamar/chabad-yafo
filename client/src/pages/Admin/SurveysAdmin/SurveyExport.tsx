import { useEffect, useRef, useState, type FormEvent } from "react";
import { AdminButton, AdminDialog, AdminSelect } from "../../../components/AdminUI";
import { exportSurveyResults, type SurveyResponseFilters } from "../../../services/surveyAdminService";
import styles from "./SurveyAnalysis.module.scss";

export default function SurveyExport({ id, filters }: {
    id: string;
    filters?: SurveyResponseFilters & { segment?: string[] };
}) {
    const [open, setOpen] = useState(false);
    const [mode, setMode] = useState<"raw" | "summary">("raw");
    const [scope, setScope] = useState("all");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const pending = useRef<AbortController | null>(null);
    useEffect(() => () => pending.current?.abort(), []);

    function close() {
        pending.current?.abort();
        pending.current = null;
        setBusy(false);
        setOpen(false);
    }

    async function download(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (pending.current) return;
        const controller = new AbortController();
        pending.current = controller;
        setBusy(true);
        setError("");
        try {
            const file = await exportSurveyResults(id, mode, scope === "filtered" ? filters : undefined, controller.signal);
            if (controller.signal.aborted) return;
            const url = URL.createObjectURL(file);
            const link = document.createElement("a");
            link.href = url;
            link.download = mode === "raw" ? "תשובות-גולמיות.xlsx" : "תוצאות-מסוכמות.xlsx";
            document.body.append(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
            close();
        } catch {
            if (!controller.signal.aborted) setError("ייצוא הנתונים נכשל. אפשר לנסות שוב.");
        } finally {
            if (pending.current === controller) {
                pending.current = null;
                setBusy(false);
            }
        }
    }

    return <>
        <AdminButton onClick={() => {
            setScope(filters ? "filtered" : "all");
            setError("");
            setOpen(true);
        }}>ייצוא לאקסל</AdminButton>
        {open && <AdminDialog labelledBy="survey-export-title" onClose={close}>
            <h2 id="survey-export-title">ייצוא לאקסל</h2>
            <form onSubmit={download}>
                <div className={styles.filters}>
                    <label>סוג ייצוא<AdminSelect aria-label="סוג ייצוא" data-dialog-initial-focus disabled={busy} value={mode}
                        onChange={event => setMode(event.target.value === "summary" ? "summary" : "raw")}>
                        <option value="raw">תשובות גולמיות</option>
                        <option value="summary">תוצאות מסוכמות</option>
                    </AdminSelect></label>
                    <label>נתונים לייצוא<AdminSelect aria-label="נתונים לייצוא" disabled={busy} value={scope} onChange={event => setScope(event.target.value)}>
                        <option value="all">כל הנתונים</option>
                        <option value="filtered" disabled={!filters}>לפי הסינון הפעיל</option>
                    </AdminSelect></label>
                </div>
                {error && <p role="alert">{error}</p>}
                <div className={styles.actions}>
                    <AdminButton variant="primary" type="submit" disabled={busy}>{busy ? "מכין קובץ…" : "הורדת הקובץ"}</AdminButton>
                    <AdminButton type="button" onClick={close}>ביטול</AdminButton>
                </div>
            </form>
        </AdminDialog>}
    </>;
}
