import { useSearchParams } from 'react-router-dom';
import http from '../../../../services/http';
import { AdminSelect } from '../../../../components/AdminUI';
import { useEffect, useState } from "react";
import { getAllFamilies } from "../../../../services/adminService";
import type { FamilyAdmin } from "../../../../types/family";
import styles from "./AdminFamiliesTab.module.scss";

const AdminFamiliesTab = () => {
    const [families, setFamilies] = useState<FamilyAdmin[]>([]);
    const [params] = useSearchParams();
    const record = params.get('record');
    const [error, setError] = useState('');
    const [saving, setSaving] = useState('');
    const states: Record<string, string> = { unclassified: 'טרם סווג', new: 'חדש', in_progress: 'בטיפול', handled: 'טופל' };
    const [loading, setLoading] = useState(true);
    const [loadedFor, setLoadedFor] = useState<string | null>(null);

    useEffect(() => {
        let active = true;
        const fetchFamilies = async () => {
            try {
                const data = await getAllFamilies(record ?? undefined);

                if (active) { setFamilies(data); setError(''); }
            } catch {
                if (active) setError('לא ניתן לטעון משפחות כרגע. נסו לרענן.');
            } finally {
                if (active) { setLoading(false); setLoadedFor(record); }
            }
        };

        fetchFamilies();
        return () => { active = false; };
    }, [record]);

    if (loading || loadedFor !== record) {
        return <div className={styles.loading}>טוען...</div>;
    }

    async function changeStatus(family: FamilyAdmin, status: string) {
        setSaving(family._id); setError('');
        try { const { data } = await http.patch(`/admin/families/${family._id}/work-status`, { status, revision: family.workRevision ?? 0 }); setFamilies(current => current.map(row => row._id === family._id ? data.data : row)); }
        catch { setError('העדכון לא נשמר. ייתכן שהרשומה השתנתה אצל מנהל אחר. רעננו ונסו שוב.'); }
        finally { setSaving(''); }
    }
    return (
        <section className={styles.card}>{error && <p role="alert">{error}</p>}
            {families.length === 0 ? (
                <div className={styles.empty}>
                    עדיין אין משפחות רשומות
                </div>
            ) : (
                <div className={styles.tableWrapper}>
                    <table className={styles.table}>
                        <thead>
                            <tr>
                                <th>שם הורה</th>
                                <th>טלפון</th>
                                <th>אזור</th>
                                <th>גילאי ילדים</th>
                                <th>תחומי עניין</th>
                                <th>מה חסר באזור</th>
                                <th>עדכונים</th>
                                <th>מצב טיפול</th><th>תאריך</th>
                            </tr>
                        </thead>

                        <tbody>
                            {families.map((family) => (
                                <tr key={family._id}>
                                    <td data-label="שם הורה">{family.parentName}</td>

                                    <td className={styles.phone} data-label="טלפון">
                                        <span dir="ltr">{family.phone}</span>
                                    </td>

                                    <td data-label="אזור">{family.area}</td>

                                    <td data-label="גילאי ילדים">
                                        <div className={styles.tagList}>
                                            {family.ages.map((age) => (
                                                <span
                                                    key={age}
                                                    className={styles.tag}
                                                >
                                                    {age}
                                                </span>
                                            ))}
                                        </div>
                                    </td>

                                    <td data-label="תחומי עניין">
                                        <div className={styles.tagList}>
                                            {family.interests.map((interest) => (
                                                <span
                                                    key={interest}
                                                    className={styles.tag}
                                                >
                                                    {interest}
                                                </span>
                                            ))}
                                        </div>
                                    </td>

                                    <td data-label="מה חסר באזור">{family.missing || "-"}</td>

                                    <td data-label="עדכונים">
                                        <span
                                            className={
                                                family.updates
                                                    ? styles.yes
                                                    : styles.no
                                            }
                                        >
                                            {family.updates ? "כן" : "לא"}
                                        </span>
                                    </td>

                                    <td data-label="מצב טיפול"><AdminSelect aria-label={`מצב טיפול: ${family.parentName}`} disabled={saving === family._id} value={family.workStatus ?? 'unclassified'} onChange={event => void changeStatus(family, event.target.value)}>{Object.entries(states).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</AdminSelect></td><td data-label="תאריך">
                                        {family.createdAt
                                            ? new Date(
                                                family.createdAt
                                            ).toLocaleDateString("he-IL")
                                            : "-"}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
};

export default AdminFamiliesTab;
