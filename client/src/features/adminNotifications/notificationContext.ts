import { createContext, useContext, useSyncExternalStore } from 'react';
import { notificationOwner, notificationStore } from './notificationStore';

export const NotificationIdentity = createContext<string | undefined>(undefined);
export function useAdminNotifications() {
    const identity = useContext(NotificationIdentity), state = useSyncExternalStore(notificationStore.subscribe, notificationStore.getSnapshot, notificationStore.getServerSnapshot);
    const ownsState = Boolean(identity && identity === notificationOwner());
    return { ...state, items: ownsState ? state.items : [], counters: ownsState ? state.counters : {}, unread: ownsState ? state.unread : 0, toast: ownsState ? state.toast : [], error: ownsState ? state.error : '', personal: Boolean(identity), available: ownsState && state.enabled };
}
