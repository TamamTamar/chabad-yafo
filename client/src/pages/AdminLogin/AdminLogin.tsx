import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { AdminButton, AdminCard, AdminDesignScope, AdminInput } from '../../components/AdminUI/AdminPrimitives';
import { getAdminLoginOptions, getAdminSession, loginAdmin, type AdminLoginOptions } from '../../services/adminAuthService';
import { adminAuthFailure, adminLoginErrorMessage } from '../../services/adminAuthErrors';
import { safeAdminReturnPath } from '../../services/adminAuthNavigation';
import styles from './AdminLogin.module.scss';

export default function AdminLogin() {
    const navigate = useNavigate();
    const location = useLocation();
    const query = new URLSearchParams(location.search);
    const destination = safeAdminReturnPath(query.get('returnTo'));
    const reason = query.get('reason');
    const [options, setOptions] = useState<AdminLoginOptions>();
    const [legacy, setLegacy] = useState(false);
    const [checking, setChecking] = useState(true);
    const [availabilityError, setAvailabilityError] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
    const [isSubmitting, setIsSubmitting] = useState(false);
    const submitLock = useRef(false);
    const emailInput = useRef<HTMLInputElement>(null);
    const passwordInput = useRef<HTMLInputElement>(null);
    const errorMessage = useRef<HTMLParagraphElement>(null);

    useEffect(() => {
        let active = true;
        async function initialize() {
            try {
                await getAdminSession();
                if (active) navigate('/admin/dashboard', { replace: true });
                return;
            } catch (failure) {
                if (!active) return;
                const { status } = adminAuthFailure(failure);
                if (status !== 401 && status !== 403) {
                    setAvailabilityError(true); setChecking(false); return;
                }
            }
            try {
                const available = await getAdminLoginOptions();
                if (active) { setOptions(available); setLegacy(!available.personalLoginAvailable); setChecking(false); }
            } catch {
                if (active) { setAvailabilityError(true); setChecking(false); }
            }
        }
        void initialize();
        return () => { active = false; };
    }, [attempt, navigate]);

    useEffect(() => { if (error) errorMessage.current?.focus(); }, [error]);

    async function handleLogin(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (submitLock.current || checking || !options) return;
        const data = new FormData(event.currentTarget);
        const email = String(data.get('username') ?? '').trim();
        const password = String(data.get('password') ?? '');
        const errors: { email?: string; password?: string } = {};
        if (!legacy && (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)) errors.email = 'יש להזין כתובת מייל תקינה.';
        if (!password) errors.password = 'יש להזין סיסמה.';
        else if (new TextEncoder().encode(password).length > 1024) errors.password = 'הסיסמה ארוכה מדי.';
        setFieldErrors(errors); setError('');
        if (errors.email || errors.password) { (errors.email ? emailInput : passwordInput).current?.focus(); return; }
        submitLock.current = true; setIsSubmitting(true);
        let loginSucceeded = false;
        try {
            await loginAdmin(legacy ? { password, legacy: true } : { email, password, rememberMe: data.get('rememberMe') === 'on' });
            loginSucceeded = true;
            await getAdminSession();
            navigate(destination, { replace: true });
        } catch (failure) {
            setError(adminLoginErrorMessage(failure, loginSucceeded, legacy));
        } finally {
            submitLock.current = false; setIsSubmitting(false);
        }
    }

    function switchMode() {
        setLegacy(value => !value); setShowPassword(false); setError(''); setFieldErrors({});
        if (passwordInput.current) passwordInput.current.value = '';
    }

    return <AdminDesignScope className={styles.scope}>
        <main className={styles.page}>
            <AdminCard className={styles.card}>
                <Link className={styles.brand} to="/">בית חב״ד יפו</Link>
                <h1 className={styles.title}>כניסה למערכת הניהול</h1>
                <p className={styles.description}>{legacy ? 'התחברות עם סיסמת הניהול הקיימת' : 'התחברו באמצעות החשבון האישי שלכם'}</p>
                {checking ? <p className={styles.status} role="status">בודק את מצב ההתחברות...</p> : availabilityError ? <>
                    <p className={styles.error} role="alert">שירות ההתחברות אינו זמין כרגע. אפשר לנסות שוב בלי לצאת מהחשבון.</p>
                    <AdminButton variant="primary" className={styles.submit} onClick={() => { setChecking(true); setAvailabilityError(false); setAttempt(value => value + 1); }}>ניסיון חוזר</AdminButton>
                </> : <>
                    {reason === 'expired' && <p className={styles.notice} role="status">ההתחברות פגה. התחברו מחדש כדי להמשיך מהמקום שבו עצרתם.</p>}
                    {reason === 'revoked' && <p className={styles.notice} role="status">ההתחברות הסתיימה. יש להתחבר מחדש כדי להמשיך.</p>}
                    {reason === 'password-changed' && <p className={styles.notice} role="status">הסיסמה עודכנה. יש להתחבר מחדש בכל המכשירים.</p>}
                    <form onSubmit={handleLogin} noValidate aria-label="כניסה למערכת הניהול" aria-busy={isSubmitting}>
                        {!legacy && <div className={styles.field}>
                            <label htmlFor="admin-email">כתובת מייל</label>
                            <AdminInput ref={emailInput} id="admin-email" name="username" type="email" dir="ltr" autoComplete="username" autoCapitalize="none" spellCheck={false} inputMode="email" required maxLength={254} disabled={isSubmitting}
                                aria-invalid={Boolean(fieldErrors.email)} aria-describedby={fieldErrors.email ? 'admin-email-error' : undefined}
                                onInput={() => setFieldErrors(previous => ({ ...previous, email: undefined }))} />
                            {fieldErrors.email && <p id="admin-email-error" className={styles.fieldError}>{fieldErrors.email}</p>}
                        </div>}
                        <div className={styles.field}>
                            <label htmlFor="admin-password">{legacy ? 'סיסמת הניהול' : 'סיסמה'}</label>
                            <div className={styles.passwordField} dir="ltr">
                                <AdminInput ref={passwordInput} id="admin-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" autoCapitalize="none" spellCheck={false} required disabled={isSubmitting}
                                    aria-invalid={Boolean(fieldErrors.password)} aria-describedby={fieldErrors.password ? 'admin-password-error' : undefined} style={{ paddingInlineEnd: '52px' }}
                                    onInput={() => setFieldErrors(previous => ({ ...previous, password: undefined }))} />
                                <AdminButton variant="navigation" className={styles.eye} aria-label={showPassword ? 'הסתרת הסיסמה' : 'הצגת הסיסמה'} aria-pressed={showPassword} aria-controls="admin-password" disabled={isSubmitting} onClick={() => setShowPassword(value => !value)}>
                                    {showPassword ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
                                </AdminButton>
                            </div>
                            {fieldErrors.password && <p id="admin-password-error" className={styles.fieldError}>{fieldErrors.password}</p>}
                        </div>
                        {!legacy && <div className={styles.optionsRow}><label className={styles.remember}>
                            <input type="checkbox" name="rememberMe" disabled={isSubmitting} />
                            <span>זכור אותי במכשיר הזה</span>
                        </label><Link className={styles.forgotLink} to="/admin/forgot-password">שכחתי סיסמה</Link></div>}
                        {error && <p ref={errorMessage} tabIndex={-1} id="admin-login-error" role="alert" className={styles.error}>{error}</p>}
                        <AdminButton variant="primary" type="submit" className={styles.submit} disabled={isSubmitting}>
                            {isSubmitting ? 'מתחבר...' : 'כניסה למערכת'}
                        </AdminButton>
                        <span className={styles.srOnly} role="status">{isSubmitting ? 'ההתחברות מתבצעת, נא להמתין.' : ''}</span>
                    </form>
                    {options?.personalLoginAvailable && options.legacyLoginAvailable && <AdminButton variant="navigation" className={styles.switchMode} disabled={isSubmitting} onClick={switchMode}>
                        {legacy ? 'כניסה עם חשבון אישי' : 'כניסה עם הסיסמה הקודמת'}
                    </AdminButton>}
                </>}
            </AdminCard>
        </main>
    </AdminDesignScope>;
}
