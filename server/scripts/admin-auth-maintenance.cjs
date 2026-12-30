// Explicit, offline maintenance. Never runs on server startup or exposes bootstrap over HTTP.
// Input is one JSON object on stdin (never passwords in argv/environment/logs).
const { loadRuntimeEnvironment } = require('../dist/config/runtimeEnvironment');
loadRuntimeEnvironment();
const { connectDB } = require('../dist/config/connectDB');
const mongoose = require('mongoose');
const { withMaintenanceAuthorization } = require('../dist/config/maintenanceAuthorization');
const { assertAdminMongoTransactions, prepareAdminAuthMigration, bootstrapFirstAdmin, completeAdminAuthMigration } = require('../dist/services/adminAuthMigrationService');
const { warnIfAdminTransitionOverdue } = require('../dist/services/adminAuthService');
const { AdminAuthControl } = require('../dist/models/AdminAuth');
(async () => {
    try {
        const action = process.argv[2];
        if (!['check', 'prepare', 'bootstrap', 'complete'].includes(action) || !process.argv.includes('--confirm-admin-auth-maintenance')) throw Error('EXPLICIT_ACTION_REQUIRED');
        let input = {};
        if (action !== 'check') {
            if (process.stdin.isTTY) throw Error('PRIVATE_STDIN_REQUIRED');
            const chunks = []; let size = 0;
            for await (const chunk of process.stdin) {
                size += chunk.length; if (size > 8192) throw Error('INPUT_TOO_LARGE'); chunks.push(chunk);
            }
            input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('INVALID_INPUT');
        }
        await connectDB(); // Existing managed-runtime/explicit-production guards apply unchanged.
        await withMaintenanceAuthorization(async () => {
            if (action === 'check') { await assertAdminMongoTransactions(); warnIfAdminTransitionOverdue(await AdminAuthControl.findById('admin-auth').lean()); }
            if (action === 'prepare') await prepareAdminAuthMigration(new Date(input.transitionUntil));
            if (action === 'bootstrap') await bootstrapFirstAdmin(input.email, input.displayName, input.password);
            if (action === 'complete') await completeAdminAuthMigration(input.personalSessionId, input.confirmation, input.passwordRecoveryVerified);
        });
        console.log('Admin authentication maintenance completed. No mail was sent.');
    } catch {
        console.error('Admin authentication maintenance refused or failed. No credentials or driver errors are displayed.');
        process.exitCode = 1;
    } finally { await mongoose.disconnect(); }
})();
