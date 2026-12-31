// Explicit maintenance only. This module never opens a database connection.
const crypto = require('node:crypto');
const { notificationSourceIndexPlan } = require('../dist/services/adminNotifications/preparationPlan');
const models = require('../dist/models/AdminNotification');
const excludedModules = Object.freeze(['payments', 'infant', 'hanukkah']);
const waves = Object.freeze([
    { id: 'pilot', modules: ['letters', 'shifra', 'registration'] },
    { id: 'community', modules: ['families', 'surveys'] },
    { id: 'cases', modules: ['enrollment', 'onboarding'] },
    { id: 'documents', modules: ['agreement', 'health', 'pickup'] },
    { id: 'bids', modules: ['maftir'] },
    { id: 'daycare-finance', modules: ['tuition', 'donations'] },
]);
const infrastructureModels = [models.AdminNotification, models.AdminNotificationOutbox, models.AdminNotificationRead, models.AdminNotificationReadThrough, models.AdminNotificationControl];
function waveForIndex(index) {
    const collection = index.collection;
    if (['payments', 'daycareinfantpayments', 'campaigndonationintents'].includes(collection)) return undefined;
    if (['rebbeletters', 'shifrapuaregistrations', 'daycareregistrations'].includes(collection) || index.options.name === 'notification_origin') return 'pilot';
    if (['families', 'surveyresponses'].includes(collection)) return 'community';
    if (['daycareenrollments', 'daycareonboardings'].includes(collection)) return 'cases';
    if (['daycareagreements', 'daycarehealthdeclarations', 'daycarepickupauthorizations'].includes(collection)) return 'documents';
    if (collection === 'maftiryonabids') return 'bids';
    if (['daycarepayments', 'daycaredonationintents'].includes(collection)) return 'daycare-finance';
    throw Error('UNMAPPED_NOTIFICATION_SOURCE');
}
function businessIndexes(modules) {
    const files = { shifra: ['ShifraPuaRegistration'], families: ['Family'], surveys: ['SurveyResponse'], enrollment: ['DaycareEnrollment'], onboarding: ['DaycareOnboarding'], agreement: ['DaycareAgreement'], health: ['DaycareHealthDeclaration'], pickup: ['DaycarePickupAuthorization'], maftir: ['MaftirYonaBid'], tuition: ['DaycarePayment'], donations: ['DaycareDonationIntent', 'DaycareDonationRecord'] };
    const result = [];
    for (const module of modules) for (const file of files[module] ?? []) {
        const model = require('../dist/models/' + file)[file];
        for (const [key, options] of model.schema.indexes()) if (options.unique) result.push({ collection: model.collection.name, key, options });
    }
    return result;
}
function buildPlan(wave) {
    const position = waves.findIndex(item => item.id === wave);
    if (position < 0) throw Error('UNKNOWN_OR_EXCLUDED_WAVE');
    const selected = waves.slice(0, position + 1), ids = selected.map(item => item.id), modules = selected.flatMap(item => item.modules);
    const collections = infrastructureModels.map(model => ({ name: model.collection.name, indexes: model.schema.indexes().map(([key, options]) => ({ key, options: { ...options, name: options.name ?? Object.entries(key).map(([field, direction]) => field + '_' + direction).join('_') } })) }));
    const sourceIndexes = notificationSourceIndexPlan().filter(index => ids.includes(waveForIndex(index)));
    const plan = { schemaVersion: 2, wave, cumulativeWaves: ids, modules, excludedModules, collections, sourceIndexes, requiredBusinessIndexes: businessIndexes(modules) };
    return { ...plan, planSha256: crypto.createHash('sha256').update(JSON.stringify(plan)).digest('hex') };
}
module.exports = { buildPlan, waves, excludedModules };
