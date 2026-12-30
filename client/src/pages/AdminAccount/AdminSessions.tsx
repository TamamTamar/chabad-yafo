import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AdminBadge, AdminButton, AdminCard, AdminDesignScope } from '../../components/AdminUI/AdminPrimitives';
import AdminConfirmDialog from '../../components/AdminUI/AdminConfirmDialog';
import { adminManagementErrorMessage } from '../../services/adminAuthErrors';
import { getActiveAdminSessions, logoutAllAdminSessions, revokeAdminSession, type ActiveAdminSession } from '../../services/adminUserManagementService';
import authStyles from '../AdminLogin/AdminLogin.module.scss';
import styles from './AdminSessions.module.scss';
const date = (value: string) => new Date(value).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' });
export default function AdminSessions() {
    const [sessions, setSessions] = useState<ActiveAdminSession[]>([]), [loading, setLoading] = useState(true), [attempt, setAttempt] = useState(0);
    const [error, setError] = useState(''), [busy, setBusy] = useState(false), [notice, setNotice] = useState('');
    const [action, setAction] = useState<ActiveAdminSession | 'all'>();
    const locked = useRef(false), navigate = useNavigate();
    useEffect(() => {
        let active = true;
        getActiveAdminSessions().then(data => { if (active) { setSessions(data); setLoading(false); setError(''); } })
            .catch(failure => { if (active) { setError(adminManagementErrorMessage(failure)); setLoading(false); } });
        return () => { active = false; };
    }, [attempt]);
    async function confirm() {
        if (!action || locked.current) return;
        locked.current = true; setBusy(true); setError('');
        try {
            if (action === 'all') { await logoutAllAdminSessions(); navigate('/admin/login?reason=revoked', { replace: true }); }
            else {
                const result = await revokeAdminSession(action.id);
                if (result.currentSessionRevoked) navigate('/admin/login?reason=revoked', { replace: true });
                else { setNotice('ההתחברות בוטלה.'); setAction(undefined); setLoading(true); setAttempt(value => value + 1); }
            }
        } catch (failure) { setError(adminManagementErrorMessage(failure)); setAction(undefined); }
        finally { locked.current = false; setBusy(false); }
    }
    return <AdminDesignScope className={authStyles.scope}><section className={styles.section} aria-labelledby="admin-sessions-title"><AdminCard className={styles.card}>
        <h2 id="admin-sessions-title">התחברויות פעילות</h2><p>אפשר לסיים התחברות ממכשיר אחר או להתנתק מכל המכשירים.</p>
        {notice && <p role="status" className={styles.notice}>{notice}</p>}
        {loading ? <p role="status">טוען התחברויות...</p> : <>
            {error && <><p role="alert" className={styles.error}>{error}</p><AdminButton onClick={() => { setLoading(true); setAttempt(value => value + 1); }}>ניסיון חוזר</AdminButton></>}
            <ul className={styles.list}>{sessions.map(session => <li key={session.id}>
                <div><strong>{session.deviceLabel}</strong>{session.current && <AdminBadge>המכשיר הזה</AdminBadge>}
                    <p>התחברות: {date(session.createdAt)}</p><p>פעילות אחרונה: {date(session.lastSeenAt)}</p><p>תוקף מרבי: {date(session.expiresAt)}</p>
                </div><AdminButton disabled={busy} onClick={() => setAction(session)}>{session.current ? 'התנתקות מהמכשיר הזה' : 'ביטול התחברות'}</AdminButton>
            </li>)}</ul>
            {!error && !sessions.length && <p>אין התחברויות פעילות להצגה.</p>}
            <AdminButton variant="danger" disabled={busy} onClick={() => setAction('all')}>יציאה מכל המכשירים</AdminButton>
        </>}
        <AdminConfirmDialog open={Boolean(action)} title={action === 'all' ? 'יציאה מכל המכשירים' : 'ביטול התחברות'} message={action === 'all' ? 'כל ההתחברויות יסתיימו, כולל ההתחברות הנוכחית. יהיה צורך להתחבר מחדש.' : 'ההתחברות שנבחרה תסתיים. יהיה צורך להתחבר מחדש במכשיר הזה.'} confirmLabel="אישור יציאה" busy={busy} onConfirm={() => { void confirm(); }} onClose={() => setAction(undefined)} />
    </AdminCard></section></AdminDesignScope>;
}
