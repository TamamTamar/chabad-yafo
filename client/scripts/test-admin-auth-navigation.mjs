import assert from 'node:assert/strict';
import { build } from 'esbuild';
const { outputFiles } = await build({ entryPoints: ['src/services/adminAuthNavigation.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { safeAdminReturnPath, adminLoginUrl } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
for (const destination of [null, '', '//outside.invalid/admin', 'https://outside.invalid/admin', '/public', '/administrator', '/admin/login', '/admin/login/', '/admin/%6cogin', '/admin/../public', '/admin/\\outside.invalid', '/admin/%2foutside', '/admin/%255clogin', '/admin/%0alogin', '/admin/%']) {
    assert.equal(safeAdminReturnPath(destination), '/admin/dashboard', String(destination));
}
const destination = '/admin/daycare?tab=finance#details';
assert.equal(safeAdminReturnPath(destination), destination);
const login = new URL(adminLoginUrl(destination, 'SESSION_EXPIRED'), 'https://local.invalid');
assert.equal(login.pathname, '/admin/login'); assert.equal(login.searchParams.get('returnTo'), destination); assert.equal(login.searchParams.get('reason'), 'expired');
assert.equal(new URL(adminLoginUrl(destination, 'PRIVATE_ERROR'), 'https://local.invalid').searchParams.has('reason'), false);
console.log('PASS: admin redirect validation, query/hash preservation and session reasons.');
