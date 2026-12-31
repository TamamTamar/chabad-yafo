import { useEffect, useState } from 'react';
import { AdminButton, AdminLink } from '../../components/AdminUI';
import http from '../../services/http';
import { useAdminNotifications } from './notificationContext';
import styles from './AdminNotifications.module.scss';
type Queue = { items: Array<{ key: string; title: string; date?: string; target: string }>; hasMore: boolean; next?: string };

// The same compact queue exposes historical work without inventing historical alerts.
export default function PendingWorkItems({ module }: { module: 'registration' | 'documents' | 'finance' }) {
    const state = useAdminNotifications();
    const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
    const [result, setResult] = useState<{ key: string; data?: Queue; error?: string }>();
    const count = state.counters[module] ?? 0, key = `${module}:${count}`;
    useEffect(() => {
        if (!open || !state.available) return;
        const abort = new AbortController();
        http.get<Queue>(`/admin/notifications/work-items/${module}`, { signal: abort.signal }).then(response => { if (!abort.signal.aborted) setResult({ key, data: response.data }); }).catch(() => { if (!abort.signal.aborted) setResult({ key, error: 'לא ניתן לטעון את הממתינים כרגע.' }); });
        return () => abort.abort();
    }, [open, module, key, state.available]);
    if (!state.available || count === 0) return null;
    const current = result?.key === key ? result : undefined;
    async function more() {
        setBusy(true);
        try { const { data } = await http.get<Queue>(`/admin/notifications/work-items/${module}`, { params: { after: current?.data?.next } }); setResult(previous => previous?.key === key ? { key, data: { ...data, items: [...new Map([...(previous.data?.items ?? []), ...data.items].map(item => [item.key, item])).values()] } } : previous); }
        catch { setResult(previous => previous?.key === key ? { ...previous, error: 'טעינת הממתינים הנוספים נכשלה. אפשר לפתוח מחדש את הרשימה.' } : previous); }
        finally { setBusy(false); }
    }
    return <details className={styles.workQueue} open={open} onToggle={event => setOpen(event.currentTarget.open)}><summary>ממתינים לטיפול · {count}</summary>
        {!current ? <p role="status">טוען ממתינים…</p> : current.error ? <p role="alert">{current.error}</p> : <ul>{current.data?.items.map(item => <li key={item.key}><AdminLink href={item.target}>{item.title} · {item.key.slice(-6)}</AdminLink>{item.date && <time dateTime={item.date}>{new Date(item.date).toLocaleDateString('he-IL')}</time>}</li>)}</ul>}
        {current?.data?.hasMore && <AdminButton disabled={busy} onClick={() => void more()}>ממתינים נוספים</AdminButton>}
    </details>;
}
