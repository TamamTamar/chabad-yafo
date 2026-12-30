// Real management API and invitation email flows inside the disposable runner only.
const assert = require('node:assert/strict');
const { decodeMockSmtpText } = require('../../server/scripts/mock-auth-smtp.cjs');
module.exports = async ({ scenario, fill, origin, smtp, expect, email, password, viewport }) => {
    const inviteEmail = 'ui-invite@example.invalid', invitePassword = 'fixture invited browser password אבג';
    const token = () => { const match = decodeMockSmtpText(smtp.messages[smtp.messages.length - 1].raw).match(/http:\/\/127\.0\.0\.1:\d+\/admin\/accept-invitation#token=([A-Za-z0-9_-]{43})/); assert.ok(match); return { url: match[0], token: match[1] }; };
    async function login(page) { await page.goto(origin + '/admin/login'); await fill(page); await page.getByRole('button', { name: 'כניסה למערכת', exact: true }).click(); await expect(page).toHaveURL(origin + '/admin/dashboard'); }
    async function users(page) {
        await login(page); if (viewport.width < 1100) await page.getByRole('button', { name: 'פתיחת תפריט ניהול' }).click();
        await page.getByRole('link', { name: 'ניהול מנהלים', exact: true }).click(); await expect(page.getByRole('heading', { name: 'ניהול מנהלים', exact: true })).toBeVisible();
    }
    async function confirm(page) { const dialog = page.getByRole('dialog'); await dialog.getByLabel('הסיסמה שלך לאישור הפעולה', { exact: true }).fill(password); await dialog.getByRole('button', { name: 'אישור הפעולה', exact: true }).click(); }
    async function create(context) {
        const response = await context.request.post(origin + '/api/admin/users', { data: { displayName: 'מנהל מוזמן', email: inviteEmail, currentPassword: password }, headers: { Origin: origin } }); assert.equal(response.status(), 200); return response.json();
    }
    async function activateWithoutReplacingBrowserCookie(value) {
        const response = await fetch(origin + '/api/auth/accept-invitation', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify({ token: value, password: invitePassword }) }); assert.equal(response.status, 200);
    }
    async function otherLogin() {
        const response = await fetch(origin + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify({ email, password }) }); assert.equal(response.status, 200);
        const cookie = response.headers.getSetCookie().find(value => value.startsWith('admin_session=') && !value.includes('Expires=Thu, 01 Jan 1970')); assert.ok(cookie); return cookie.split(';')[0];
    }
    await scenario('management creation requires the operator password; resend replaces the old email link', async (page, context) => {
        await users(page); await page.getByRole('button', { name: 'הוספת מנהל', exact: true }).click();
        const dialog = page.getByRole('dialog'); await dialog.getByLabel('שם', { exact: true }).fill('מנהל מוזמן'); await dialog.getByLabel('כתובת מייל', { exact: true }).fill(inviteEmail);
        await dialog.getByLabel('הסיסמה שלך לאישור הפעולה', { exact: true }).fill('wrong'); await dialog.getByRole('button', { name: 'אישור הפעולה', exact: true }).click(); await expect(dialog.getByRole('alert')).toContainText('לא ניתן לאמת');
        await confirm(page); await expect(page.getByRole('dialog')).toHaveCount(0); const row = page.getByRole('row').filter({ hasText: inviteEmail }); await expect(row).toContainText('ממתין להפעלה');
        const old = token(); await row.getByRole('button', { name: /שליחת הזמנה מחדש/ }).click(); await confirm(page); await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect.poll(() => smtp.messages.length).toBe(2); const next = token(); assert.notEqual(next.token, old.token);
        const oldResult = await context.request.post(origin + '/api/auth/invitation-token/validate', { data: { token: old.token }, headers: { Origin: origin } }); assert.equal(oldResult.status(), 404);
        await expect(page.getByRole('row').filter({ hasText: email }).getByRole('button', { name: /השבתת/ })).toBeDisabled();
    });
    await scenario('invitation chooses a personal password and strips the secret fragment before validation', async (page, context) => {
        await login(page); await create(context); const invitation = token(); const urls = []; page.on('request', request => urls.push(request.url()));
        await page.goto(invitation.url); await expect(page.getByLabel('סיסמה אישית', { exact: true })).toBeVisible(); assert.equal(new URL(page.url()).hash, ''); assert.ok(urls.every(url => !url.includes(invitation.token)));
        await expect(page.getByLabel('סיסמה אישית', { exact: true })).toHaveAttribute('autocomplete', 'new-password');
        await page.getByLabel('סיסמה אישית', { exact: true }).fill(invitePassword); await page.getByLabel('אימות סיסמה אישית', { exact: true }).fill(invitePassword);
        await page.getByRole('button', { name: 'הפעלת החשבון', exact: true }).click(); await expect(page.getByRole('heading', { name: 'החשבון הופעל', exact: true })).toBeVisible();
        await page.getByRole('link', { name: 'מעבר להתחברות' }).click(); await page.getByLabel('כתובת מייל', { exact: true }).fill(inviteEmail); await page.getByLabel('סיסמה', { exact: true }).fill(invitePassword);
        await page.getByRole('button', { name: 'כניסה למערכת', exact: true }).click(); await expect(page).toHaveURL(origin + '/admin/dashboard');
        const me = await (await context.request.get(origin + '/api/auth/me')).json(); assert.equal(me.user.email, inviteEmail);
        await page.goto(invitation.url); await expect(page.getByRole('heading', { name: 'ההזמנה אינה זמינה' })).toBeVisible();
    });
    await scenario('editing, disabling and re-enabling work through the protected management dialog', async (page, context) => {
        await users(page); await create(context); await activateWithoutReplacingBrowserCookie(token().token); await page.reload();
        let row = page.getByRole('row').filter({ hasText: inviteEmail }); await expect(row).toContainText('פעיל');
        await row.getByRole('button', { name: /עריכת/ }).click(); await page.getByRole('dialog').getByLabel('שם', { exact: true }).fill('מנהל מעודכן'); await confirm(page); await expect(page.getByRole('dialog')).toHaveCount(0);
        row = page.getByRole('row').filter({ hasText: inviteEmail }); await expect(row).toContainText('מנהל מעודכן');
        await row.getByRole('button', { name: /השבתת/ }).click(); await confirm(page); await expect(page.getByRole('dialog')).toHaveCount(0); await expect(row).toContainText('מושבת');
        await row.getByRole('button', { name: /הפעלת/ }).click(); await confirm(page); await expect(page.getByRole('dialog')).toHaveCount(0); await expect(row).toContainText('פעיל');
    });
    await scenario('SMTP failure is explicit and a failed invitation can be resent', async (page, context) => {
        await users(page); smtp.failNext = true; await create(context); await page.reload();
        const row = page.getByRole('row').filter({ hasText: inviteEmail }); await expect(row).toContainText('ממתין להפעלה');
        await row.getByRole('button', { name: /שליחת הזמנה מחדש/ }).click(); await confirm(page); await expect(page.getByRole('dialog')).toHaveCount(0); await expect(page.getByRole('status')).toContainText('נשלחה הזמנה'); assert.equal(smtp.messages.length, 1);
    });
    await scenario('account session list revokes one device and signs out all devices', async (page, context) => {
        await login(page); const secondary = await otherLogin(); await page.goto(origin + '/admin/account');
        const section = page.getByRole('region', { name: 'התחברויות פעילות' }); await expect(section.getByText('המכשיר הזה', { exact: true })).toBeVisible(); await expect(section.getByRole('listitem')).toHaveCount(2);
        await section.getByRole('button', { name: 'ביטול התחברות', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: 'אישור יציאה', exact: true }).click(); await expect(section.getByRole('listitem')).toHaveCount(1);
        const expired = await fetch(origin + '/api/auth/me', { headers: { Cookie: secondary } }); assert.equal(expired.status, 401);
        await section.getByRole('button', { name: 'יציאה מכל המכשירים', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: 'אישור יציאה', exact: true }).click();
        await expect(page.getByLabel('כתובת מייל', { exact: true })).toBeVisible(); assert.equal((await context.request.get(origin + '/api/auth/me')).status(), 401);
    });
};
