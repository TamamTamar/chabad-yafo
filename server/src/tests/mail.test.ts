import test from 'node:test';
import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';
import { env } from '../config/env';
import { sendAdminInvitationMail, sendAdminPasswordChangedMail, sendAdminPasswordResetMail, sendRebbeLetterMail, sendShabbatRegistrationMail } from '../services/mail';

test('central mail service: mocked Resend and SMTP only', async t => {
    const original = { ...env };
    const key = 'fake-api-key-not-a-real-secret';
    const resetLink = 'https://example.invalid/admin/reset-password#token=' + 'a'.repeat(43);
    const invitationLink = 'https://example.invalid/admin/accept-invitation#token=' + 'b'.repeat(43);
    const calls: { url: string; init: RequestInit }[] = [];
    let domain: Record<string, unknown>;
    let failedStatus = 0, failedSendStatus = 0, badJson = false, networkFailure = false, timeoutFailure = false, missingId = false, redirectFailure = false;
    const smtpMessages: Record<string, unknown>[] = [];
    let smtpFails = false;
    const smtp = t.mock.method(nodemailer, 'createTransport', (() => ({ sendMail: async (message: Record<string, unknown>) => {
        if (smtpFails) throw new Error(`PRIVATE SMTP ${key} ${resetLink}`);
        smtpMessages.push(message); return { messageId: 'mock-smtp' };
    } })) as never);
    const fetchMock = t.mock.method(globalThis, 'fetch', (async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input); assert.ok(init); calls.push({ url, init });
        assert.ok(url === 'https://api.resend.com/emails' || url === 'https://api.resend.com/domains/domain-test', 'only expected provider URLs');
        if (networkFailure) throw new Error(`PRIVATE NETWORK ${key} ${resetLink}`);
        if (timeoutFailure) throw new DOMException(`PRIVATE TIMEOUT ${key} ${resetLink}`, 'TimeoutError');
        if (redirectFailure) throw new TypeError(`redirect rejected ${key}`);
        if (failedStatus) return new Response(JSON.stringify({ message: `PRIVATE API ${key} ${resetLink}` }), { status: failedStatus });
        if (failedSendStatus && url.endsWith('/emails')) return new Response(JSON.stringify({ message: `PRIVATE SEND ${key} ${resetLink}` }), { status: failedSendStatus });
        if (badJson) return new Response('not json');
        return new Response(JSON.stringify(url.endsWith('/emails') ? missingId ? {} : { id: 'mock-message' } : domain), { status: 200 });
    }) as typeof fetch);
    const fixture = () => {
        Object.assign(env, { MAIL_PROVIDER: 'resend', MAIL_FROM: 'Chabad Yafo <security@mail.example.invalid>', RESEND_API_KEY: key, RESEND_DOMAIN_ID: 'domain-test', ADMIN_EMAIL: undefined,
            SMTP_HOST: undefined, SMTP_PORT: undefined, SMTP_USER: undefined, SMTP_PASS: undefined });
        domain = { name: 'mail.example.invalid', status: 'verified', open_tracking: false, click_tracking: false };
        calls.length = 0; smtpMessages.length = 0; failedStatus = 0; failedSendStatus = 0; badJson = false; networkFailure = false; timeoutFailure = false; missingId = false; redirectFailure = false; smtpFails = false;
    };
    const rejected = async (action: () => Promise<void>) => {
        await assert.rejects(action, (error: unknown) => {
            assert.ok(error instanceof Error); assert.equal(error.message, 'MAIL_DELIVERY_FAILED');
            assert.equal((error as Error & { cause?: unknown }).cause, undefined);
            assert.doesNotMatch(error.stack ?? '', /fake-api-key|PRIVATE|#token=/); return true;
        });
    };
    try {
        await t.test('three authentication templates use HTTPS, plain text and unchanged fragment links', async () => {
            fixture();
            await sendAdminPasswordResetMail('admin@example.invalid', resetLink);
            await sendAdminInvitationMail('admin@example.invalid', invitationLink);
            await sendAdminPasswordChangedMail('admin@example.invalid');
            assert.equal(calls.length, 6); assert.equal(smtp.mock.calls.length, 0);
            const payloads = calls.filter(call => call.url.endsWith('/emails')).map(call => JSON.parse(String(call.init.body)));
            assert.deepEqual(payloads.map(payload => payload.subject), ['איפוס סיסמה למערכת הניהול — בית חב״ד יפו', 'הזמנה למערכת הניהול — בית חב״ד יפו', 'סיסמת החשבון שונתה — בית חב״ד יפו']);
            assert.ok(payloads[0].text.includes(resetLink)); assert.match(payloads[0].text, /20 דקות/);
            assert.ok(payloads[1].text.includes(invitationLink)); assert.match(payloads[1].text, /24 שעות/);
            assert.match(payloads[2].text, /כל ההתחברויות הקודמות/);
            for (const payload of payloads) {
                assert.equal(payload.from, env.MAIL_FROM); assert.deepEqual(payload.to, ['admin@example.invalid']);
                assert.deepEqual(Object.keys(payload).sort(), ['from', 'subject', 'text', 'to']);
                assert.doesNotMatch(payload.text, /<img|resend\.com|tracking/i);
            }
            for (const call of calls) {
                assert.equal(call.init.redirect, 'error'); assert.ok(call.init.signal instanceof AbortSignal);
                assert.equal((call.init.headers as Record<string, string>).Authorization, `Bearer ${key}`);
            }
        });
        await t.test('tracking on, unknown flags, wrong domain and unverified domain all block before sending', async () => {
            for (const change of [{ open_tracking: true }, { click_tracking: true }, { open_tracking: undefined }, { click_tracking: undefined }, { name: 'other.example.invalid' }, { status: 'pending' }]) {
                fixture(); Object.assign(domain, change);
                await rejected(() => sendAdminPasswordResetMail('admin@example.invalid', resetLink));
                assert.equal(calls.length, 1); assert.equal(calls[0].init.method, 'GET');
            }
        });
        await t.test('invalid or incomplete Resend config never falls back to SMTP', async () => {
            for (const change of [{ RESEND_API_KEY: undefined }, { RESEND_DOMAIN_ID: undefined }, { RESEND_DOMAIN_ID: '../other' }, { MAIL_FROM: undefined }, { MAIL_FROM: 'bad\r\nBcc: person@example.invalid' }, { MAIL_PROVIDER: 'unknown' }]) {
                fixture(); Object.assign(env, change);
                await rejected(() => sendAdminInvitationMail('admin@example.invalid', invitationLink));
                assert.equal(calls.length, 0); assert.equal(smtpMessages.length, 0);
            }
        });
        await t.test('401/403/429/5xx, malformed responses, redirects and timeouts are sanitized without logging', async () => {
            const logs = [t.mock.method(console, 'error'), t.mock.method(console, 'warn'), t.mock.method(console, 'log')];
            try {
                for (const status of [401, 403, 429, 500, 503]) {
                    fixture(); failedStatus = status; await rejected(() => sendAdminPasswordResetMail('admin@example.invalid', resetLink));
                    assert.equal(calls.length, 1, 'no retry or SMTP fallback');
                    fixture(); failedSendStatus = status; await rejected(() => sendAdminPasswordResetMail('admin@example.invalid', resetLink));
                    assert.equal(calls.length, 2, 'send failures never retry or switch providers');
                }
                fixture(); badJson = true; await rejected(() => sendAdminInvitationMail('admin@example.invalid', invitationLink));
                fixture(); networkFailure = true; await rejected(() => sendAdminPasswordChangedMail('admin@example.invalid'));
                fixture(); timeoutFailure = true; await rejected(() => sendAdminPasswordChangedMail('admin@example.invalid'));
                fixture(); redirectFailure = true; await rejected(() => sendAdminPasswordChangedMail('admin@example.invalid'));
                fixture(); missingId = true; await rejected(() => sendAdminPasswordChangedMail('admin@example.invalid'));
                assert.equal(calls.length, 2);
                assert.ok(logs.every(log => log.mock.calls.length === 0));
            } finally { logs.forEach(log => log.mock.restore()); }
        });
        await t.test('legacy central-mail exports retain templates and reply-to using either provider', async () => {
            fixture(); env.ADMIN_EMAIL = 'inbox@example.invalid';
            const shabbat = { fullName: 'בדיקה', email: 'parent@example.invalid', phone: '0500000000', adults: '2' };
            const rebbe = { fullName: 'בדיקה', email: 'writer@example.invalid', letter: 'תוכן בדיקה', occasion: 'general' };
            await sendShabbatRegistrationMail(shabbat); await sendRebbeLetterMail(rebbe);
            const apiPayloads = calls.map(call => JSON.parse(String(call.init.body)));
            assert.deepEqual(apiPayloads.map(payload => payload.reply_to), [shabbat.email, rebbe.email]);
            Object.assign(env, { MAIL_PROVIDER: 'smtp', SMTP_HOST: 'mock.invalid', SMTP_PORT: 465, SMTP_SECURE: true, SMTP_USER: 'smtp@example.invalid', SMTP_PASS: 'mock-only' });
            calls.length = 0;
            await sendShabbatRegistrationMail(shabbat); await sendRebbeLetterMail(rebbe);
            assert.equal(calls.length, 0);
            assert.deepEqual(smtpMessages.map(message => message.text), apiPayloads.map(payload => payload.text));
            assert.deepEqual(smtpMessages.map(message => message.subject), apiPayloads.map(payload => payload.subject));
            assert.deepEqual(smtpMessages.map(message => message.replyTo), [shabbat.email, rebbe.email]);
        });
        await t.test('SMTP authentication mail remains compatible and SMTP failures expose no raw errors', async () => {
            fixture(); Object.assign(env, { MAIL_PROVIDER: 'smtp', SMTP_HOST: 'mock.invalid', SMTP_PORT: 465, SMTP_SECURE: true, SMTP_USER: 'smtp@example.invalid', SMTP_PASS: 'mock-only' });
            await sendAdminPasswordResetMail('admin@example.invalid', resetLink);
            assert.equal(calls.length, 0); assert.ok(String(smtpMessages[0].text).includes(resetLink));
            smtpFails = true; await rejected(() => sendAdminInvitationMail('admin@example.invalid', invitationLink));
        });
    } finally { Object.assign(env, original); fetchMock.mock.restore(); smtp.mock.restore(); }
});
