import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AdminCard, AdminDesignScope, AdminLink } from '../../components/AdminUI';
import AdminPageHeader from '../../components/AdminShell/AdminPageHeader';
import http, { apiBaseUrl } from '../../services/http';
import styles from './AdminNotifications.module.scss';

type RecordDetail = { id: string; module: string; title: string; status: string; amount?: number; revision?: number; date?: string; replaced: boolean; purpose?: string; download?: string; related: string };
const statusLabels: Record<string, string> = { reported: 'דיווח תשלום — לא אימות עצמאי', pendingReview: 'ממתין לבדיקה', completed: 'אושר', requiresCorrection: 'נדרש תיקון', confirmed: 'אישור תשלום שמור', failed: 'נכשל', active: 'הצעה תקפה', invalid: 'הצעה נפסלה', refunded: 'הוחזר', cancelled: 'בוטל' };
export default function NotificationRecord() {
    const { module = '', id = '' } = useParams();
    const [result, setResult] = useState<{ key: string; data?: RecordDetail; error?: string }>();
    const key = `${module}:${id}`;
    useEffect(() => {
        const abort = new AbortController();
        http.get<RecordDetail>(`/admin/notifications/record/${encodeURIComponent(module)}/${encodeURIComponent(id)}`, { signal: abort.signal }).then(response => { if (!abort.signal.aborted) setResult({ key, data: response.data }); }).catch(() => { if (!abort.signal.aborted) setResult({ key, error: 'הרשומה אינה זמינה או שאין אפשרות לטעון אותה כרגע.' }); });
        return () => abort.abort();
    }, [module, id, key]);
    const row = result?.key === key ? result.data : undefined;
    return <AdminDesignScope><main className={styles.record}>
        <AdminPageHeader title={row?.title ?? 'פרטי הרשומה'} actions={<AdminLink href="/admin/notifications">חזרה להתראות</AdminLink>} />
        {result?.key !== key ? <p role="status">טוען רשומה…</p> : result.error ? <p role="alert">{result.error}</p> : row && <AdminCard>
            <h2>פרטי הרשומה שהתקבלה</h2>
            {row.replaced && <p role="status">זו הגשה קודמת שהוחלפה. הטיפול מתבצע בגרסה הנוכחית בתיק.</p>}
            <dl><dt>מזהה רשומה</dt><dd dir="ltr">{row.id}</dd><dt>מצב</dt><dd>{statusLabels[row.status] ?? row.status}</dd>
                {row.date && <><dt>מועד קבלה</dt><dd>{new Date(row.date).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' })}</dd></>}
                {row.revision !== undefined && <><dt>גרסת הגשה</dt><dd>{row.revision}</dd></>}
                {row.amount !== undefined && <><dt>סכום</dt><dd>{new Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS' }).format(row.amount)}</dd></>}
                {row.purpose && <><dt>סוג חיוב</dt><dd>{{ deposit: 'מקדמה', firstMonth: 'חודש ראשון', recurring: 'הוראת קבע' }[row.purpose] ?? row.purpose}</dd></>}
            </dl>{row.download && <AdminLink href={`${apiBaseUrl}${row.download}`}>פתיחת המסמך שהוגש</AdminLink>}<AdminLink href={row.related}>פתיחת מסך הטיפול</AdminLink>
        </AdminCard>}
    </main></AdminDesignScope>;
}
