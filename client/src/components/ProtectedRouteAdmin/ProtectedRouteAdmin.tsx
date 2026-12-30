import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import AdminShell from '../AdminShell/AdminShell';
import { AdminButton, AdminCard, AdminDesignScope } from '../AdminUI/AdminPrimitives';
import { getAdminSession } from '../../services/adminAuthService';
import { adminAuthFailure } from '../../services/adminAuthErrors';
import { adminLoginUrl } from '../../services/adminAuthNavigation';
import styles from './ProtectedRouteAdmin.module.scss';

type SessionState = { kind: 'loading' } | { kind: 'ready'; label?: string; personalAccount: boolean } | { kind: 'unauthorized'; code?: string } | { kind: 'unavailable' };
export default function ProtectedRouteAdmin({ children }: { children: React.ReactNode }) {
    const [state, setState] = useState<SessionState>({ kind: 'loading' });
    const [attempt, setAttempt] = useState(0);
    const location = useLocation();
    useEffect(() => {
        let active = true;
        getAdminSession().then(session => {
            if (active) setState({ kind: 'ready', label: session.user?.label, personalAccount: session.authKind === 'personal' });
        }).catch(error => {
            if (!active) return;
            const { status, code } = adminAuthFailure(error);
            setState(status === 401 || status === 403 ? { kind: 'unauthorized', code } : { kind: 'unavailable' });
        });
        return () => { active = false; };
    }, [attempt, location.key]);

    if (state.kind === 'ready') return <AdminShell adminLabel={state.label} personalAccount={state.personalAccount}>{children}</AdminShell>;
    if (state.kind === 'unauthorized') return <Navigate to={adminLoginUrl(`${location.pathname}${location.search}${location.hash}`, state.code)} replace />;
    return <AdminDesignScope className={styles.page}>
        <main><AdminCard className={styles.card}>
            {state.kind === 'loading' ? <p role="status">בודק את מצב ההתחברות...</p> : <>
                <h1>לא ניתן לבדוק את ההתחברות כרגע</h1>
                <p role="alert">ייתכן שמדובר בתקלה זמנית או בבעיית חיבור. אפשר לנסות שוב בלי לצאת מהחשבון.</p>
                <AdminButton variant="primary" onClick={() => { setState({ kind: 'loading' }); setAttempt(value => value + 1); }}>ניסיון חוזר</AdminButton>
            </>}
        </AdminCard></main>
    </AdminDesignScope>;
}
