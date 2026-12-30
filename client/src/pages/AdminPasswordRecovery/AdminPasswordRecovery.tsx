import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLoaderData } from 'react-router-dom';
import { AdminButton, AdminInput } from '../../components/AdminUI/AdminPrimitives';
import { getAdminLoginOptions } from '../../services/adminAuthService';
import { adminAuthFailure, adminPasswordErrorMessage } from '../../services/adminAuthErrors';
import { requestAdminPasswordReset, resetAdminPassword, validateAdminPasswordReset, validateNewAdminPassword } from '../../services/adminPasswordService';
import { PasswordField, PasswordFrame, PasswordSuccess } from './PasswordFormParts';
import styles from '../AdminLogin/AdminLogin.module.scss';

export function AdminForgotPassword() {
    const [availability, setAvailability] = useState<'checking' | 'ready' | 'legacy' | 'error'>('checking');
    const [attempt, setAttempt] = useState(0);
    const [sent, setSent] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    const [emailError, setEmailError] = useState('');
    const locked = useRef(false);
    const emailInput = useRef<HTMLInputElement>(null);
    const errorElement = useRef<HTMLParagraphElement>(null);
    useEffect(() => {
        let active = true;
        getAdminLoginOptions().then(options => { if (active) setAvailability(options.personalLoginAvailable ? 'ready' : 'legacy'); })
            .catch(() => { if (active) setAvailability('error'); });
        return () => { active = false; };
    }, [attempt]);
    useEffect(() => { if (error) errorElement.current?.focus(); }, [error]);
    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault(); if (locked.current) return;
        const email = String(new FormData(event.currentTarget).get('email') ?? '').trim();
        setError(''); setEmailError('');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) { setEmailError('יש להזין כתובת מייל תקינה.'); emailInput.current?.focus(); return; }
        locked.current = true; setSubmitting(true);
        try { await requestAdminPasswordReset(email); setSent(true); }
        catch (failure) { setError(adminPasswordErrorMessage(failure)); }
        finally { locked.current = false; setSubmitting(false); }
    }
    return <PasswordFrame title="שחזור סיסמה" description="הזינו את כתובת המייל המשויכת לחשבון האישי שלכם.">
        {availability === 'checking' ? <p role="status">טוען...</p> : availability === 'error' ? <>
            <p role="alert" className={styles.error}>שירות השחזור אינו זמין כרגע. נסו שוב בעוד מעט.</p>
            <AdminButton className={styles.submit} variant="primary" onClick={() => { setAvailability('checking'); setAttempt(value => value + 1); }}>ניסיון חוזר</AdminButton>
        </> : availability === 'legacy' ? <p className={styles.notice}>שחזור סיסמה זמין לחשבונות אישיים בלבד. לקבלת עזרה בכניסה הישנה, פנו למנהל האתר.</p> : sent ? <>
            <p className={styles.notice} role="status">אם הכתובת משויכת לחשבון מורשה, יישלח אליה קישור לאיפוס סיסמה.</p>
            <p className={styles.hint}>הקישור תקף ל־20 דקות. אם המייל לא הגיע, בדקו גם בתיקיית דואר הזבל.</p>
            <AdminButton className={styles.switchMode} variant="navigation" onClick={() => setSent(false)}>בקשה נוספת או כתובת אחרת</AdminButton>
        </> : <form onSubmit={submit} noValidate aria-label="בקשת שחזור סיסמה" aria-busy={submitting}>
            <div className={styles.field}><label htmlFor="recovery-email">כתובת מייל</label>
                <AdminInput ref={emailInput} id="recovery-email" name="email" type="email" dir="ltr" autoComplete="email" autoCapitalize="none" spellCheck={false} inputMode="email" maxLength={254} required disabled={submitting}
                    aria-invalid={Boolean(emailError)} aria-describedby={emailError ? 'recovery-email-error' : undefined} onInput={() => setEmailError('')} />
                {emailError && <p className={styles.fieldError} id="recovery-email-error">{emailError}</p>}
            </div>
            {error && <p className={styles.error} ref={errorElement} tabIndex={-1} role="alert">{error}</p>}
            <AdminButton type="submit" className={styles.submit} variant="primary" disabled={submitting}>{submitting ? 'שולח...' : 'שליחת קישור לאיפוס'}</AdminButton>
        </form>}
        <Link className={styles.backLink} to="/admin/login">חזרה להתחברות</Link>
    </PasswordFrame>;
}

export function AdminResetPassword() {
    const initial = useLoaderData() as { token: string };
    const [token, setToken] = useState(initial.token);
    const [linkState, setLinkState] = useState<'checking' | 'ready' | 'invalid' | 'error'>(token ? 'checking' : 'invalid');
    const [attempt, setAttempt] = useState(0);
    const [success, setSuccess] = useState<{ notificationSent: boolean }>();
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    const [errors, setErrors] = useState<{ password?: string; confirmation?: string }>({});
    const passwordInput = useRef<HTMLInputElement>(null), confirmationInput = useRef<HTMLInputElement>(null);
    const errorElement = useRef<HTMLParagraphElement>(null);
    const locked = useRef(false);
    useEffect(() => {
        if (!token || success) return;
        let active = true;
        validateAdminPasswordReset(token).then(() => { if (active) setLinkState('ready'); }).catch(failure => {
            if (active) { setLinkState(adminAuthFailure(failure).code === 'PASSWORD_LINK_UNAVAILABLE' ? 'invalid' : 'error'); setError(adminPasswordErrorMessage(failure)); }
        });
        return () => { active = false; };
    }, [token, attempt, success]);
    useEffect(() => { if (error) errorElement.current?.focus(); }, [error]);
    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault(); if (locked.current) return;
        const data = new FormData(event.currentTarget);
        const password = String(data.get('reset-password') ?? ''), confirmation = String(data.get('reset-confirmation') ?? '');
        const invalid = validateNewAdminPassword(password, confirmation); setErrors(invalid); setError('');
        if (invalid.password || invalid.confirmation) { (invalid.password ? passwordInput : confirmationInput).current?.focus(); return; }
        locked.current = true; setSubmitting(true);
        try { const result = await resetAdminPassword(token, password); setSuccess(result); setToken(''); }
        catch (failure) {
            if (adminAuthFailure(failure).code === 'PASSWORD_LINK_UNAVAILABLE') setLinkState('invalid');
            else setError(adminPasswordErrorMessage(failure));
        } finally { locked.current = false; setSubmitting(false); }
    }
    const invalid = !success && linkState === 'invalid';
    return <PasswordFrame title={success ? 'הסיסמה עודכנה' : invalid ? 'הקישור אינו זמין' : 'בחירת סיסמה חדשה'}
        description={invalid ? 'הקישור אינו תקף, פג תוקפו או שכבר נעשה בו שימוש.' : 'כל ההתחברויות הקודמות יסתיימו לאחר האיפוס.'}>
        {success ? <PasswordSuccess notificationSent={success.notificationSent} /> : invalid ? <>
            <Link className={`${styles.submit} ${styles.primaryLink}`} to="/admin/forgot-password">בקשת קישור חדש</Link>
        </> : linkState === 'checking' ? <p role="status">בודק את קישור האיפוס...</p> : linkState === 'error' ? <>
            <p className={styles.error} role="alert">{error}</p>
            <AdminButton className={styles.submit} variant="primary" onClick={() => { setLinkState('checking'); setAttempt(value => value + 1); }}>ניסיון חוזר</AdminButton>
        </> : <form onSubmit={submit} noValidate aria-label="איפוס סיסמה" aria-busy={submitting}>
            <PasswordField id="reset-password" label="סיסמה חדשה" autoComplete="new-password" disabled={submitting} inputRef={passwordInput} error={errors.password}
                hint="לפחות 15 תווים. אפשר להשתמש במשפט שקל לזכור." onInput={() => setErrors(previous => ({ ...previous, password: undefined }))} />
            <PasswordField id="reset-confirmation" label="אימות סיסמה חדשה" autoComplete="new-password" disabled={submitting} inputRef={confirmationInput} error={errors.confirmation}
                onInput={() => setErrors(previous => ({ ...previous, confirmation: undefined }))} />
            {error && <p className={styles.error} role="alert" ref={errorElement} tabIndex={-1}>{error}</p>}
            <AdminButton type="submit" className={styles.submit} variant="primary" disabled={submitting}>{submitting ? 'שומר...' : 'שמירת הסיסמה החדשה'}</AdminButton>
        </form>}
        {!success && <Link className={styles.backLink} to="/admin/login">חזרה להתחברות</Link>}
    </PasswordFrame>;
}
