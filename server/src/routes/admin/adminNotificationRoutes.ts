import { NotificationReadError } from '../../services/adminNotifications/readState';
import { Router } from 'express';
import { requireAdmin, requireAdminPassive, requirePersonalAdmin } from '../../middleware/adminAuth';
import { markAllNotificationsRead, markNotificationRead, notificationFeed, notificationReady } from '../../services/adminNotifications/service';
import { enabledNotificationModules } from '../../services/adminNotifications/registry';
import { notificationRecord } from '../../services/adminNotifications/recordService';
import { pendingWorkItems } from '../../services/adminNotifications/counters';

export const adminNotificationRoutes = Router();
adminNotificationRoutes.use((req, res, next) => (req.method === 'GET' ? requireAdminPassive : requireAdmin)(req, res, next), requirePersonalAdmin);
const sequence = (value: unknown) => {
    if (value === undefined) return undefined;
    if (typeof value !== 'string' || !/^\d{1,15}$/.test(value) || !Number.isSafeInteger(Number(value))) throw Error('INVALID_CURSOR');
    return Number(value);
};
adminNotificationRoutes.get('/record/:module/:id', async (req, res) => {
    try {
        if (!enabledNotificationModules().includes(req.params.module as never)) return res.status(404).json({ message: 'הרשומה אינה זמינה' });
        const record = await notificationRecord(String(req.params.module), String(req.params.id));
        return record ? res.json(record) : res.status(404).json({ message: 'הרשומה אינה זמינה' });
    } catch { return res.status(503).json({ message: 'לא ניתן לטעון את הרשומה כרגע' }); }
});
adminNotificationRoutes.get('/work-items/:nav', async (req, res) => {
    try {
        const nav = String(req.params.nav), after = req.query.after;
        const pattern = nav === 'documents' ? /^(agreement|health|pickup):[a-f0-9]{24}$/ : /^[a-f0-9]{24}$/;
        if (!['registration', 'documents', 'finance'].includes(nav) || after !== undefined && (typeof after !== 'string' || !pattern.test(after))) return res.status(400).json({ message: 'בקשה אינה תקינה' });
        if (!await notificationReady()) return res.status(503).json({ message: 'רשימת הממתינים אינה זמינה כרגע' });
        return res.json(await pendingWorkItems(nav, after as string | undefined));
    } catch { return res.status(503).json({ message: 'לא ניתן לטעון את הממתינים כרגע' }); }
});
adminNotificationRoutes.get('/', async (req, res) => {
    try {
        const after = sequence(req.query.after), before = sequence(req.query.before);
        if (after !== undefined && before !== undefined || req.query.filter !== undefined && !['all', 'unread'].includes(String(req.query.filter))) return res.status(400).json({ message: 'בקשה אינה תקינה' });
        if (!enabledNotificationModules().length) return res.json({ enabled: false, items: [], unread: 0, counters: {}, through: 0, next: 0, hasMore: false });
        if (!await notificationReady()) return res.status(503).json({ message: 'מרכז ההתראות אינו זמין כרגע' });
        return res.json(await notificationFeed(res.locals.adminUser.id, after, before, req.query.filter === 'unread'));
    } catch (error) { return res.status(error instanceof NotificationReadError ? error.status : error instanceof Error && error.message === 'INVALID_CURSOR' ? 400 : 503).json({ message: 'לא ניתן לעדכן התראות כרגע' }); }
});
adminNotificationRoutes.post('/read-all', async (req, res) => {
    try {
        const through = sequence(String(req.body?.through));
        if (through === undefined) return res.status(400).json({ message: 'בקשה אינה תקינה' });
        const snapshot = await notificationFeed(res.locals.adminUser.id, undefined);
        if (through > snapshot.through) return res.status(400).json({ message: 'בקשה אינה תקינה' });
        await markAllNotificationsRead(res.locals.adminUser.id, through, req.body.actionId); return res.json({ success: true });
    } catch (error) { return res.status(error instanceof NotificationReadError ? error.status : error instanceof Error && error.message === 'INVALID_CURSOR' ? 400 : 503).json({ message: 'הסימון לא נשמר. אפשר לנסות שוב' }); }
});
adminNotificationRoutes.post('/:id/read', async (req, res) => {
    try { return await markNotificationRead(res.locals.adminUser.id, String(req.params.id)) ? res.json({ success: true }) : res.status(404).json({ message: 'ההתראה אינה זמינה' }); }
    catch (error) { return res.status(error instanceof NotificationReadError ? error.status : 503).json({ message: 'הסימון לא נשמר. אפשר לנסות שוב' }); }
});
