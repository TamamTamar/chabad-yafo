import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { AdminBadge, AdminButton, AdminCard, AdminDesignScope, AdminInput, AdminTable } from '../../components/AdminUI/AdminPrimitives';
import AdminDialog from '../../components/AdminUI/AdminDialog';
import { adminManagementErrorMessage } from '../../services/adminAuthErrors';
import { createAdminUser, editAdminUser, getAdminUsers, resendAdminInvitation, setAdminUserStatus, type AdminUserRecord } from '../../services/adminUserManagementService';
import { PasswordField } from '../AdminPasswordRecovery/PasswordFormParts';
import authStyles from '../AdminLogin/AdminLogin.module.scss';
import styles from './AdminUsers.module.scss';

type Action = { kind: 'create' } | { kind: 'edit' | 'disable' | 'enable' | 'invite'; user: AdminUserRecord };
const labels = { invited: 'ממתין להפעלה', active: 'פעיל', disabled: 'מושבת' };
const titles = { create: 'הוספת מנהל', edit: 'עריכת מנהל', disable: 'השבתת מנהל', enable: 'הפעלה מחדש', invite: 'שליחת הזמנה מחדש' };
export default function AdminUsers() {
    const [users, setUsers] = useState<AdminUserRecord[]>([]), [currentId, setCurrentId] = useState('');
    const [loading, setLoading] = useState(true), [loadError, setLoadError] = useState(''), [attempt, setAttempt] = useState(0);
    const [action, setAction] = useState<Action>(), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
    const locked = useRef(false);
    useEffect(() => {
        let active = true;
        getAdminUsers().then(result => { if (active) { setUsers(result.data); setCurrentId(result.currentUserId); setLoading(false); setLoadError(''); } })
            .catch(failure => { if (active) { setLoadError(adminManagementErrorMessage(failure)); setLoading(false); } });
        return () => { active = false; };
    }, [attempt]);
    function open(next: Action) { setAction(next); setError(''); setNotice(''); }
    async function submit(name: string, email: string, password: string) {
        if (!action || locked.current) return;
        locked.current = true; setBusy(true); setError('');
        try {
            const result = action.kind === 'create' ? await createAdminUser(name, email, password)
                : action.kind === 'edit' ? await editAdminUser(action.user, name, email, password)
                : action.kind === 'invite' ? await resendAdminInvitation(action.user, password)
                : await setAdminUserStatus(action.user, action.kind === 'disable' ? 'disabled' : 'active', password);
            setNotice(result.invitationSent === false ? 'החשבון נשמר, אך שליחת ההזמנה נכשלה. אפשר לשלוח הזמנה מחדש לאחר זמן ההמתנה.'
                : result.invitationSent ? 'החשבון נשמר ונשלחה הזמנה התקפה ל־24 שעות. הקישור הקודם בוטל.' : 'פרטי החשבון עודכנו.');
            setAction(undefined); setLoading(true); setAttempt(value => value + 1);
        } catch (failure) { setError(adminManagementErrorMessage(failure)); }
        finally { locked.current = false; setBusy(false); }
    }
    return <AdminDesignScope className={authStyles.scope}><main className={styles.page}>
        <div className={styles.header}><div><h1>ניהול מנהלים</h1><p>חשבונות אישיים והזמנות למערכת הניהול</p></div><AdminButton variant="primary" disabled={loading || Boolean(loadError)} onClick={() => open({ kind: 'create' })}>הוספת מנהל</AdminButton></div>
        {notice && <p className={styles.notice} role="status">{notice}</p>}
        {loading ? <p role="status">טוען את חשבונות המנהלים...</p> : loadError ? <AdminCard><p role="alert">{loadError}</p><AdminButton onClick={() => { setLoading(true); setAttempt(value => value + 1); }}>ניסיון חוזר</AdminButton></AdminCard> : <AdminCard>
            <AdminTable className={styles.table}><caption className={styles.srOnly}>חשבונות מנהלים</caption><thead><tr><th scope="col">שם</th><th scope="col">מייל</th><th scope="col">סטטוס</th><th scope="col">פעולות</th></tr></thead>
                <tbody>{users.map(user => <tr key={user.id}><td>{user.displayName}{user.id === currentId && <small className={styles.self}>החשבון שלך</small>}</td><td><span dir="ltr">{user.email}</span></td>
                    <td><AdminBadge tone={user.status === 'active' ? 'success' : user.status === 'invited' ? 'warning' : 'neutral'}>{labels[user.status]}</AdminBadge></td>
                    <td><div className={styles.actions}>
                        <AdminButton aria-label={`עריכת ${user.displayName}`} onClick={() => open({ kind: 'edit', user })}>עריכה</AdminButton>
                        {user.status === 'invited' && <AdminButton aria-label={`שליחת הזמנה מחדש עבור ${user.displayName}`} onClick={() => open({ kind: 'invite', user })}>שליחת הזמנה מחדש</AdminButton>}
                        <AdminButton variant={user.status === 'disabled' ? 'secondary' : 'danger'} disabled={user.id === currentId} aria-label={`${user.status === 'disabled' ? 'הפעלת' : 'השבתת'} ${user.displayName}`} onClick={() => open({ kind: user.status === 'disabled' ? 'enable' : 'disable', user })}>
                            {user.status === 'disabled' ? 'הפעלה מחדש' : 'השבתה'}
                        </AdminButton>
                    </div></td></tr>)}</tbody>
            </AdminTable>
            {!users.length && <p>לא נמצאו חשבונות מנהלים.</p>}
        </AdminCard>}
        {action && <UserActionDialog key={action.kind + ('user' in action ? action.user.id : '')} action={action} own={'user' in action && action.user.id === currentId} busy={busy} error={error} onClose={() => { if (!busy) setAction(undefined); }} onSubmit={submit} />}
    </main></AdminDesignScope>;
}
function UserActionDialog({ action, own, busy, error, onClose, onSubmit }: { action: Action; own: boolean; busy: boolean; error: string; onClose: () => void; onSubmit: (name: string, email: string, password: string) => Promise<void> }) {
    const id = useId(), nameRef = useRef<HTMLInputElement>(null), emailRef = useRef<HTMLInputElement>(null), passwordRef = useRef<HTMLInputElement>(null), errorRef = useRef<HTMLParagraphElement>(null);
    const [validation, setValidation] = useState('');
    const identityForm = action.kind === 'create' || action.kind === 'edit';
    useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);
    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault(); if (busy) return;
        const data = new FormData(event.currentTarget), name = String(data.get('displayName') ?? '').trim(), email = String(data.get('email') ?? '').trim(), password = String(data.get('manager-password') ?? '');
        if (identityForm && (!name || name.length > 100)) { setValidation('יש להזין שם תקין.'); nameRef.current?.focus(); return; }
        if (identityForm && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)) { setValidation('יש להזין כתובת מייל תקינה.'); emailRef.current?.focus(); return; }
        if (!password) { setValidation('יש להזין את הסיסמה שלכם לאישור הפעולה.'); passwordRef.current?.focus(); return; }
        setValidation(''); void onSubmit(name, email, password);
    }
    return <AdminDialog labelledBy={id} onClose={onClose} className={styles.dialog}><form className={styles.form} onSubmit={submit} noValidate aria-busy={busy}>
        <h2 id={id}>{titles[action.kind]}</h2>
        {action.kind === 'create' ? <p>יישלח קישור הזמנה ל־24 שעות. המנהל החדש יבחר סיסמה אישית.</p> : <p>{action.user.displayName} · <span dir="ltr">{action.user.email}</span></p>}
        {action.kind === 'disable' && <p>ההשבתה תבטל את ההתחברויות ואת קישורי ההזמנה והאיפוס של החשבון.</p>}
        {action.kind === 'enable' && <p>חשבון שכבר הופעל יוכל להתחבר מחדש. לחשבון שעדיין לא בחר סיסמה תישלח הזמנה חדשה.</p>}
        {action.kind === 'invite' && <p>הקישור הקודם יבוטל ותישלח הזמנה חדשה ל־24 שעות.</p>}
        {identityForm && <>
            <label htmlFor={`${id}-name`}>שם<AdminInput ref={nameRef} id={`${id}-name`} name="displayName" defaultValue={'user' in action ? action.user.displayName : ''} autoComplete="off" maxLength={100} required disabled={busy} data-dialog-initial-focus /></label>
            <label htmlFor={`${id}-email`}>כתובת מייל<AdminInput ref={emailRef} id={`${id}-email`} name="email" type="email" dir="ltr" defaultValue={'user' in action ? action.user.email : ''} autoComplete="off" autoCapitalize="none" spellCheck={false} required readOnly={own} disabled={busy} maxLength={254} /></label>
            {action.kind === 'edit' && <p>{own ? 'לשינוי כתובת המייל שלכם יש לפנות למנהל אחר.' : 'שינוי המייל מבטל את ההתחברויות ומצריך הזמנה חדשה. חשבון מושבת יישאר מושבת.'}</p>}
        </>}
        <PasswordField id="manager-password" label="הסיסמה שלך לאישור הפעולה" autoComplete="current-password" disabled={busy} inputRef={passwordRef} />
        {validation && <p role="alert" className={styles.error}>{validation}</p>}{error && <p role="alert" tabIndex={-1} ref={errorRef} className={styles.error}>{error}</p>}
        <div className={styles.actions}><AdminButton type="submit" variant={action.kind === 'disable' ? 'danger' : 'primary'} disabled={busy}>{busy ? 'מבצע...' : 'אישור הפעולה'}</AdminButton><AdminButton disabled={busy} onClick={onClose}>ביטול</AdminButton></div>
    </form></AdminDialog>;
}
