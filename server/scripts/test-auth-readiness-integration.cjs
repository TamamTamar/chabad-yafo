// Focused replacement for the blocked case-opening/upload scenarios. The parent
// runner owns a fresh MongoDB process, database, storage root and local HTTP servers.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const mongoose = require('mongoose');
const { connectDB } = require('../dist/config/connectDB');
const email = 'readiness@example.invalid';
const password = process.env.ADMIN_PASSWORD;
(async () => {
    let browser;
    try {
        const manifest = JSON.parse(fs.readFileSync(process.env.SAFE_MONGO_MANIFEST, 'utf8'));
        assert.equal(manifest.mode, 'test');
        assert.match(manifest.database, /^chabad_test_[a-f0-9]{32}$/);
        await connectDB();
        assert.equal(mongoose.connection.name, manifest.database);
        const db = mongoose.connection.db;
        assert.equal((await db.collection('__runtime_identity').findOne({ _id: 'managed-runtime' })).nonce, manifest.nonce);
        assert.equal(process.env.DAYCARE_INFANT_ONBOARDING_ENABLED, 'true');
        if (process.argv.includes('--prepare')) {
            assert.deepEqual((await db.listCollections().toArray()).map(item => item.name), ['__runtime_identity']);
            const { withMaintenanceAuthorization } = require('../dist/config/maintenanceAuthorization');
            const { prepareAdminAuthMigration, bootstrapFirstAdmin } = require('../dist/services/adminAuthMigrationService');
            await withMaintenanceAuthorization(async () => {
                await prepareAdminAuthMigration(new Date(process.env.ADMIN_AUTH_TRANSITION_UNTIL));
                await bootstrapFirstAdmin(email, 'מנהל בדיקה מבודדת', password);
            });
            console.log('PASS focused readiness fixtures: attested fresh test database only.');
            return;
        }
        const api = process.env.SAFE_API_ORIGIN, vite = process.env.SAFE_WEB_ORIGIN;
        for (const origin of [api, vite]) assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
        const attestation = await fetch(api + '/__safe-runtime');
        assert.equal((await attestation.json()).proof, createHash('sha256').update(manifest.nonce).digest('hex'));
        const jsonRequest = (path, method, body, cookie = '') => fetch(api + '/api/' + path, {
            method, headers: { Origin: vite, 'Content-Type': 'application/json', Cookie: cookie },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        const login = async credentials => {
            const result = await jsonRequest('auth/login', 'POST', credentials);
            assert.equal(result.status, 200);
            const name = credentials.email ? 'admin_session' : 'admin_token';
            const cookie = result.headers.getSetCookie().find(value => value.startsWith(name + '=') && !value.includes('Expires=Thu, 01 Jan 1970'));
            assert.ok(cookie); assert.match(cookie, /HttpOnly/);
            return cookie.split(';')[0];
        };
        const legacyCookie = await login({ password });
        const cookie = await login({ email, password });
        assert.equal((await (await jsonRequest('auth/me', 'GET', undefined, cookie)).json()).authKind, 'personal');
        assert.equal((await (await jsonRequest('auth/me', 'GET', undefined, legacyCookie)).json()).authKind, 'legacy');
        const settings = await jsonRequest('admin/daycare/registration-settings', 'PATCH', { revision: 0, changes: { exactOpeningDate: '2027-01-01' } }, cookie);
        assert.equal(settings.status, 200);
        const { DaycareRegistration } = require('../dist/models/DaycareRegistration');
        const { DaycareFamily } = require('../dist/models/DaycareFamily');
        const { DaycareOnboarding } = require('../dist/models/DaycareOnboarding');
        const family = await DaycareFamily.create({ guardians: [{ fullName: 'הורה בדיקה', role: 'mother', phone: '0500000000' }], address: { city: 'בדיקה', street: 'רחוב בדוי', houseNumber: '1' } });
        const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
        browser = await chromium.launch({ channel: 'chrome', headless: true });
        for (const width of [1440, 390]) {
            const row = await DaycareRegistration.create({ parentName: 'הורה בדיקה', phone: '0500000000', childName: `ילד בדיקה ${width}`, birthDate: '2026-07-01', openingCycle: '2027-01', status: 'רוצה להירשם' });
            const context = await browser.newContext({ viewport: { width, height: 900 } });
            try {
                await context.addCookies([{ name: 'admin_session', value: cookie.slice('admin_session='.length), url: vite, httpOnly: true, sameSite: 'Lax' }]);
                await context.route('**/*', route => new URL(route.request().url()).origin === vite ? route.continue() : route.abort());
                const page = await context.newPage(); page.setDefaultTimeout(15000);
                await page.goto(vite + '/admin/daycare');
                await page.getByRole('searchbox').fill(row.childName);
                await page.getByRole('combobox', { name: 'סינון לפי סטטוס', exact: true }).selectOption('רוצה להירשם');
                await page.getByRole('button', { name: 'פתיחת תיק', exact: true }).filter({ visible: true }).click();
                await page.getByRole('heading', { name: 'פתיחת תיק לקבוצת התינוקות', exact: true }).waitFor();
                await page.getByRole('radio', { name: /^לקראת פתיחת הקבוצה/ }).check();
                await page.getByRole('radio', { name: 'כן, לבחור משפחה', exact: true }).check();
                await page.locator('select[name="existingFamilyId"]').selectOption(family.id);
                const saved = page.waitForResponse(response => response.request().method() === 'POST' && response.url().includes('/onboarding'));
                await page.getByRole('button', { name: 'יצירת תיק וקישור להורה', exact: true }).click();
                const created = await saved;
                assert.equal(created.status(), 201, 'case creation with cookie and trusted Origin');
                await page.waitForURL('**/admin/daycare-onboarding/*');
                const onboarding = await DaycareOnboarding.findOne({ 'origin.recordId': row._id });
                assert.ok(onboarding); assert.equal(String(onboarding.familyId), family.id);
                assert.equal(onboarding.infantTerms.joinMode, 'beforeOpening');
                assert.equal(await page.evaluate(() => sessionStorage.getItem('local_admin_token')), null);
                assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
                console.log(`PASS case opening ${width}: personal HttpOnly cookie, trusted Origin, infant flag, family link and persisted case.`);
            } finally { await context.close(); }
        }
        // Exercise the real multipart admin exception with both transition identities.
        assert.equal((await jsonRequest('admin/maintenance/donation-campaign', 'POST', { confirmation: 'CONFIRM_donation-campaign' }, cookie)).status, 200);
        const { DaycareDonationFieldUpdateImage } = require('../dist/models/DaycareDonationFieldUpdateImage');
        const { DaycareDonationCampaign } = require('../dist/models/DaycareDonationCampaign');
        const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
        const form = () => {
            const data = new FormData();
            for (const [key, value] of Object.entries({ title: 'עדכון בדיקה', description: 'תיאור בדיקה מבודדת', imageAlt: 'תמונת בדיקה', published: 'false' })) data.set(key, value);
            data.set('image', new Blob([image], { type: 'image/png' }), 'synthetic.png'); return data;
        };
        const upload = (credential, origin = vite, path = 'admin/daycare/donations/field-updates', method = 'POST') => fetch(api + '/api/' + path, {
            method, headers: { Origin: origin, ...(credential ? { Cookie: credential } : {}) }, body: form(),
        });
        const imagesBefore = await DaycareDonationFieldUpdateImage.countDocuments();
        assert.equal((await upload('')).status, 401);
        assert.equal((await upload(cookie, 'https://untrusted.invalid')).status, 403);
        assert.equal((await upload(cookie, 'null')).status, 403);
        assert.equal((await upload(cookie, vite, 'admin/daycare/registration-settings', 'PATCH')).status, 415);
        assert.equal(await DaycareDonationFieldUpdateImage.countDocuments(), imagesBefore, 'denied uploads never persist bytes');
        for (const credential of [cookie, legacyCookie]) {
            assert.equal((await upload(credential)).status, 201);
            const campaign = await DaycareDonationCampaign.findOne();
            const update = campaign.fieldUpdates[campaign.fieldUpdates.length - 1];
            const stored = await DaycareDonationFieldUpdateImage.findOne({ storageKey: update.image.storageKey }).select('+bytes');
            assert.deepEqual(Buffer.from(stored.bytes), image);
            const downloaded = await fetch(api + '/api/daycare-donations/field-updates/' + update.id + '/image');
            assert.equal(downloaded.status, 200, 'download uploaded image'); assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), image);
            assert.equal((await upload(credential, vite, 'admin/daycare/donations/field-updates/' + update.id, 'PATCH')).status, 200, 'replace image');
            assert.equal((await jsonRequest('admin/daycare/donations/field-updates/' + update.id, 'DELETE', {}, credential)).status, 200, 'delete image');
        }
        assert.equal(await DaycareDonationFieldUpdateImage.countDocuments(), imagesBefore);
        assert.equal((await jsonRequest('auth/logout', 'POST', {}, cookie)).status, 200);
        assert.equal((await upload(cookie)).status, 401, 'revoked personal cookie cannot upload');
        console.log('PASS multipart uploads: personal/legacy cookies, create/edit/download/delete exact bytes, CSRF rejection, content-type restriction, revoked sessions and no rejected writes.');
    } finally { if (browser) await browser.close(); await mongoose.disconnect(); }
})().catch(error => {
    console.error('Focused readiness integration failed:', error.name, error.name === 'AssertionError' || error.name === 'TimeoutError' ? error.message : '(details suppressed)');
    process.exitCode = 1;
});
