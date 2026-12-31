import { useEffect, useState } from "react";
import { useSearchParams } from 'react-router-dom';
import { getAllRebbeLetters, updateRebbeLetterStatus } from "../../../../services/adminService";
import type { RebbeLetterAdmin, RebbeLetterStatus } from "../../../../types/chabad";
import styles from "./AdminRebbeLettersTab.module.scss";


const AdminRebbeLettersTab = () => {
    const [letters, setLetters] = useState<RebbeLetterAdmin[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [params] = useSearchParams();
    const record = params.get('record');
    const visibleLetters = record ? letters.filter(letter => letter._id === record) : letters;

    useEffect(() => {
        let active = true;
        const fetchLetters = async () => {
            try {
                const data = await getAllRebbeLetters(record ?? undefined);
                if (active) { setLetters(data); setError(''); }
            } catch {
                if (active) setError('לא ניתן לטעון את המכתב כרגע. נסו לרענן.');
            } finally {
                if (active) setLoading(false);
            }
        };

        fetchLetters();
        return () => { active = false; };
    }, [record]);

    const handleStatusChange = async (
        id: string,
        status: RebbeLetterStatus
    ) => {
        const updatedLetter = await updateRebbeLetterStatus(id, status);

        setLetters((prev) =>
            prev.map((letter) =>
                letter._id === id ? updatedLetter : letter
            )
        );
    };

    if (loading) {
        return <div className={styles.loading}>טוען...</div>;
    }
    if (error) return <div role="alert">{error}</div>;

    

    return (
        <section className={styles.card}>
            {visibleLetters.length === 0 ? (
                <div className={styles.empty}>{record ? 'הרשומה אינה זמינה' : 'עדיין אין מכתבים'}</div>
            ) : (
                <div className={styles.tableWrapper}>
                    <table className={styles.table}>
                        <thead>
                            <tr>
                                <th>שם מלא</th>
                                <th>שם האם</th>
                                <th>טלפון</th>
                                <th>אימייל</th>
                                <th>תוכן המכתב</th>
                                <th>עדכונים</th>
                                <th>סטטוס</th>
                                <th>תאריך</th>
                            </tr>
                        </thead>

                        <tbody>
                            {visibleLetters.map((letter) => (
                                <tr key={letter._id}>
                                    <td data-label="שם מלא">{letter.fullName}</td>
                                    <td data-label="שם האם">{letter.motherName}</td>
                                    <td className={styles.phone} data-label="טלפון"><span dir="ltr">{letter.phone || "-"}</span></td>
                                    <td data-label="אימייל" className={styles.email}>{letter.email || "-"}</td>
                                    <td className={styles.letterText} data-label="תוכן המכתב">{letter.letter || "-"}</td>
                                    <td data-label="עדכונים">{letter.wantsUpdates ? "כן" : "לא"}</td>
                                    <td data-label="סטטוס">
                                        <select
                                            className={styles.statusSelect}
                                            value={letter.status}
                                            onChange={(event) =>
                                                handleStatusChange(
                                                    letter._id,
                                                    event.target.value as RebbeLetterStatus
                                                )
                                            }
                                        >
                                            <option value="new">חדש</option>
                                            <option value="printed">הודפס</option>
                                            <option value="sentToOhel">נשלח לאוהל</option>
                                            <option value="handled">טופל</option>
                                        </select>
                                    </td>
                                    <td data-label="תאריך">
                                        {letter.createdAt
                                            ? new Date(letter.createdAt).toLocaleDateString("he-IL")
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

export default AdminRebbeLettersTab;
