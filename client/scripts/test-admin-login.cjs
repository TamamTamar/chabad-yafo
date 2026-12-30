// Real auth API + fresh owned MongoDB; unrelated APIs and all external traffic are blocked/mocked.
// Run via server/scripts/test-admin-auth.cjs --ui, never against a supplied existing server.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createRequire } = require('node:module');
const serverRoot = path.resolve(__dirname, '../../server');
const serverRequire = createRequire(path.join(serverRoot, 'package.json'));
const mongoose = serverRequire('mongoose');
const { connectDB } = require('../../server/dist/config/connectDB');
const { withMaintenanceAuthorization } = require('../../server/dist/config/maintenanceAuthorization');
const { prepareAdminAuthMigration, bootstrapFirstAdmin } = require('../../server/dist/services/adminAuthMigrationService');
const { AuthRateLimit, AdminUser, AdminSession, AdminCredentialToken } = require('../../server/dist/models/AdminAuth');
const { startMockAuthSmtp } = require('../../server/scripts/mock-auth-smtp.cjs');
let smtp;
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { expect } = require((process.env.PLAYWRIGHT_MODULE || 'playwright') + '/test');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const email = 'ui-admin@example.invalid'; const password = 'isolated UI password only אבג';
const children = []; const browsers = []; let cases = 0;
const identity = { success: true, admin: true, authKind: 'personal', user: { id: 'fixture', label: 'מנהל בדיקה' } };
async function freePort() { const socket = net.createServer(); socket.listen(0, '127.0.0.1'); await once(socket, 'listening'); const port = socket.address().port; await new Promise(resolve => socket.close(resolve)); return port; }
async function waitReady(url, child) {
    for (let i = 0; i < 100; i++) {
        if (child.exitCode !== null) throw Error('ISOLATED_CHILD_EXITED');
        try { if ((await fetch(url)).ok) return; } catch { /* Own child still starting. */ }
        await delay(100);
    }
    throw Error('ISOLATED_CHILD_NOT_READY');
}
(async () => {
    try {
        assert.ok(process.env.SAFE_MONGO_MANIFEST); assert.equal(process.env.NODE_ENV, 'test');
        await connectDB(); // Validates manifest, process identity and database nonce before fixtures.
        await withMaintenanceAuthorization(() => prepareAdminAuthMigration(new Date(Date.now() + 3600000)));
        await withMaintenanceAuthorization(() => bootstrapFirstAdmin(email, 'מנהל ממשק בדוי', password));
        const apiPort = await freePort(), webPort = await freePort();
        const api = `http://127.0.0.1:${apiPort}`, origin = `http://127.0.0.1:${webPort}`;
        const env = { ...process.env, PORT: String(apiPort), CLIENT_ORIGIN: origin, SAFE_API_TARGET: api, VITE_API_URL: '/api' };
        const fixtureUser = await AdminUser.findOne({ emailNormalized: email }).select('+passwordHash');
        if (process.env.AUTH_UI_PASSWORD || process.env.AUTH_UI_USERS) {
            smtp = await startMockAuthSmtp();
            Object.assign(env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.port), SMTP_SECURE: 'false', SMTP_USER: 'sender@example.invalid', SMTP_PASS: 'mock-only', ADMIN_AUTH_PUBLIC_ORIGIN: origin });
        }
        const preload = path.join(serverRoot, 'scripts/safe-network-preload.cjs');
        const backend = spawn(process.execPath, ['--require', preload, path.join(serverRoot, 'dist/index.js')], { cwd: serverRoot, env, stdio: 'ignore' }); children.push(backend);
        await waitReady(api + '/', backend);
        const vite = spawn(process.execPath, ['--require', preload, path.join(serverRoot, '../client/node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(webPort), '--strictPort'], { cwd: path.resolve(__dirname, '..'), env, stdio: 'ignore' }); children.push(vite);
        await waitReady(origin + '/admin/login', vite);
        const screenshotDir = path.resolve(__dirname, '../tmp/auth-login'); await fs.mkdir(screenshotDir, { recursive: true });

        for (const [name, engine, viewport] of [['chromium', chromium, { width: 1440, height: 900 }], ['webkit', webkit, { width: 390, height: 844 }]]) {
            if (process.env.AUTH_UI_ENGINE && name !== process.env.AUTH_UI_ENGINE) continue;
            const browser = await engine.launch(name === 'chromium' ? { channel: 'chrome', headless: true } : { headless: true }); browsers.push(browser);
            async function scenario(label, action, setup) {
                await AuthRateLimit.deleteMany({});
                if (process.env.AUTH_UI_PASSWORD || process.env.AUTH_UI_USERS) {
                    if (process.env.AUTH_UI_USERS) await AdminUser.deleteMany({ _id: { $ne: fixtureUser._id } });
                    await AdminUser.updateOne({ _id: fixtureUser._id }, { $set: { passwordHash: fixtureUser.passwordHash }, $inc: { authVersion: 1 } });
                    await AdminSession.deleteMany({}); await AdminCredentialToken.deleteMany({});
                    smtp.messages.length = 0; smtp.attempts = 0; smtp.failNext = false;
                }
                const context = await browser.newContext({ viewport, ...(name === 'webkit' ? { isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : {}) });
                const errors = []; const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
                await context.route('**/*', route => {
                    const url = new URL(route.request().url());
                    if (url.origin !== origin) return route.abort();
                    if (url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/auth/') && !(process.env.AUTH_UI_USERS && url.pathname.startsWith('/api/admin/users'))) return route.fulfill({ json: { success: true, data: [] } });
                    return route.continue();
                });
                try { if (setup) await setup(context, page); await action(page, context); assert.deepEqual(errors, []); cases++; console.log(`PASS ${name}: ${label}`); }
                finally { await context.close(); }
            }
            async function fill(page) { await page.getByLabel('כתובת מייל', { exact: true }).fill(email); await page.getByLabel('סיסמה', { exact: true }).fill(password); }
            async function mockMe(page, status = 401, code = 'AUTH_REQUIRED') { await page.route('**/api/auth/me', route => route.fulfill({ status, json: status === 200 ? identity : { success: false, code } })); }

            if (process.env.AUTH_UI_PASSWORD) {
                await require('./test-admin-password-ui.cjs')({ scenario, fill, origin, smtp, expect, AdminCredentialToken, name, email, password, viewport });
                continue;
            }
            if (process.env.AUTH_UI_USERS) {
                await require('./test-admin-users-ui.cjs')({ scenario, fill, origin, smtp, expect, email, password, viewport });
                continue;
            }

            await scenario('labels, keyboard, show/hide, empty validation, responsive sizes and screenshot', async page => {
                await page.goto(origin + '/admin/login');
                const mail = page.getByLabel('כתובת מייל', { exact: true }); await expect(mail).toBeVisible();
                assert.equal(await mail.getAttribute('autocomplete'), 'username');
                const pass = page.getByLabel('סיסמה', { exact: true }); assert.equal(await pass.getAttribute('autocomplete'), 'current-password');
                await expect(page.getByRole('link', { name: 'שכחתי סיסמה', exact: true })).toBeVisible();
                await page.getByRole('button', { name: 'כניסה למערכת', exact: true }).click(); await expect(mail).toBeFocused(); await expect(page.getByText('יש להזין כתובת מייל תקינה.')).toBeVisible();
                // WebKit's native keyboard convention includes buttons with Option-Tab.
                await fill(page); await pass.focus(); await page.keyboard.press(name === 'webkit' ? 'Alt+Tab' : 'Tab'); await expect(page.getByRole('button', { name: 'הצגת הסיסמה' })).toBeFocused();
                await page.keyboard.press('Space'); await expect(pass).toHaveAttribute('type', 'text');
                await page.getByRole('button', { name: 'הסתרת הסיסמה' }).click(); await expect(pass).toHaveAttribute('type', 'password');
                for (const width of [320, 390, 1440]) {
                    await page.setViewportSize({ width, height: 900 });
                    const layout = await page.evaluate(() => ({ viewport: innerWidth, width: document.documentElement.scrollWidth,
                        fields: [...document.querySelectorAll('form input:not([type=checkbox])')].map(input => ({ font: getComputedStyle(input).fontSize, height: input.getBoundingClientRect().height })),
                        button: document.querySelector('button[type=submit]').getBoundingClientRect().height,
                        radius: getComputedStyle(document.querySelector('button[type=submit]')).borderRadius,
                        dir: getComputedStyle(document.querySelector('main')).direction }));
                    assert.ok(layout.width <= layout.viewport); assert.equal(layout.dir, 'rtl'); assert.equal(layout.button, 48); assert.equal(layout.radius, '10px');
                    for (const field of layout.fields) { assert.equal(field.font, '16px'); assert.equal(field.height, 48); }
                }
                await page.setViewportSize(viewport); await page.reload(); await expect(mail).toBeVisible(); await page.evaluate(() => document.fonts.ready);
                await page.screenshot({ path: path.join(screenshotDir, name === 'chromium' ? 'desktop.png' : 'mobile-webkit.png'), fullPage: true });
            });
            await scenario('real cookie login via Enter, return target/query/hash, existing session dashboard and JSON logout', async (page, context) => {
                const target = '/admin/dashboard?tab=families#family-list';
                await page.goto(origin + target); await expect(page.getByLabel('כתובת מייל', { exact: true })).toBeVisible();
                assert.equal(new URL(page.url()).searchParams.get('returnTo'), target);
                const requests = []; page.on('request', request => { if (request.url().endsWith('/api/auth/login')) requests.push(request); });
                await fill(page); await page.getByLabel('סיסמה', { exact: true }).press('Enter'); await expect(page).toHaveURL(origin + target);
                assert.equal(requests.length, 1); assert.deepEqual(requests[0].postDataJSON(), { email, password, rememberMe: false }); assert.match(requests[0].headers()['content-type'], /application\/json/);
                const cookie = (await context.cookies()).find(cookie => cookie.name === 'admin_session'); assert.ok(cookie?.httpOnly); assert.equal(cookie.expires, -1);
                await page.evaluate(() => sessionStorage.clear()); await page.reload(); await expect(page.getByRole('heading', { name: 'משפחות', exact: true })).toBeVisible();
                await page.goto(origin + '/admin/login?returnTo=%2Fadmin%2Fdaycare'); await expect(page).toHaveURL(origin + '/admin/dashboard');
                if (viewport.width < 1100) await page.getByRole('button', { name: 'פתיחת תפריט ניהול' }).click();
                const logoutRequest = page.waitForRequest(request => request.url().endsWith('/api/auth/logout'));
                await page.getByRole('button', { name: 'יציאה', exact: true }).click(); const sent = await logoutRequest; assert.deepEqual(sent.postDataJSON(), {}); assert.match(sent.headers()['content-type'], /application\/json/);
                await expect(page.getByLabel('כתובת מייל', { exact: true })).toBeVisible(); assert.equal((await context.cookies()).some(cookie => cookie.name === 'admin_session'), false);
            });
            await scenario('remembered cookie login works with sessionStorage unavailable', async (page, context) => {
                await page.goto(origin + '/admin/login'); await fill(page); await page.getByLabel('זכור אותי במכשיר הזה').check();
                await page.getByRole('button', { name: 'כניסה למערכת', exact: true }).click(); await expect(page).toHaveURL(origin + '/admin/dashboard');
                const cookie = (await context.cookies()).find(cookie => cookie.name === 'admin_session'); assert.ok(cookie.expires > Date.now() / 1000 + 6 * 86400);
            }, context => context.addInitScript(() => { Object.defineProperty(window, 'sessionStorage', { get() { throw new Error('Storage unavailable'); } }); }));
            await scenario('legacy transition explicitly omits email/remember and uses the real legacy API', async page => {
                await page.goto(origin + '/admin/login'); await page.getByRole('button', { name: 'כניסה עם הסיסמה הקודמת' }).click();
                assert.equal(await page.getByLabel('כתובת מייל', { exact: true }).count(), 0); assert.equal(await page.getByLabel('זכור אותי במכשיר הזה').count(), 0);
                await page.getByLabel('סיסמת הניהול', { exact: true }).fill(process.env.ADMIN_PASSWORD);
                await page.getByRole('button', { name: 'כניסה למערכת', exact: true }).click(); await expect(page).toHaveURL(origin + '/admin/dashboard');
            });
            await scenario('server capabilities select legacy-only or account-only without dead links', async page => {
                await page.route('**/api/auth/options', route => route.fulfill({ json: { personalLoginAvailable: false, legacyLoginAvailable: true } }));
                await page.goto(origin + '/admin/login'); await expect(page.getByLabel('סיסמת הניהול', { exact: true })).toBeVisible(); assert.equal(await page.getByLabel('כתובת מייל', { exact: true }).count(), 0);
                await page.unroute('**/api/auth/options'); await page.route('**/api/auth/options', route => route.fulfill({ json: { personalLoginAvailable: true, legacyLoginAvailable: false } }));
                await page.reload(); await expect(page.getByLabel('כתובת מייל', { exact: true })).toBeVisible(); assert.equal(await page.getByRole('button', { name: 'כניסה עם הסיסמה הקודמת' }).count(), 0);
            });
            await scenario('429 is Hebrew and double submit is blocked while loading', async page => {
                let release; const pending = new Promise(resolve => { release = resolve; }); let submissions = 0;
                await page.route('**/api/auth/login', async route => { submissions++; await pending; return route.fulfill({ status: 429, headers: { 'Retry-After': '120' }, json: { code: 'RATE_LIMITED' } }); });
                await page.goto(origin + '/admin/login'); await fill(page);
                await page.locator('form').evaluate(form => { form.requestSubmit(); form.requestSubmit(); });
                await expect(page.getByRole('button', { name: 'מתחבר...' })).toBeDisabled(); await expect.poll(() => submissions).toBe(1);
                release(); await expect(page.getByRole('alert')).toContainText('2 דקות'); await expect(page.getByRole('alert')).toBeFocused(); assert.equal(submissions, 1);
            });
            await scenario('invalid credentials and blocked cookie have clear nontechnical messages', async page => {
                await page.route('**/api/auth/login', route => route.fulfill({ status: 401, json: { code: 'INVALID_CREDENTIALS' } }));
                await page.goto(origin + '/admin/login'); await fill(page); await page.getByRole('button', { name: 'כניסה למערכת', exact: true }).click(); await expect(page.getByRole('alert')).toHaveText('כתובת המייל או הסיסמה שגויות.');
                await page.unroute('**/api/auth/login'); await page.route('**/api/auth/login', route => route.fulfill({ json: { success: true } }));
                await page.getByRole('button', { name: 'כניסה למערכת', exact: true }).click(); await expect(page.getByRole('alert')).toContainText('ההתחברות לא נשמרה'); assert.doesNotMatch(await page.getByRole('alert').innerText(), /NODE_ENV|CLIENT_ORIGIN|VITE_API_URL/);
            });
            await scenario('login service outage keeps cookies and retries without forcing logout', async (page, context) => {
                await context.addCookies([{ name: 'admin_session', value: 'fixture-cookie', url: origin, httpOnly: true }]);
                await mockMe(page, 503, 'AUTH_TEMPORARILY_UNAVAILABLE'); await page.goto(origin + '/admin/login');
                await expect(page.getByRole('alert')).toContainText('אינו זמין'); assert.equal((await context.cookies()).find(cookie => cookie.name === 'admin_session').value, 'fixture-cookie');
                await mockMe(page); await page.getByRole('button', { name: 'ניסיון חוזר' }).click(); await expect(page.getByLabel('כתובת מייל', { exact: true })).toBeVisible();
            });
            await scenario('protected page distinguishes 503 from expiry and preserves its URL on retry', async page => {
                const target = '/admin/dashboard?tab=families#family-list';
                await mockMe(page, 503, 'AUTH_TEMPORARILY_UNAVAILABLE'); await page.goto(origin + target); await expect(page.getByRole('alert')).toContainText('תקלה זמנית'); assert.equal(page.url(), origin + target);
                await mockMe(page, 401, 'SESSION_EXPIRED'); await page.getByRole('button', { name: 'ניסיון חוזר' }).click(); await expect(page.getByLabel('כתובת מייל', { exact: true })).toBeVisible();
                const url = new URL(page.url()); assert.equal(url.searchParams.get('reason'), 'expired'); assert.equal(url.searchParams.get('returnTo'), target); await expect(page.getByRole('status').filter({ hasText: 'ההתחברות פגה' })).toBeVisible();
            });
            await scenario('API interceptor preserves query/hash on session expiry', async page => {
                let expired = false;
                await page.route('**/api/auth/me', route => route.fulfill({ status: expired ? 401 : 200, json: expired ? { code: 'SESSION_EXPIRED' } : identity }));
                await page.route('**/api/admin/families', route => { expired = true; return route.fulfill({ status: 401, json: { code: 'SESSION_EXPIRED' } }); });
                const target = '/admin/dashboard?tab=families#family-list'; await page.goto(origin + target); await expect(page.getByLabel('כתובת מייל', { exact: true })).toBeVisible();
                assert.equal(new URL(page.url()).searchParams.get('returnTo'), target); assert.equal(new URL(page.url()).searchParams.get('reason'), 'expired');
            });
            await scenario('unsafe return target is rejected after a real login', async page => {
                await page.goto(origin + '/admin/login?returnTo=' + encodeURIComponent('//outside.invalid/admin'));
                await fill(page); await page.getByRole('button', { name: 'כניסה למערכת', exact: true }).click(); await expect(page).toHaveURL(origin + '/admin/dashboard');
            });
        }
        console.log(process.env.AUTH_UI_PASSWORD || process.env.AUTH_UI_USERS
            ? `PASS: ${cases} authentication browser scenarios; isolated API and mock SMTP integration.`
            : `PASS: ${cases} browser scenarios; real cookie/legacy API integration; desktop and mobile/WebKit screenshots saved.`);
    } catch (error) { console.error(error); process.exitCode = 1; }
    finally {
        for (const browser of browsers) await browser.close();
        for (const child of children.reverse()) if (child.pid && child.exitCode === null) { const stopped = once(child, 'exit'); child.kill('SIGTERM'); await stopped; }
        if (smtp) await smtp.close();
        await mongoose.disconnect();
    }
})();
