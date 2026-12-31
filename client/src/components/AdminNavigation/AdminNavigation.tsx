import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown, LogOut, Landmark, CircleUserRound } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { logoutAdmin } from '../../services/adminAuthService';
import { adminGroups, resolveAdminLocation } from './adminNavigationConfig';
import styles from './AdminNavigation.module.scss';
import { AdminModuleIndicator } from '../../features/adminNotifications/AdminNotifications';
import { useAdminNotifications } from '../../features/adminNotifications/notificationContext';
import AdminTooltip from '../AdminUI/AdminTooltip';

const storageKey = 'admin.navigation.groups';
export default function AdminNavigation({ onNavigate, modernDark = false, personalAccount = false, notificationAction }: { onNavigate?: () => void; modernDark?: boolean; personalAccount?: boolean; notificationAction?: ReactNode }) {
    const { pathname, search } = useLocation();
    const navigate = useNavigate();
    const active = resolveAdminLocation(pathname, search);
    const notifications = useAdminNotifications();
    const [open, setOpen] = useState<Record<string, boolean>>(() => {
        try { return { website: true, daycare: true, internal: true, ...JSON.parse(sessionStorage.getItem(storageKey) ?? '{}'), [active.groupId]: true }; }
        catch { return { website: true, daycare: true, internal: true }; }
    });
    const [loggingOut, setLoggingOut] = useState(false);
    const [error, setError] = useState('');
    const locationKey = `${pathname}${search}`;
    const [previousLocation, setPreviousLocation] = useState(locationKey);
    // Reopen the destination group on navigation; manual folding remains possible between navigations.
    if (previousLocation !== locationKey) {
        setPreviousLocation(locationKey);
        if (!open[active.groupId]) setOpen(current => ({ ...current, [active.groupId]: true }));
    }
    useEffect(() => { try { sessionStorage.setItem(storageKey, JSON.stringify(open)); } catch { /* Storage may be unavailable. */ } }, [open]);
    async function logout() {
        setLoggingOut(true); setError('');
        try { await logoutAdmin(); onNavigate?.(); navigate('/admin/login', { replace: true }); }
        catch { setError('היציאה נכשלה. נסו שוב.'); setLoggingOut(false); }
    }
    return <div className={`${styles.navigation} ${modernDark ? styles.modernDark : ""}`}>
        <div className={styles.brand}>{modernDark && <Landmark className={styles.brandMark} size={20} strokeWidth={1.3} aria-hidden="true" />}<div className={styles.brandName}><strong>בית חב״ד יפו</strong><small>מערכת ניהול</small></div>{notificationAction}</div>
        <nav aria-label="ניווט מערכת הניהול" className={styles.groups}>
            {adminGroups.map(group => <section key={group.id}>
                <button className={active.groupId === group.id ? `${styles.group} ${styles.groupActive}` : styles.group} type="button" aria-expanded={open[group.id]} aria-controls={`admin-group-${group.id}`}
                    onClick={() => setOpen(current => ({ ...current, [group.id]: !current[group.id] }))}>
                    {group.label}<ChevronDown size={14} aria-hidden="true" className={open[group.id] ? undefined : styles.collapsed} />
                </button>
                <div id={`admin-group-${group.id}`} hidden={!open[group.id]}>
                    {group.items.map(item => <AdminTooltip key={item.id} disabled={!notifications.available || !(notifications.counters[item.id] > 0)} content={`${notifications.counters[item.id] ?? 0} פניות ממתינות לטיפול${notifications.error ? ', לפי העדכון האחרון' : ''}`}>{descriptionId => <Link to={item.to} onClick={onNavigate} aria-describedby={descriptionId}
                        className={active.groupId === group.id && active.itemId === item.id ? styles.active : styles.link}
                        aria-current={active.groupId === group.id && active.itemId === item.id ? 'page' : undefined}>
                        <item.icon size={18} aria-hidden="true" /><span>{item.label}</span><span className={styles.indicatorSlot}><AdminModuleIndicator module={item.id} /></span>
                    </Link>}</AdminTooltip>)}
                </div>
            </section>)}
        </nav>
        <div className={styles.bottom}>{error && <p role="alert">{error}</p>}
            {personalAccount && <><Link className={styles.link} to="/admin/users" onClick={onNavigate} aria-current={pathname === '/admin/users' ? 'page' : undefined}><CircleUserRound size={18} aria-hidden="true" />ניהול מנהלים</Link>
                <Link className={styles.link} to="/admin/account" onClick={onNavigate} aria-current={pathname === '/admin/account' ? 'page' : undefined}><CircleUserRound size={18} aria-hidden="true" />החשבון שלי</Link></>}
            <button type="button" className={styles.link} onClick={logout} disabled={loggingOut}><LogOut size={18} aria-hidden="true" />{loggingOut ? 'יוצאים…' : 'יציאה'}</button>
        </div>
    </div>;
}
