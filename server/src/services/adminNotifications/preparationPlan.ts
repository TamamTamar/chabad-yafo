import { notificationModules, notificationRegistry } from './registry';

type SourceIndex = { collection: string; key: Record<string, 1 | -1>; options: { name: string; partialFilterExpression?: Record<string, unknown> } };

// Shared by explicit preparation and read-only/dry-run inspections.
export function notificationSourceIndexPlan(): SourceIndex[] {
    const indexes: SourceIndex[] = [];
    for (const collection of new Set(notificationModules.map(module => notificationRegistry[module].collection))) {
        indexes.push({ collection, key: { 'adminNotificationEvent.delivered': 1, _id: 1 }, options: { name: 'notification_pending', partialFilterExpression: { 'adminNotificationEvent.delivered': false } } });
        indexes.push({ collection, key: { 'adminNotificationEvents.module': 1, 'adminNotificationEvents.delivered': 1 }, options: { name: 'notification_events' } });
    }
    for (const module of notificationModules) if (notificationRegistry[module].pending) {
        indexes.push({ collection: notificationRegistry[module].collection, key: module === 'families' ? { workStatus: 1 } : { status: 1 }, options: { name: 'notification_status' } });
    }
    indexes.push({ collection: 'daycareonboardings', key: { 'origin.type': 1, 'origin.recordId': 1 }, options: { name: 'notification_origin' } });
    indexes.push({ collection: 'daycareonboardings', key: { 'steps.key': 1, 'steps.status': 1 }, options: { name: 'notification_step' } });
    for (const collection of ['daycareagreements', 'daycarehealthdeclarations', 'daycarepickupauthorizations']) indexes.push({ collection, key: { onboardingId: 1, revision: -1 }, options: { name: 'notification_latest' } });
    indexes.push({ collection: 'campaigndonationintents', key: { status: 1, requestOnly: 1, submittedAt: 1 }, options: { name: 'notification_review' } });
    return indexes;
}
