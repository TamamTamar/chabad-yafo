import { useId, type KeyboardEvent } from 'react';
import { Mail, MailOpen, HandHeart, UserRoundPlus, Coins, FileText, ListChecks, BookOpen, UsersRound, ChevronDown, type LucideIcon } from 'lucide-react';
import AdminTooltip from '../../components/AdminUI/AdminTooltip';
import type { NotificationItem } from './notificationStore';
import styles from './AdminNotifications.module.scss';

const notificationTime = (value: string) => new Intl.DateTimeFormat('he-IL', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Jerusalem' }).format(new Date(value));
function relativeNotificationTime(value: string) {
    const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));
    if (minutes < 1) return 'כעת';
    if (minutes === 1) return 'לפני דקה';
    if (minutes < 60) return `לפני ${minutes} דקות`;
    const hours = Math.floor(minutes / 60);
    if (hours === 1) return 'לפני שעה';
    if (hours < 24) return `לפני ${hours} שעות`;
    const days = Math.floor(hours / 24);
    return days === 1 ? 'לפני יום' : days < 7 ? `לפני ${days} ימים` : notificationTime(value);
}
const dayKey = (value: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
function dayTitle(value: string) {
    const key = dayKey(value);
    if (key === dayKey(new Date().toISOString())) return 'היום';
    if (key === dayKey(new Date(Date.now() - 86400000).toISOString())) return 'אתמול';
    return new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'long' }).format(new Date(value));
}
const notificationIcons: Record<string, LucideIcon> = { letters: Mail, shifra: HandHeart, donations: HandHeart, hanukkah: HandHeart, tuition: Coins, infant: Coins, payments: Coins, agreement: FileText, health: FileText, pickup: FileText, surveys: ListChecks, maftir: BookOpen, families: UsersRound };
type RowActions = { onOpen: (item: NotificationItem) => void; onRead: (item: NotificationItem) => void; busy?: boolean };
export function NotificationRow({ item, onOpen, onRead, busy }: RowActions & { item: NotificationItem }) {
    const Icon = notificationIcons[item.module] ?? UserRoundPlus;
    return <li className={`${styles.row} ${item.read ? '' : styles.unread}`} data-notification-id={item.id}>
        <span className={styles.typeIcon}><Icon size={18} strokeWidth={1.65} aria-hidden="true" /></span>
        <button type="button" className={styles.item} onClick={() => onOpen(item)}>
            <span className={styles.rowTitle}><strong>{item.title}</strong>{!item.read && <span className={styles.newDot} aria-label="לא נקראה" />}</span>
            <span className={styles.description}>{item.description}</span>
            <time className={styles.time} dateTime={item.occurredAt} title={notificationTime(item.occurredAt)}>{relativeNotificationTime(item.occurredAt)}</time>
        </button>
        {item.read ? <span className={styles.readStatus} title={item.legacyRead ? 'נקראה לפני המעבר; פרטי הפעולה לא תועדו' : item.readAt ? `סומנה כנקראה${item.readBy ? ` על ידי ${item.readBy}` : ''} · ${notificationTime(item.readAt)}` : undefined}>נקראה</span> : <AdminTooltip content="סימון כנקראה">{descriptionId => <button type="button" className={styles.read} disabled={busy} onClick={() => onRead(item)} aria-label={`סימון כנקראה: ${item.title}`} aria-describedby={descriptionId}><MailOpen size={15} strokeWidth={1.65} aria-hidden="true" /><span className={styles.readLabel}>סימון כנקראה</span></button>}</AdminTooltip>}
    </li>;
}
export default function NotificationRows({ items, ...actions }: RowActions & { items: NotificationItem[] }) {
    const days = new Map<string, NotificationItem[][]>();
    const surveys = new Map<string, NotificationItem[]>();
    for (const item of items) {
        const day = dayKey(item.occurredAt), batches = days.get(day) ?? [];
        if (!days.has(day)) days.set(day, batches);
        const key = `${item.parentId}:${Math.floor(new Date(item.occurredAt).getTime() / 60000)}`;
        if (item.module === 'surveys') {
            const batch = surveys.get(key);
            if (batch) batch.push(item); else { const next = [item]; surveys.set(key, next); batches.push(next); }
        } else batches.push([item]);
    }
    return <>{[...days].map(([day, batches]) => <section key={day} className={styles.dayGroup} aria-label={dayTitle(batches[0][0].occurredAt)}>
        <h3 className={styles.dayHeading}>{dayTitle(batches[0][0].occurredAt)}<span>{new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'long' }).format(new Date(batches[0][0].occurredAt))}</span></h3>
        <ul className={styles.list}>{batches.map(batch => {
            if (batch.length === 1) return <NotificationRow key={batch[0].id} item={batch[0]} {...actions} />;
            const unread = batch.filter(item => !item.read).length;
            return <li key={batch[0].id} className={`${styles.group} ${unread ? styles.groupUnread : ''}`}><details>
                <summary><ListChecks size={18} strokeWidth={1.65} aria-hidden="true" /><span><strong>{batch.length} תשובות לסקר</strong><small>{unread ? `${unread} לא נקראו` : 'כל התשובות נקראו'}</small><time dateTime={batch[0].occurredAt} title={notificationTime(batch[0].occurredAt)}>{relativeNotificationTime(batch[0].occurredAt)}</time></span><ChevronDown size={15} aria-hidden="true" /></summary>
                <ul className={styles.list}>{batch.map(item => <NotificationRow key={item.id} item={item} {...actions} />)}</ul>
            </details></li>;
        })}</ul>
    </section>)}</>;
}

export function NotificationFilterTabs({ unread, onChange, count, panelId }: { unread: boolean; onChange: (unread: boolean) => void; count: number; panelId: string }) {
    const id = useId();
    function move(event: KeyboardEvent<HTMLButtonElement>) {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === 'Home' ? false : event.key === 'End' ? true : !unread;
        onChange(next);
        event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-unread="${next}"]`)?.focus();
    }
    return <div className={styles.tabs} role="tablist" aria-label="סינון התראות">
        <button id={`${id}-all`} type="button" role="tab" data-unread="false" aria-controls={panelId} aria-selected={!unread} tabIndex={unread ? -1 : 0} onClick={() => onChange(false)} onKeyDown={move}>הכול</button>
        <button id={`${id}-unread`} type="button" role="tab" data-unread="true" aria-controls={panelId} aria-selected={unread} tabIndex={unread ? 0 : -1} onClick={() => onChange(true)} onKeyDown={move}>לא נקראו{count > 0 && <span> · {count}</span>}</button>
    </div>;
}
