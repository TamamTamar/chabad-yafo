import { useState, type ReactNode, type Ref } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { AdminButton, AdminCard, AdminDesignScope, AdminInput } from '../../components/AdminUI/AdminPrimitives';
import styles from '../AdminLogin/AdminLogin.module.scss';

export function PasswordFrame({ title, description, children, embedded = false }: { title: string; description: string; children: ReactNode; embedded?: boolean }) {
    return <AdminDesignScope className={styles.scope}><main className={`${styles.page} ${embedded ? styles.accountPage : ''}`}>
        <AdminCard className={styles.card}><Link className={styles.brand} to="/">בית חב״ד יפו</Link>
            <h1 className={styles.title}>{title}</h1><p className={styles.description}>{description}</p>{children}
        </AdminCard>
    </main></AdminDesignScope>;
}
export function PasswordField({ id, label, autoComplete, disabled, error, hint, inputRef, onInput }: {
    id: string; label: string; autoComplete: 'current-password' | 'new-password'; disabled: boolean;
    error?: string; hint?: string; inputRef?: Ref<HTMLInputElement>; onInput?: () => void;
}) {
    const [visible, setVisible] = useState(false);
    const describedBy = [error ? `${id}-error` : '', hint ? `${id}-hint` : ''].filter(Boolean).join(' ') || undefined;
    return <div className={styles.field}><label htmlFor={id}>{label}</label>
        <div className={styles.passwordField} dir="ltr">
            <AdminInput ref={inputRef} id={id} name={id} type={visible ? 'text' : 'password'} autoComplete={autoComplete} autoCapitalize="none" spellCheck={false}
                required disabled={disabled} aria-invalid={Boolean(error)} aria-describedby={describedBy} style={{ paddingInlineEnd: '52px' }} onInput={onInput} />
            <AdminButton className={styles.eye} variant="navigation" aria-label={`${visible ? 'הסתרת' : 'הצגת'} ${label}`} aria-controls={id} aria-pressed={visible} disabled={disabled} onClick={() => setVisible(value => !value)}>
                {visible ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
            </AdminButton>
        </div>
        {hint && <p id={`${id}-hint`} className={styles.hint}>{hint}</p>}
        {error && <p id={`${id}-error`} className={styles.fieldError}>{error}</p>}
    </div>;
}
export function PasswordSuccess({ notificationSent }: { notificationSent: boolean }) {
    return <><p className={styles.notice} role="status">הסיסמה עודכנה. כל ההתחברויות הקודמות וקישורי איפוס הסיסמה בוטלו.</p>
        {!notificationSent && <p className={styles.error} role="alert">הסיסמה נשמרה, אך לא הצלחנו לשלוח את הודעת האישור במייל.</p>}
        <Link to="/admin/login?reason=password-changed" className={`${styles.submit} ${styles.primaryLink}`}>מעבר להתחברות</Link>
    </>;
}
