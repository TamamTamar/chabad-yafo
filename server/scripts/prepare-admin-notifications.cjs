// Local-only maintenance entry point. Never reads .env or accepts a production URI.
const { connectDB } = require('../dist/config/connectDB');
const { withMaintenanceAuthorization } = require('../dist/config/maintenanceAuthorization');
const { prepareAdminNotifications } = require('../dist/services/adminNotifications/service');
const mongoose = require('mongoose');
(async () => {
    if (!process.argv.includes('--apply')) {
        if (process.argv.includes('--production')) throw Error('ISOLATED_LOCAL_RUNTIME_REQUIRED');
        const {spawnSync}=require('node:child_process');const path=require('node:path');
        console.log('Offline dry-run only: no database connection or writes. Full collection/index plan follows. Applying this plan is restricted to the attested local runtime. The plan may create missing source collections; it does not prepare their separate business indexes. Existing receipt metadata and the schemaVersion=2 control marker are updated only with --apply. No historical notifications or source statuses are created.');
        const result=spawnSync(process.execPath,[path.join(__dirname,'check-admin-notifications.cjs')],{env:{PATH:process.env.PATH},stdio:'inherit'});process.exitCode=result.status??1;return;
    }
    if (!process.env.SAFE_MONGO_MANIFEST || process.env.MONGO_URI || process.argv.includes('--production') || process.env.NODE_ENV === 'production') throw Error('ISOLATED_LOCAL_RUNTIME_REQUIRED');
    try { await connectDB(); await withMaintenanceAuthorization(prepareAdminNotifications); console.log('Prepared isolated local notification infrastructure. No source statuses or historical notifications changed.'); }
    finally { await mongoose.disconnect(); }
})().catch(error => { console.error(error.message === 'ISOLATED_LOCAL_RUNTIME_REQUIRED' ? error.message : 'LOCAL_NOTIFICATION_PREPARATION_FAILED'); process.exitCode = 1; });
