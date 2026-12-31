import http from '../../services/http';

export type NotificationItem = { id: string; sequence: number; module: string; parentId?: string; title: string; description: string; occurredAt: string; target: string; read: boolean; readAt?: string; readBy?: string; legacyRead?: boolean };
export type NotificationSnapshot = { enabled: boolean; readMode?: 'personal' | 'shared'; readRevision?: number; items: NotificationItem[]; recentItems?: NotificationItem[]; unread: number; counters: Record<string, number>; through: number; next: number; hasMore: boolean };
type State = NotificationSnapshot & { loading: boolean; error: string; toast: NotificationItem[] };
const empty = (): State => ({ enabled: false, items: [], unread: 0, counters: {}, through: 0, next: 0, hasMore: false, loading: true, error: '', toast: [] });
const serverSnapshot = empty();
let state = empty(), user = '', generation = 0, controller: AbortController | undefined;
let timer: ReturnType<typeof setTimeout> | undefined, channel: BroadcastChannel | undefined, lastHuman = 0, refs = 0, initialized = false;
let connection = 0;
const listeners = new Set<() => void>();
const publish = (update: Partial<State>) => { state = { ...state, ...update }; listeners.forEach(listener => listener()); };
export const notificationStore = { subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, getSnapshot: () => state, getServerSnapshot: () => serverSnapshot };
export const notificationOwner = () => user;
export const getNotificationHistory = async (before?: number, unread = false) => (await http.get<NotificationSnapshot>('/admin/notifications', { params: { before, filter: unread ? 'unread' : 'all' } })).data;
let flight: Promise<void> | undefined;

async function claimToast(items: NotificationItem[]) {
    if (!document.hasFocus() || document.visibilityState !== 'visible' || !items.length) return;
    const key = `admin.notifications.seen.${user}`;
    const run = () => {
        try {
            const seen = Number(localStorage.getItem(key) ?? 0), fresh = items.filter(item => item.sequence > seen);
            localStorage.setItem(key, String(Math.max(seen, ...items.map(item => item.sequence))));
            if (fresh.length) publish({ toast: fresh });
        } catch { publish({ toast: items }); /* Storage is optional, never the source of read state. */ }
    };
    if (navigator.locks) await navigator.locks.request(`admin-notification-toast-${user}`, run); else run();
}
export async function syncNotifications() {
    if (!user || flight) return flight;
    const expected = generation, expectedUser = user;
    controller = new AbortController();
    const signal = controller.signal;
    flight = (async () => {
        try {
            const fresh: NotificationItem[] = [];
            let cursor: number | undefined = initialized ? state.through : undefined;
            let data: NotificationSnapshot;
            do {
                data = (await http.get<NotificationSnapshot>('/admin/notifications', { params: { after: cursor }, signal })).data;
                if (generation !== expected || user !== expectedUser || signal.aborted) return;
                if (cursor !== undefined) fresh.push(...data.items);
                if (cursor === undefined || !data.enabled) break;
                cursor = data.next;
            } while (data.hasMore);
            const baseline = !initialized;
            initialized = data.enabled;
            // Refresh newest rows on every poll, including read changes from another device.
            const snapshot = { ...data, items: baseline || !data.enabled ? data.items : data.recentItems ?? data.items };
            if (generation !== expected || signal.aborted) return;
            publish({ ...snapshot, through: data.through, loading: false, error: '', ...(baseline || !data.enabled ? { toast: [] } : {}) });
            if (!baseline) await claimToast(fresh.filter(item => !item.read));
        } catch {
            if (!signal.aborted && expected === generation) publish({ loading: false, error: 'העדכון מושהה. אפשר לנסות שוב.' });
        }
    })();
    const pending = flight;
    try { await pending; } finally { if (flight === pending) flight = undefined; }
}
export async function markNotificationRead(id: string) {
    await http.post(`/admin/notifications/${encodeURIComponent(id)}/read`, {});
    channel?.postMessage(state.readMode === 'shared' ? { type: 'notification-read-state-changed', invalidated: true } : { user, invalidated: true }); if (flight) await flight; await syncNotifications();
}
export async function markAllNotificationsRead() {
    await http.post('/admin/notifications/read-all', { through: state.through, actionId: crypto.randomUUID() });
    channel?.postMessage(state.readMode === 'shared' ? { type: 'notification-read-state-changed', invalidated: true } : { user, invalidated: true }); if (flight) await flight; await syncNotifications();
}
export const dismissNotificationToast = () => publish({ toast: [] });
export function invalidateNotifications() { channel?.postMessage(state.readMode === 'shared' ? { type: 'notification-read-state-changed', invalidated: true } : { user, invalidated: true }); void syncNotifications(); }

export function connectNotifications(userId: string) {
    if (user !== userId) {
        generation++; controller?.abort(); initialized = false; state = empty(); user = userId;
    }
    refs++;
    if (refs > 1) return () => { refs--; };
    const lease = ++connection;
    lastHuman = Date.now();
    const active = () => document.visibilityState === 'visible' && Date.now() - lastHuman < 60000;
    const human = (event: Event) => {
        if (!event.isTrusted) return;
        const wasIdle = Date.now() - lastHuman >= 60000;
        lastHuman = Date.now(); if (wasIdle && document.visibilityState === 'visible') void syncNotifications();
    };
    const wake = () => { if (active()) void syncNotifications(); };
    const tick = async () => { if (active()) await syncNotifications(); if (refs > 0 && connection === lease) timer = setTimeout(tick, state.error ? 60000 : 15000); };
    try { channel = new BroadcastChannel('admin-notifications'); channel.onmessage = event => { if ((event.data?.type === 'notification-read-state-changed' || event.data?.user === user) && active()) void syncNotifications(); }; } catch { /* Independent polling still synchronizes via the server. */ }
    window.addEventListener('pointerdown', human); window.addEventListener('keydown', human); window.addEventListener('scroll', human, { passive: true });
    window.addEventListener('online', wake); window.addEventListener('focus', wake); document.addEventListener('visibilitychange', wake);
    window.addEventListener('admin-data-changed', wake);
    void tick();
    return () => {
        if (--refs > 0) return;
        connection++;
        clearTimeout(timer); controller?.abort(); flight = undefined; channel?.close(); channel = undefined;
        window.removeEventListener('pointerdown', human); window.removeEventListener('keydown', human); window.removeEventListener('scroll', human);
        window.removeEventListener('online', wake); window.removeEventListener('focus', wake); document.removeEventListener('visibilitychange', wake); window.removeEventListener('admin-data-changed', wake);
    };
}
