// Used only by the managed disposable browser runner, with a local SMTP sink.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { decodeMockSmtpText } = require('../../server/scripts/mock-auth-smtp.cjs');
module.exports = async ({ scenario, fill, origin, smtp, expect, AdminCredentialToken, email, password, viewport }) => {
    const replacement = 'browser replacement password אבג';
    const acknowledgement = 'אם הכתובת משויכת לחשבון מורשה, יישלח אליה קישור לאיפוס סיסמה.';
    async function issue(context) {
        const count = smtp.messages.length;
        const response = await context.request.post(origin + '/api/auth/forgot-password', { data: { email }, headers: { Origin: origin } }); assert.equal(response.status(), 202);
        await expect.poll(() => smtp.messages.length).toBe(count + 1);
        const match = decodeMockSmtpText(smtp.messages[count].raw).match(/http:\/\/127\.0\.0\.1:\d+\/admin\/reset-password#token=([A-Za-z0-9_-]{43})/);
        assert.ok(match); return { url: match[0], token: match[1] };
    }
    async function fillNew(page) {
        await page.getByLabel('סיסמה חדשה', { exact: true }).fill(replacement);
        await page.getByLabel('אימות סיסמה חדשה', { exact: true }).fill(replacement);
    }
    await scenario('active recovery link, Hebrew validation and identical account acknowledgement', async (page, context) => {
        const malformed = await context.request.post(origin + '/api/auth/reset-password', { data: '{"token":"fixture-private-token","password":', headers: { 'Content-Type': 'application/json', Origin: origin } });
        assert.equal(malformed.status(), 400); assert.doesNotMatch(await malformed.text(), /fixture-private-token|SyntaxError|stack/);
        await page.goto(origin + '/admin/login'); await page.getByRole('link', { name: 'שכחתי סיסמה', exact: true }).click();
        await page.getByRole('button', { name: 'שליחת קישור לאיפוס' }).click(); await expect(page.getByLabel('כתובת מייל', { exact: true })).toBeFocused();
        await page.getByLabel('כתובת מייל', { exact: true }).fill(email); await page.getByRole('button', { name: 'שליחת קישור לאיפוס' }).click();
        await expect(page.getByRole('status')).toHaveText(acknowledgement); await expect.poll(() => smtp.messages.length).toBe(1);
        await page.getByRole('button', { name: 'בקשה נוספת או כתובת אחרת' }).click(); await page.getByLabel('כתובת מייל', { exact: true }).fill('missing@example.invalid');
        await page.getByRole('button', { name: 'שליחת קישור לאיפוס' }).click(); await expect(page.getByRole('status')).toHaveText(acknowledgement);
    });
    await scenario('real emailed reset, fragment removal, new-password autocomplete, validation and new login', async (page, context) => {
        const link = await issue(context); const urls = []; page.on('request', request => urls.push(request.url()));
        await page.goto(link.url); await expect(page.getByLabel('סיסמה חדשה', { exact: true })).toBeVisible();
        assert.equal(new URL(page.url()).hash, ''); assert.equal(new URL(page.url()).search, ''); assert.ok(urls.every(url => !url.includes(link.token)));
        assert.equal(await page.evaluate(token => [...Object.values(sessionStorage), ...Object.values(localStorage)].some(value => String(value).includes(token)), link.token), false);
        await expect(page.getByLabel('סיסמה חדשה', { exact: true })).toHaveAttribute('autocomplete', 'new-password');
        await fillNew(page); await page.getByLabel('אימות סיסמה חדשה', { exact: true }).fill('different');
        await page.getByRole('button', { name: 'שמירת הסיסמה החדשה' }).click(); await expect(page.getByText('הסיסמאות אינן תואמות.')).toBeVisible();
        await page.getByLabel('אימות סיסמה חדשה', { exact: true }).fill(replacement); await page.getByLabel('אימות סיסמה חדשה', { exact: true }).press('Enter');
        await expect(page.getByRole('heading', { name: 'הסיסמה עודכנה', exact: true })).toBeVisible();
        assert.equal((await context.request.get(origin + '/api/auth/me')).status(), 401);
        await page.getByRole('link', { name: 'מעבר להתחברות' }).click(); await page.getByLabel('כתובת מייל', { exact: true }).fill(email);
        await page.getByLabel('סיסמה', { exact: true }).fill(replacement); await page.getByRole('button', { name: 'כניסה למערכת', exact: true }).click(); await expect(page).toHaveURL(origin + '/admin/dashboard');
        await page.goto(link.url); await expect(page.getByRole('heading', { name: 'הקישור אינו זמין' })).toBeVisible();
    });
    await scenario('expired link screen offers an active new-link action', async (page, context) => {
        const link = await issue(context); const hash = crypto.createHash('sha256').update(link.token).digest('hex');
        await AdminCredentialToken.updateOne({ tokenHash: hash }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
        await page.goto(link.url); await expect(page.getByRole('heading', { name: 'הקישור אינו זמין' })).toBeVisible();
        await page.getByRole('link', { name: 'בקשת קישור חדש' }).click(); await expect(page.getByRole('heading', { name: 'שחזור סיסמה', exact: true })).toBeVisible();
        await expect(page.getByLabel('כתובת מייל', { exact: true })).toBeVisible();
    });
    await scenario('account current-password check and committed change survive notification failure', async (page, context) => {
        await page.goto(origin + '/admin/login'); await fill(page); await page.getByRole('button', { name: 'כניסה למערכת', exact: true }).click(); await expect(page).toHaveURL(origin + '/admin/dashboard');
        if (viewport.width < 1100) await page.getByRole('button', { name: 'פתיחת תפריט ניהול' }).click();
        await page.getByRole('link', { name: 'החשבון שלי', exact: true }).click(); await expect(page.getByLabel('סיסמה נוכחית', { exact: true })).toBeVisible();
        await page.getByLabel('סיסמה נוכחית', { exact: true }).fill('incorrect'); await fillNew(page); await page.getByRole('button', { name: 'שינוי הסיסמה', exact: true }).click();
        await expect(page.getByRole('alert')).toHaveText('הסיסמה הנוכחית שגויה.'); assert.equal(new URL(page.url()).pathname, '/admin/account');
        await page.getByLabel('סיסמה נוכחית', { exact: true }).fill(password); smtp.failNext = true;
        await page.getByRole('button', { name: 'שינוי הסיסמה', exact: true }).click(); await expect(page.getByRole('link', { name: 'מעבר להתחברות' })).toBeVisible();
        await expect(page.getByRole('alert')).toContainText('הסיסמה נשמרה'); assert.equal((await context.request.get(origin + '/api/auth/me')).status(), 401);
        await page.getByRole('link', { name: 'מעבר להתחברות' }).click(); await page.getByLabel('כתובת מייל', { exact: true }).fill(email);
        await page.getByLabel('סיסמה', { exact: true }).fill(replacement); await page.getByRole('button', { name: 'כניסה למערכת', exact: true }).click(); await expect(page).toHaveURL(origin + '/admin/dashboard');
    });
    await scenario('failed recovery email remains private; temporary validation failure can retry in memory', async (page, context) => {
        smtp.failNext = true; await page.goto(origin + '/admin/forgot-password'); await page.getByLabel('כתובת מייל', { exact: true }).fill(email);
        await page.getByRole('button', { name: 'שליחת קישור לאיפוס' }).click(); await expect(page.getByRole('status')).toHaveText(acknowledgement);
        await expect.poll(async () => smtp.attempts === 1 && await AdminCredentialToken.countDocuments({ consumedAt: null }) === 0).toBe(true);
        assert.equal(smtp.messages.length, 0);
        // Start a distinct request window without changing the production limiter.
        const { AuthRateLimit } = require('../../server/dist/models/AdminAuth'); await AuthRateLimit.deleteMany({});
        const link = await issue(context);
        await page.route('**/api/auth/password-token/validate', route => route.fulfill({ status: 503, json: { code: 'AUTH_TEMPORARILY_UNAVAILABLE' } }));
        await page.goto(link.url); await expect(page.getByRole('alert')).toContainText('לא ניתן להשלים'); assert.equal(new URL(page.url()).hash, '');
        await page.unroute('**/api/auth/password-token/validate'); await page.getByRole('button', { name: 'ניסיון חוזר' }).click(); await expect(page.getByLabel('סיסמה חדשה', { exact: true })).toBeVisible();
        await page.reload(); await expect(page.getByRole('heading', { name: 'הקישור אינו זמין' })).toBeVisible();
    });
    await scenario('reset submission lock prevents duplicates and recovers from temporary failure', async (page, context) => {
        const link = await issue(context); await page.goto(link.url); await fillNew(page);
        let release; const pending = new Promise(resolve => { release = resolve; }); let count = 0;
        await page.route('**/api/auth/reset-password', async route => { count++; await pending; return route.fulfill({ status: 503, json: { code: 'AUTH_TEMPORARILY_UNAVAILABLE' } }); });
        await page.locator('form').evaluate(form => { form.requestSubmit(); form.requestSubmit(); }); await expect(page.getByRole('button', { name: 'שומר...' })).toBeDisabled(); await expect.poll(() => count).toBe(1);
        release(); await expect(page.getByRole('alert')).toContainText('לא ניתן להשלים'); assert.equal(count, 1);
        await page.unroute('**/api/auth/reset-password'); await page.getByRole('button', { name: 'שמירת הסיסמה החדשה' }).click(); await expect(page.getByRole('heading', { name: 'הסיסמה עודכנה', exact: true })).toBeVisible();
    });
};
