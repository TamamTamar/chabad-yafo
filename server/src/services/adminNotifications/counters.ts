import mongoose from 'mongoose';
import { DAYCARE_OPENING } from '../../config/daycareOpening';
import { enabledNotificationModules, notificationRegistry, notificationTarget, type NotificationModule } from './registry';
const collection = (name: string) => mongoose.connection.db!.collection(name);
const count = (name: string, filter: Record<string, unknown>) => collection(name).countDocuments(filter, { maxTimeMS: 3000 });

// A case/profile and the inquiry/enrollment it originated from are ONE work item.
// Documents and payments have their own queues; neither re-increments registration.
export async function calculateNotificationCounters() {
    const enabled = new Set(enabledNotificationModules()), counters: Record<string, number> = {};
    for (const module of ['letters', 'shifra', 'families'] as NotificationModule[]) {
        if (!enabled.has(module)) continue;
        const spec = notificationRegistry[module];
        counters[spec.nav] = await count(spec.collection, module === 'families' ? { workStatus: 'new' } : { status: spec.pending });
    }
    if (['registration', 'enrollment', 'onboarding'].some(module => enabled.has(module as NotificationModule))) counters.registration = await registrationWork(enabled, true);
    const docs = [['agreement', 'daycareagreements'], ['health', 'daycarehealthdeclarations'], ['pickup', 'daycarepickupauthorizations']] as const;
    for (const [module, name] of docs) {
        if (!enabled.has(module)) continue;
        // Only the latest submission of each document type per case can be pending.
        const result = await collection(name).aggregate([...documentWorkPipeline(), { $count: 'count' }], { maxTimeMS: 3000 }).toArray();
        counters.documents = (counters.documents ?? 0) + (result[0]?.count ?? 0);
    }
    if (enabled.has('tuition') || enabled.has('infant')) counters.finance = await count('daycareonboardings', financeFilter(enabled));
    if (enabled.has('hanukkah')) counters.hanukkah = await count('campaigndonationintents', { status: 'pending_review', $or: [{ requestOnly: true }, { submittedAt: { $type: 'date' } }] });
    return counters;
}

async function registrationWork(enabled: Set<NotificationModule>, countOnly: boolean, after?: string): Promise<any> {
    const sources: Array<{ name: string; match: Record<string, unknown>; origin?: string }> = [];
    // Both the sidebar count and pending list use the registration screen's current cycle.
    if (enabled.has('registration')) sources.push({ name: 'daycareregistrations', match: { status: 'מתעניין', openingCycle: DAYCARE_OPENING.id }, origin: 'daycareRegistration' });
    if (enabled.has('enrollment')) sources.push({ name: 'daycareenrollments', match: { status: 'submitted' }, origin: 'daycareEnrollment' });
    if (enabled.has('onboarding')) sources.push({ name: 'daycareonboardings', match: { steps: { $elemMatch: { key: 'childAndGuardianDetails', status: 'pendingReview' } } } });
    if (sources.length) {
        const pipelineFor = (item: typeof sources[number]) => [
            { $match: item.match },
            ...(item.origin ? [{ $lookup: { from: 'daycareonboardings', let: { rid: '$_id' }, pipeline: [{ $match: { 'origin.type': item.origin, $expr: { $eq: ['$origin.recordId', '$$rid'] } } }, { $limit: 1 }, { $project: { _id: 1 } }], as: 'linked' } }] : []),
            { $project: { canonical: item.origin ? { $ifNull: [{ $arrayElemAt: ['$linked._id', 0] }, '$_id'] } : '$_id', id: '$_id', date: '$createdAt', module: { $literal: item.origin === 'daycareRegistration' ? 'registration' : item.origin === 'daycareEnrollment' ? 'enrollment' : 'onboarding' } } },
        ];
        const rows = await collection(sources[0].name).aggregate([
            ...pipelineFor(sources[0]), ...sources.slice(1).map(item => ({ $unionWith: { coll: item.name, pipeline: pipelineFor(item) } })),
            { $group: { _id: '$canonical', id: { $first: '$id' }, module: { $first: '$module' }, date: { $first: '$date' } } },
            ...(countOnly ? [{ $count: 'count' }] : [{ $addFields: { key: { $toString: '$_id' } } }, ...(after ? [{ $match: { key: { $gt: after } } }] : []), { $sort: { key: 1 } }, { $limit: 51 }]),
        ], { maxTimeMS: 5000 }).toArray();
        return countOnly ? rows[0]?.count ?? 0 : rows;
    }
    return countOnly ? 0 : [];
}

function documentWorkPipeline() {
    return [{ $match: { supersededAt: null } }, { $sort: { onboardingId: 1, revision: -1 } },
        { $group: { _id: '$onboardingId', status: { $first: '$status' }, id: { $first: '$_id' }, date: { $first: '$submittedAt' } } },
        { $match: { status: 'pendingReview' } }];
}
function financeFilter(enabled: Set<NotificationModule>) {
    return { steps: { $elemMatch: { key: 'registrationFeeReceived', status: 'pendingReview' } },
        ...(!enabled.has('infant') ? { infantTerms: null } : !enabled.has('tuition') ? { infantTerms: { $exists: true } } : {}) };
}
export async function pendingWorkItems(nav: string, after?: string) {
    const enabled = new Set(enabledNotificationModules());
    let rows: any[] = [];
    if (nav === 'registration') rows = await registrationWork(enabled, false, after);
    if (nav === 'documents') {
        for (const [module, name] of [['agreement','daycareagreements'],['health','daycarehealthdeclarations'],['pickup','daycarepickupauthorizations']] as const) {
            if (!enabled.has(module)) continue;
            const docs = await collection(name).aggregate([...documentWorkPipeline(), { $addFields: { key: { $concat: [module + ':', { $toString: '$id' }] } } }, ...(after ? [{ $match: { key: { $gt: after } } }] : []), { $sort: { key: 1 } }, { $limit: 51 }], { maxTimeMS: 5000 }).toArray();
            rows.push(...docs.map(row => ({...row, module})));
        }
    }
    if (nav === 'finance' && (enabled.has('infant') || enabled.has('tuition'))) rows = (await collection('daycareonboardings').find({ ...financeFilter(enabled), ...(after ? { _id: { $gt: new mongoose.Types.ObjectId(after) } } : {}) }, { projection: { _id:1, updatedAt:1 } }).sort({_id:1}).limit(51).toArray()).map(row => ({module:'onboarding', id:row._id, key:String(row._id), date:row.updatedAt, payment:true}));
    rows.sort((a,b) => String(a.key).localeCompare(String(b.key)));
    const hasMore=rows.length>50;
    const items=rows.slice(0,50).map(row=>({ key:String(row.key), title:row.payment?'תשלום מעון לבדיקה':notificationRegistry[row.module as NotificationModule].title, date:row.date, target:row.payment?`/admin/daycare-onboarding/${row.id}#payment-and-placement`:notificationTarget(row.module,String(row.id),String(row._id)) }));
    return {items,hasMore,next:items.length ? items[items.length-1].key : undefined};
}
