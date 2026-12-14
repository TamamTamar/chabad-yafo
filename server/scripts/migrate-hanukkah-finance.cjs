// Financial/operational snapshot only. This file is never imported by request handlers.
const mongoose = require('mongoose');
const snapshot = require('../migrations/hanukkah-finance-v1.json');
const {CampaignFinancialSettings} = require('../dist/models/CampaignFinancialSettings');
const {buildFinancialCatalog} = require('../dist/services/hanukkahFinanceService');
async function migrateHanukkahFinance() {
    buildFinancialCatalog(snapshot);
    const result = await CampaignFinancialSettings.updateOne({_id: 'hanukkah'}, {$setOnInsert: snapshot}, {upsert: true, runValidators: true, timestamps: false});
    return {created: result.upsertedCount === 1, preservedExisting: result.upsertedCount === 0};
}
module.exports = {migrateHanukkahFinance};
if (require.main === module) {
    (async () => {
        const production = process.argv.includes('--production'), dryRun = process.argv.includes('--dry-run');
        if (production && !dryRun && process.env.HANUKKAH_FINANCE_MIGRATION_APPROVAL !== 'APPROVED_HANUKKAH_FINANCE_V1') throw new Error('Explicit production finance migration approval required');
        const {connectDB} = require('../dist/config/connectDB'); await connectDB();
        if (dryRun) {const existing = await CampaignFinancialSettings.findById('hanukkah').lean(); if (existing) buildFinancialCatalog(existing); console.log(JSON.stringify({dryRun: true, action: existing ? 'preserve-existing' : 'insert-financial-settings'}));}
        else console.log(JSON.stringify(await migrateHanukkahFinance()));
    })().catch(error => {console.error(error.message); process.exitCode = 1;}).finally(() => mongoose.disconnect());
}
