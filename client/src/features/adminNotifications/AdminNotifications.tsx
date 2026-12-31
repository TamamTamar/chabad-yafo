import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Bell, X, ArrowLeft, RefreshCw } from 'lucide-react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import AdminDialog from '../../components/AdminUI/AdminDialog';
import { connectNotifications, dismissNotificationToast, getNotificationHistory, markAllNotificationsRead, markNotificationRead, syncNotifications, type NotificationItem, type NotificationSnapshot } from './notificationStore';
import { NotificationIdentity, useAdminNotifications } from './notificationContext';
import NotificationRows, { NotificationFilterTabs } from './NotificationRows';
import styles from './AdminNotifications.module.scss';

export function AdminNotificationsProvider({ userId, children }: { userId?: string; children: ReactNode }) {
    useEffect(() => userId ? connectNotifications(userId) : undefined, [userId]);
    return <NotificationIdentity.Provider value={userId}>{children}</NotificationIdentity.Provider>;
}
export function AdminModuleIndicator({ module }: { module: string }) {
    const state = useAdminNotifications(), count = state.counters[module] ?? 0;
    return state.available && count > 0 ? <span className={styles.indicator} aria-hidden="true" data-pending-module={module} /> : null;
}
export function AdminModulePendingCount({ module }: { module: string }) {
    const state = useAdminNotifications(), count = state.counters[module] ?? 0;
    return state.available && count > 0 ? <p className={styles.modulePending} role="status" aria-label={`${count} פניות ממתינות לטיפול, מצב טיפול משותף`}><span aria-hidden="true" />ממתינים לטיפול · <strong>{count.toLocaleString('he-IL')}</strong>{state.error && <small>לפי העדכון האחרון</small>}</p> : null;
}

export function AdminNotificationBell({ mobile, panelHost, onOpenChange }: { mobile: boolean; panelHost: HTMLElement | null; onOpenChange: (open: boolean) => void }) {
    const state = useAdminNotifications(), navigate = useNavigate(), location = useLocation();
    const historyTarget = location.pathname === '/admin/daycare' || new URLSearchParams(location.search).get('theme') === 'daycare' ? '/admin/notifications?theme=daycare' : '/admin/notifications';
    const [openAt, setOpenAt] = useState<string>(), [error, setError] = useState(''), [busy, setBusy] = useState(false), [unreadOnly, setUnreadOnly] = useState(false);
    const [unreadResult, setUnreadResult] = useState<{ key: string; data?: NotificationSnapshot; error?: string }>(), [panelAttempt, setPanelAttempt] = useState(0);
    const anchor = useRef<HTMLDivElement>(null), bell = useRef<HTMLButtonElement>(null), panel = useRef<HTMLElement>(null);
    const visible = state.personal && (state.available || Boolean(state.error) || state.loading);
    const open = openAt === location.key && visible;
    const requestKey = `${state.through}:${state.unread}:${panelAttempt}`;
    const currentUnread = unreadResult?.key === requestKey ? unreadResult : undefined;
    useEffect(() => {
        if (!open || !unreadOnly) return;
        let live = true;
        getNotificationHistory(undefined, true).then(data => { if (live) setUnreadResult({ key: requestKey, data }); }).catch(() => { if (live) setUnreadResult({ key: requestKey, error: 'לא ניתן לטעון התראות שלא נקראו.' }); });
        return () => { live = false; };
    }, [open, unreadOnly, requestKey]);
    useEffect(() => { onOpenChange(open); }, [open, onOpenChange]);
    useEffect(() => () => onOpenChange(false), [onOpenChange]);
    useEffect(() => {
        if (!open || mobile) return;
        panel.current?.querySelector<HTMLButtonElement>('button')?.focus();
        const outside = (event: PointerEvent) => { if (!anchor.current?.contains(event.target as Node) && !panel.current?.contains(event.target as Node)) setOpenAt(undefined); };
        const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpenAt(undefined); bell.current?.focus(); } };
        document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape);
        return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
    }, [open, mobile]);
    const close = () => { setOpenAt(undefined); bell.current?.focus(); };
    const read = async (item?: NotificationItem) => { setBusy(true); setError(''); try { if (item) await markNotificationRead(item.id); else await markAllNotificationsRead(); } catch { setError('הסימון לא נשמר. נסו שוב.'); } finally { setBusy(false); } };
    const visit = (item: NotificationItem) => { if (!item.read) void read(item); dismissNotificationToast(); close(); navigate(item.target); };
    if (!visible) return null;
    const items = unreadOnly ? currentUnread?.data?.items ?? [] : state.items;
    const loading = state.loading || unreadOnly && !currentUnread;
    const visibleError = error || (unreadOnly ? currentUnread?.error : '') || state.error;
    const contents = <>
        <header className={styles.heading}><div><h2 id="admin-notifications-title">התראות</h2><span>{state.unread.toLocaleString('he-IL')} לא נקראו</span></div><button type="button" data-dialog-initial-focus className={styles.iconButton} aria-label="סגירת התראות" onClick={close}><X size={19} aria-hidden="true" /></button></header>
        <div className={styles.actions}><NotificationFilterTabs unread={unreadOnly} onChange={setUnreadOnly} count={state.unread} panelId="admin-notification-results" /><button type="button" disabled={busy || !state.unread} onClick={() => void read()}>סימון הכול כנקרא</button></div>
        {visibleError && <div className={styles.error} role="status">{visibleError}<button type="button" onClick={() => { setError(''); setPanelAttempt(value => value + 1); void syncNotifications(); }}><RefreshCw size={14} aria-hidden="true" />ניסיון חוזר</button></div>}
        <div className={styles.scroll} id="admin-notification-results" role="tabpanel" aria-label={unreadOnly ? 'התראות שלא נקראו' : 'כל ההתראות'} aria-busy={loading}>
            {loading ? <div className={styles.empty} role="status">טוען התראות…</div> : items.length ? <NotificationRows items={items} onOpen={visit} onRead={item => { if (!busy) void read(item); }} busy={busy} /> : !visibleError && <div className={styles.empty}><Bell size={24} strokeWidth={1.5} aria-hidden="true" /><strong>{unreadOnly ? 'אין התראות שלא נקראו' : 'אין התראות להצגה'}</strong><span>{unreadOnly ? 'כל העדכונים האחרונים נקראו' : 'עדכונים חדשים יופיעו כאן'}</span></div>}
        </div>
        <footer className={styles.footer}><Link to={historyTarget} onClick={close}>היסטוריית ההתראות<ArrowLeft size={15} aria-hidden="true" /></Link><span>{state.error ? 'העדכון מושהה' : 'מצב הקריאה אישי'}</span></footer>
    </>;
    const desktopPanel = <section ref={panel} id="admin-notification-panel" className={styles.popover} role="dialog" aria-labelledby="admin-notifications-title">{contents}</section>;
    return <div ref={anchor} className={styles.center}>
        <button ref={bell} type="button" className={styles.bell} onClick={() => setOpenAt(open ? undefined : location.key)} aria-expanded={open} aria-haspopup="dialog" aria-controls={open ? 'admin-notification-panel' : undefined} aria-label={`התראות, ${state.unread} שלא נקראו`}><Bell size={21} strokeWidth={1.7} aria-hidden="true" />{state.unread > 0 && <span className={styles.bellCount} aria-hidden="true">{state.unread > 99 ? '99+' : state.unread}</span>}{state.error && <span className={styles.connectionDot} />}</button>
        {open && (mobile ? <AdminDialog labelledBy="admin-notifications-title" onClose={close} className={styles.mobileDialog}><section id="admin-notification-panel" className={styles.panelBody}>{contents}</section></AdminDialog> : panelHost && createPortal(desktopPanel, panelHost))}
        {state.toast.length > 0 && <aside className={styles.toast} role="status"><Bell size={18} aria-hidden="true" /><div><strong>{state.toast.length > 1 ? `התקבלו ${state.toast.length} פניות חדשות` : state.toast[0].title}</strong><span>{state.toast.length > 1 ? 'העדכונים זמינים במרכז ההתראות' : state.toast[0].description}</span></div><button type="button" onClick={() => visit(state.toast[0])}>לצפייה</button><button className={styles.iconButton} type="button" onClick={dismissNotificationToast} aria-label="סגירת הודעה"><X size={17} aria-hidden="true" /></button></aside>}
    </div>;
}

export default function AdminNotificationsHistory() {
    const state = useAdminNotifications(), navigate = useNavigate();
    const [data, setData] = useState<NotificationSnapshot>(), [error, setError] = useState(''), [loading, setLoading] = useState(true), [unread, setUnread] = useState(false), [attempt, setAttempt] = useState(0), [busy, setBusy] = useState(false);
    useEffect(() => { if (!state.personal) return; let live = true; getNotificationHistory(undefined, unread).then(value => { if (live) { setData(value); setError(''); } }).catch(() => { if (live) setError('לא ניתן לטעון את ההתראות. נסו שוב.'); }).finally(() => { if (live) setLoading(false); }); return () => { live = false; }; }, [unread, attempt, state.unread, state.readRevision, state.through, state.personal]);
    async function more() { setLoading(true); try { const next = await getNotificationHistory(data?.next, unread); setData(current => ({ ...next, items: [...(current?.items ?? []), ...next.items] })); } catch { setError('לא ניתן לטעון התראות נוספות'); } finally { setLoading(false); } }
    const read = async (item?: NotificationItem) => { setBusy(true); try { if (item) await markNotificationRead(item.id); else await markAllNotificationsRead(); setAttempt(value => value + 1); } catch { setError('הסימון לא נשמר. נסו שוב.'); } finally { setBusy(false); } };
    return <main className={styles.history} dir="rtl"><header className={styles.historyHeading}><h1>היסטוריית התראות</h1><p>{state.readMode === 'shared' ? 'העדכונים באתר ומצב הקריאה המשותף למנהלים' : 'העדכונים באתר ומצב הקריאה בחשבון שלך'}</p></header>
        <div className={styles.historyToolbar}><NotificationFilterTabs unread={unread} onChange={value => { if (value !== unread) { setData(undefined); setLoading(true); setUnread(value); } }} count={state.unread} panelId="admin-notification-history-results" /><button type="button" disabled={busy || !state.unread} onClick={() => void read()}>סימון הכול כנקרא</button></div>
        {error && <p className={styles.error} role="alert">{error}<button type="button" onClick={() => setAttempt(value => value + 1)}>ניסיון חוזר</button></p>}
        {!state.personal || !state.available && !state.loading ? <div className={styles.empty}>מרכז ההתראות זמין לחשבונות אישיים כאשר השירות מופעל.</div> : <><div id="admin-notification-history-results" role="tabpanel" aria-label={unread ? 'התראות שלא נקראו' : 'כל ההתראות'} aria-busy={loading}><NotificationRows items={data?.items ?? []} busy={busy} onRead={item => void read(item)} onOpen={item => { if (!item.read) void read(item); navigate(item.target); }} />{loading && <p role="status" className={styles.loading}>טוען התראות…</p>}{!loading && !data?.items.length && <div className={styles.empty}><Bell size={24} aria-hidden="true" /><strong>אין התראות להצגה</strong></div>}</div>{data?.hasMore && <button type="button" className={styles.more} disabled={loading} onClick={() => void more()}>טעינת התראות נוספות<ArrowLeft size={15} aria-hidden="true" /></button>}</>}
    </main>;
}
