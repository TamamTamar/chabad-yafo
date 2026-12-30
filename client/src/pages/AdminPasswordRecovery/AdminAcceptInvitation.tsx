import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLoaderData } from 'react-router-dom';
import { AdminButton } from '../../components/AdminUI/AdminPrimitives';
import { adminAuthFailure, adminManagementErrorMessage } from '../../services/adminAuthErrors';
import { acceptAdminInvitation, validateAdminInvitation } from '../../services/adminUserManagementService';
import { validateNewAdminPassword } from '../../services/adminPasswordService';
import { PasswordField, PasswordFrame } from './PasswordFormParts';
import styles from '../AdminLogin/AdminLogin.module.scss';

export default function AdminAcceptInvitation() {
    const initial = useLoaderData() as { token: string };
    const [token, setToken] = useState(initial.token);
    const [state, setState] = useState<'checking' | 'ready' | 'invalid' | 'error' | 'success'>(token ? 'checking' : 'invalid');
    const [attempt, setAttempt] = useState(0);
    const [busy, setBusy] = useState(false), [error, setError] = useState('');
    const [errors, setErrors] = useState<{ password?: string; confirmation?: string }>({});
    const passwordRef = useRef<HTMLInputElement>(null), confirmationRef = useRef<HTMLInputElement>(null), errorRef = useRef<HTMLParagraphElement>(null);
    const locked = useRef(false);
    useEffect(() => {
        if (!token) return;
        let active = true;
        validateAdminInvitation(token).then(() => { if (active) setState('ready'); }).catch(failure => {
            if (active) { setState(adminAuthFailure(failure).code === 'INVITATION_LINK_UNAVAILABLE' ? 'invalid' : 'error'); setError(adminManagementErrorMessage(failure)); }
        });
        return () => { active = false; };
    }, [token, attempt]);
    useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);
    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault(); if (locked.current) return;
        const data = new FormData(event.currentTarget), password = String(data.get('invitation-password') ?? ''), confirmation = String(data.get('invitation-confirmation') ?? '');
        const invalid = validateNewAdminPassword(password, confirmation); setErrors(invalid); setError('');
        if (invalid.password || invalid.confirmation) { (invalid.password ? passwordRef : confirmationRef).current?.focus(); return; }
        locked.current = true; setBusy(true);
        try { await acceptAdminInvitation(token, password); setState('success'); setToken(''); }
        catch (failure) { if (adminAuthFailure(failure).code === 'INVITATION_LINK_UNAVAILABLE') setState('invalid'); else setError(adminManagementErrorMessage(failure)); }
        finally { locked.current = false; setBusy(false); }
    }
    return <PasswordFrame title={state === 'success' ? 'החשבון הופעל' : state === 'invalid' ? 'ההזמנה אינה זמינה' : 'הפעלת חשבון מנהל'}
        description={state === 'invalid' ? 'ההזמנה אינה תקפה, פג תוקפה או שכבר נעשה בה שימוש.' : 'בחרו סיסמה אישית כדי להשלים את ההזמנה.'}>
        {state === 'success' ? <><p className={styles.notice} role="status">הסיסמה נשמרה והחשבון הופעל. אפשר להתחבר באמצעות כתובת המייל והסיסמה שבחרתם.</p>
            <Link className={`${styles.submit} ${styles.primaryLink}`} to="/admin/login">מעבר להתחברות</Link></> : state === 'invalid' ? <p className={styles.notice}>לקבלת קישור חדש, פנו למנהל ששלח את ההזמנה.</p> : state === 'checking' ? <p role="status">בודק את ההזמנה...</p> : state === 'error' ? <>
                <p ref={errorRef} tabIndex={-1} role="alert" className={styles.error}>{error}</p>
                <AdminButton className={styles.submit} variant="primary" onClick={() => { setState('checking'); setAttempt(value => value + 1); }}>ניסיון חוזר</AdminButton>
            </> : <form noValidate aria-label="הפעלת חשבון מנהל" aria-busy={busy} onSubmit={submit}>
                <PasswordField id="invitation-password" label="סיסמה אישית" autoComplete="new-password" disabled={busy} inputRef={passwordRef} error={errors.password} hint="לפחות 15 תווים. אפשר להשתמש במשפט שקל לזכור." onInput={() => setErrors(previous => ({ ...previous, password: undefined }))} />
                <PasswordField id="invitation-confirmation" label="אימות סיסמה אישית" autoComplete="new-password" disabled={busy} inputRef={confirmationRef} error={errors.confirmation} onInput={() => setErrors(previous => ({ ...previous, confirmation: undefined }))} />
                {error && <p ref={errorRef} tabIndex={-1} role="alert" className={styles.error}>{error}</p>}
                <AdminButton type="submit" className={styles.submit} variant="primary" disabled={busy}>{busy ? 'מפעיל...' : 'הפעלת החשבון'}</AdminButton>
            </form>}
        {state !== 'success' && <Link className={styles.backLink} to="/admin/login">חזרה להתחברות</Link>}
    </PasswordFrame>;
}
