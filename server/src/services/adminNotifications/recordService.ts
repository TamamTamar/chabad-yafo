import mongoose from 'mongoose';
import { isNotificationModule, notificationRegistry, type NotificationModule } from './registry';

const documentSources = { agreement: 'daycareagreements', health: 'daycarehealthdeclarations', pickup: 'daycarepickupauthorizations' };
const caseAnchors: Record<string, string> = { agreement: 'agreement-review', health: 'health-declaration', pickup: 'pickup-authorization', tuition: 'payment-and-placement', infant: 'payment-and-placement' };
// A shared exact-record view, including historical document revisions. No encrypted
// payloads, signature/storage keys, parent access tokens or free-text answers leave here.
export async function notificationRecord(module: string, id: string) {
    if (!isNotificationModule(module) || !mongoose.isObjectIdOrHexString(id)) return null;
    const collection = documentSources[module as keyof typeof documentSources] ?? (module === 'donations' ? 'daycaredonationrecords' : notificationRegistry[module].collection);
    const row = await mongoose.connection.db!.collection(collection).findOne({ _id: new mongoose.Types.ObjectId(id) }, { projection: { _id: 1, status: 1, Amount: 1, amount: 1, paidAmount: 1, requestedAmount: 1, revision: 1, submittedAt: 1, createdAt: 1, receivedAt: 1, occurredAt: 1, confirmedAt: 1, paidAt: 1, onboardingId: 1, supersededAt: 1, purpose: 1, externalTransactionId: 1, source: 1 } });
    if (!row) return null;
    const amount = row.amount ?? row.Amount ?? row.paidAmount ?? row.requestedAmount;
    return { id: String(row._id), module, title: notificationRegistry[module as NotificationModule].title, status: row.status ?? 'reported', amount, revision: row.revision, date: row.submittedAt ?? row.paidAt ?? row.confirmedAt ?? row.receivedAt ?? row.createdAt, replaced: Boolean(row.supersededAt), purpose: row.purpose, download: module === 'agreement' ? `/admin/daycare/agreements/${id}/files/signedPdf` : module === 'health' ? `/admin/daycare/health-declarations/${id}/signed-copy` : module === 'pickup' ? `/admin/daycare/pickup-authorizations/${id}/signed-copy` : undefined, related: row.onboardingId ? `/admin/daycare-onboarding/${row.onboardingId}#${caseAnchors[module] ?? 'profile-details'}` : module === 'donations' ? '/admin/daycare?tab=donations' : module === 'maftir' ? '/admin/maftir-yona' : '/admin/dashboard?tab=payments' };
}
