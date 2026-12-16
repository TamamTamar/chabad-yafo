import { useSyncExternalStore } from 'react';
import { getPublicDaycareSettings } from '../services/daycareRegistrationSettingsService';
import type { PublicDaycareSettings } from '../types/daycareRegistrationSettings';
import { isPublicDaycareSettings } from '../utils/publicDaycareSettings';

type Snapshot = { status: 'loading' | 'ready' | 'error'; data: PublicDaycareSettings | null };
let snapshot: Snapshot = { status: 'loading', data: null };
let pending: Promise<void> | undefined;
let refreshQueued = false;
const listeners = new Set<() => void>();
let cleanup: (() => void) | undefined;
function publish(next: Snapshot) { snapshot = next; for (const notify of listeners) notify(); }
export function refreshPublicDaycareSettings(afterPending = false): Promise<void> {
    if (pending) { if (afterPending) refreshQueued = true; return pending; }
    pending = getPublicDaycareSettings().then(data => {
        if (!isPublicDaycareSettings(data)) throw new Error('Invalid public daycare settings');
        publish({ status: 'ready', data });
    }).catch(() => {
        // A transport error is not a closure. Remove stale price/license claims.
        publish({ status: 'error', data: null });
    }).finally(() => {
        pending = undefined;
        if (refreshQueued) { refreshQueued = false; if (listeners.size) void refreshPublicDaycareSettings(); }
    });
    return pending;
}
function subscribe(notify: () => void) {
    listeners.add(notify);
    if (listeners.size === 1) {
        const refresh = () => { if (document.visibilityState !== 'hidden') void refreshPublicDaycareSettings(); };
        window.addEventListener('focus', refresh);
        const changed = () => { void refreshPublicDaycareSettings(true); };
        window.addEventListener('daycare-public-settings-changed', changed);
        document.addEventListener('visibilitychange', refresh);
        const interval = window.setInterval(refresh, 30000);
        const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('daycare-public-settings') : null;
        if (channel) channel.onmessage = changed;
        cleanup = () => {
            window.removeEventListener('focus', refresh);
            window.removeEventListener('daycare-public-settings-changed', changed);
            document.removeEventListener('visibilitychange', refresh); window.clearInterval(interval); channel?.close();
        };
        void refreshPublicDaycareSettings();
    }
    return () => { listeners.delete(notify); if (!listeners.size) { cleanup?.(); cleanup = undefined; } };
}
export const usePublicDaycareSettings = () => useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
