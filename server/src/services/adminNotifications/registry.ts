import { Schema } from 'mongoose';

export const notificationRegistry = {
    letters: { type: 'letter.received', title: 'מכתבים לרבי', description: 'התקבל מכתב חדש הממתין לטיפול', collection: 'rebbeletters', pending: 'new', nav: 'letters' },
    shifra: { type: 'shifra.received', title: 'שפרה ופועה', description: 'התקבלה בקשה חדשה לארוחות', collection: 'shifrapuaregistrations', pending: 'new', nav: 'shifra' },
    registration: { type: 'registration.received', title: 'רישום למעון', description: 'התקבלה פניית התעניינות חדשה', collection: 'daycareregistrations', pending: 'מתעניין', nav: 'registration' },
    families: { type: 'family.received', title: 'משפחות', description: 'התקבלה הצטרפות חדשה לקהילה', collection: 'families', pending: 'new', nav: 'families' },
    surveys: { type: 'survey.response', title: 'תשובות לסקרים', description: 'התקבלה תשובה מלאה לסקר', collection: 'surveyresponses', pending: null, nav: 'surveys' },
    enrollment: { type: 'enrollment.submitted', title: 'הרשמה מלאה למעון', description: 'התקבלה הרשמה מלאה לבדיקה', collection: 'daycareenrollments', pending: 'submitted', nav: 'registration' },
    onboarding: { type: 'onboarding.profile', title: 'תיק הצטרפות למעון', description: 'הוגשו פרטי ילד והורים לבדיקה', collection: 'daycareonboardings', pending: null, nav: 'registration' },
    agreement: { type: 'agreement.submitted', title: 'הסכם מעון', description: 'הוגש הסכם חתום לבדיקה', collection: 'daycareonboardings', pending: null, nav: 'documents' },
    health: { type: 'health.submitted', title: 'הצהרת בריאות', description: 'הוגשה הצהרת בריאות לבדיקה', collection: 'daycareonboardings', pending: null, nav: 'documents' },
    pickup: { type: 'pickup.submitted', title: 'הרשאת איסוף', description: 'הוגשה הרשאת איסוף לבדיקה', collection: 'daycareonboardings', pending: null, nav: 'documents' },
    tuition: { type: 'tuition.confirmed', title: 'תשלומי מעון', description: 'נשמר אישור תשלום מעון', collection: 'daycarepayments', pending: null, nav: 'finance' },
    infant: { type: 'infant.confirmed', title: 'תשלומי מעון', description: 'נשמר אישור חיוב במסלול התינוקות', collection: 'daycareinfantpayments', pending: null, nav: 'finance' },
    payments: { type: 'payment.reported', title: 'תרומות כלליות', description: 'התקבל דיווח תשלום — בהתאם לרמת האימות במסלול הקיים', collection: 'payments', pending: null, nav: 'payments' },
    donations: { type: 'donation.confirmed', title: 'תרומות למעון', description: 'נשמרה תרומה מאושרת חדשה', collection: 'daycaredonationintents', pending: null, nav: 'donations' },
    hanukkah: { type: 'hanukkah.received', title: 'תרומות ובקשות חנוכה', description: 'התקבלה בקשה או תשלום הממתין לאימות', collection: 'campaigndonationintents', pending: null, nav: 'hanukkah' },
    maftir: { type: 'maftir.bid', title: 'מפטיר יונה', description: 'נשמרה הצעת מחיר חדשה', collection: 'maftiryonabids', pending: null, nav: 'maftir' },
} as const;
export type NotificationModule = keyof typeof notificationRegistry;
export const notificationModules = Object.keys(notificationRegistry) as NotificationModule[];
// Fail closed. Rollback never deletes business data or changes source statuses.
export const notificationsEnabled = () => process.env.ADMIN_NOTIFICATIONS_ENABLED === 'true';
export const enabledNotificationModules = () => notificationsEnabled() ? notificationModules.filter(module => process.env[`ADMIN_NOTIFICATIONS_${module.toUpperCase()}`] === 'true') : [];
export const isNotificationModule = (value: unknown): value is NotificationModule => typeof value === 'string' && notificationModules.includes(value as NotificationModule);

// Embedded transactional outbox: captured in the public form's EXISTING single write.
// No notification database reads, extra writes, hooks, indexes or network calls on submission.
export const notificationEventSchema = new Schema({
    key: { type: String, required: true }, module: { type: String, enum: notificationModules, required: true },
    entityId: String, parentId: String, variant: { type: String, enum: ['received', 'report', 'confirmed', 'request', 'corrected'] },
    occurredAt: { type: Date, required: true }, delivered: { type: Boolean, default: false, required: true },
}, { _id: false });
export const captureNotificationEvent = (module: NotificationModule, entityId: string, parentId?: string, revision?: string, variant?: 'received' | 'report' | 'confirmed' | 'request' | 'corrected', dedupeId?: string) =>
    enabledNotificationModules().includes(module) ? { key: `${notificationRegistry[module].type}:${dedupeId ?? entityId}${revision ? ':' + revision : ''}`, module, entityId, parentId, variant, occurredAt: new Date(), delivered: false } : undefined;
export const notificationFields = (...args: Parameters<typeof captureNotificationEvent>): Record<string, unknown> => {
    const event = captureNotificationEvent(...args); return event ? { adminNotificationEvent: event } : {};
};
export function appendNotification(document: { get(path: string): unknown; set(path: string, value: unknown): unknown }, ...args: Parameters<typeof captureNotificationEvent>) {
    const event = captureNotificationEvent(...args);
    if (!event) return;
    const events = (document.get('adminNotificationEvents') as Array<{ key: string }> | undefined) ?? [];
    if (!events.some(previous => previous.key === event.key)) events.push(event);
}
// Schema additions stay centralized. No hooks or notification writes on public submission.
export function attachNotificationSchema(schema: Schema, multiple = false) {
    schema.add({ adminNotificationEvent: { type: notificationEventSchema, select: false }, ...(multiple ? { adminNotificationEvents: { type: [notificationEventSchema], select: false, default: [] } } : {}) });
}
export function notificationTarget(module: NotificationModule, id: string, parentId?: string) {
    const record = encodeURIComponent(id), parent = encodeURIComponent(parentId ?? id);
    switch (module) {
        case 'letters': return `/admin/dashboard?tab=rebbeLetters&record=${record}`;
        case 'shifra': return `/admin/shifra-pua?record=${record}`;
        case 'registration': return `/admin/daycare?record=${record}`;
        case 'families': return `/admin/dashboard?tab=families&record=${record}`;
        case 'surveys': return `/admin/surveys/${parent}/results/submissions?response=${record}`;
        case 'enrollment': return `/admin/daycare-enrollments?record=${record}`;
        case 'onboarding': return `/admin/daycare-onboarding/${parent}#profile-details`;
        case 'agreement': return `/admin/notification-record/agreement/${record}`;
        case 'health': return `/admin/notification-record/health/${record}`;
        case 'pickup': return `/admin/notification-record/pickup/${record}`;
        case 'tuition': case 'infant': return `/admin/notification-record/${module}/${record}`;
        case 'payments': return `/admin/notification-record/payments/${record}`;
        case 'donations': return `/admin/notification-record/donations/${record}`;
        case 'hanukkah': return `/admin/campaign-donations?record=${record}`;
        case 'maftir': return `/admin/notification-record/maftir/${record}`;
    }
}
export function notificationDescription(module: NotificationModule, variant?: string) {
    if (module === 'hanukkah') return variant === 'confirmed' ? 'התשלום אומת על ידי מנהל' : variant === 'request' ? 'התקבלה בקשת חסות או הקדשה לבדיקה' : 'התקבל דיווח תשלום הממתין לאימות';
    return notificationRegistry[module].description + (variant === 'corrected' ? ' — הגשה מתוקנת' : '');
}
