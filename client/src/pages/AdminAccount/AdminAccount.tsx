import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AdminButton } from '../../components/AdminUI/AdminPrimitives';
import { getAdminSession } from '../../services/adminAuthService';
import { adminPasswordErrorMessage } from '../../services/adminAuthErrors';
import { changeAdminPassword, validateNewAdminPassword } from '../../services/adminPasswordService';
import { PasswordField, PasswordFrame, PasswordSuccess } from '../AdminPasswordRecovery/PasswordFormParts';
import styles from '../AdminLogin/AdminLogin.module.scss';
import AdminSessions from './AdminSessions';

export default function AdminAccount() {
    const [kind, setKind] = useState<'checking' | 'personal' | 'legacy' | 'error'>('checking');
    const [attempt, setAttempt] = useState(0);
    const [submitting, setSubmitting] = useState(false);
    const [success, setSuccess] = useState<{ notificationSent: boolean }>();
    const [errors, setErrors] = useState<{ current?: string; password?: string; confirmation?: string }>({});
    const [error, setError] = useState('');
    const locked = useRef(false);
    const currentInput = useRef<HTMLInputElement>(null), passwordInput = useRef<HTMLInputElement>(null), confirmationInput = useRef<HTMLInputElement>(null);
    const errorElement = useRef<HTMLParagraphElement>(null);
    useEffect(() => {
        let active = true;
        getAdminSession().then(session => { if (active) setKind(session.authKind === 'personal' ? 'personal' : 'legacy'); })
            .catch(() => { if (active) setKind('error'); });
        return () => { active = false; };
    }, [attempt]);
    useEffect(() => { if (error) errorElement.current?.focus(); }, [error]);
    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault(); if (locked.current) return;
        const data = new FormData(event.currentTarget);
        const current = String(data.get('current-password') ?? ''), password = String(data.get('new-password') ?? ''), confirmation = String(data.get('new-confirmation') ?? '');
        const invalid = { ...validateNewAdminPassword(password, confirmation), current: !current ? 'יש להזין את הסיסמה הנוכחית.' : undefined };
        setErrors(invalid); setError('');
        if (invalid.current || invalid.password || invalid.confirmation) { (invalid.current ? currentInput : invalid.password ? passwordInput : confirmationInput).current?.focus(); return; }
        locked.current = true; setSubmitting(true);
        try { setSuccess(await changeAdminPassword(current, password)); }
        catch (failure) { setError(adminPasswordErrorMessage(failure)); }
        finally { locked.current = false; setSubmitting(false); }
    }
    return <><PasswordFrame embedded title="שינוי סיסמה" description="כל ההתחברויות הקיימות יסתיימו לאחר השינוי.">
        {success ? <PasswordSuccess notificationSent={success.notificationSent} /> : kind === 'checking' ? <p role="status">טוען את הגדרות החשבון...</p> : kind === 'legacy' ?
            <p className={styles.notice}>שינוי סיסמה זמין לחשבונות אישיים בלבד. לקבלת עזרה בכניסה הישנה, פנו למנהל האתר.</p> : kind === 'error' ? <>
                <p role="alert" className={styles.error}>לא ניתן לטעון את הגדרות החשבון כרגע.</p>
                <AdminButton variant="primary" className={styles.submit} onClick={() => { setKind('checking'); setAttempt(value => value + 1); }}>ניסיון חוזר</AdminButton>
            </> : <form onSubmit={submit} noValidate aria-label="שינוי סיסמה" aria-busy={submitting}>
                <PasswordField id="current-password" label="סיסמה נוכחית" autoComplete="current-password" disabled={submitting} inputRef={currentInput} error={errors.current} onInput={() => setErrors(previous => ({ ...previous, current: undefined }))} />
                <PasswordField id="new-password" label="סיסמה חדשה" autoComplete="new-password" disabled={submitting} inputRef={passwordInput} error={errors.password} hint="לפחות 15 תווים. אפשר להשתמש במשפט שקל לזכור." onInput={() => setErrors(previous => ({ ...previous, password: undefined }))} />
                <PasswordField id="new-confirmation" label="אימות סיסמה חדשה" autoComplete="new-password" disabled={submitting} inputRef={confirmationInput} error={errors.confirmation} onInput={() => setErrors(previous => ({ ...previous, confirmation: undefined }))} />
                {error && <p className={styles.error} role="alert" ref={errorElement} tabIndex={-1}>{error}</p>}
                <AdminButton variant="primary" type="submit" className={styles.submit} disabled={submitting}>{submitting ? 'שומר...' : 'שינוי הסיסמה'}</AdminButton>
            </form>}
    </PasswordFrame>{kind === 'personal' && !success && <AdminSessions />}</>;
}
