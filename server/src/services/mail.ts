import nodemailer from "nodemailer";
import { env } from "../config/env";

const occasionLabels: Record<string, string> = {
    general: "כללי",
    gimmel_tammuz: "ג׳ תמוז",
    yud_shevat: "י׳ שבט",
};

const assertMailConfigured = (requireAdminRecipient = true) => {
    const missing: string[] = [];
    if (!env.SMTP_HOST) missing.push("SMTP_HOST");
    if (!env.SMTP_PORT) missing.push("SMTP_PORT");
    if (!env.SMTP_USER) missing.push("SMTP_USER");
    if (!env.SMTP_PASS) missing.push("SMTP_PASS");
    if (requireAdminRecipient && !env.ADMIN_EMAIL) missing.push("ADMIN_EMAIL");

    if (missing.length) {
        throw new Error(`SMTP is not configured. Missing: ${missing.join(", ")}`);
    }
};

const createTransporter = (requireAdminRecipient = true) => {
    assertMailConfigured(requireAdminRecipient);

    return nodemailer.createTransport({
        host: env.SMTP_HOST!,
        port: env.SMTP_PORT!,
        secure: env.SMTP_SECURE,
        auth: {
            user: env.SMTP_USER!,
            pass: env.SMTP_PASS!,
        },
        ...(!requireAdminRecipient ? {
            requireTLS: process.env.NODE_ENV === 'production' && !env.SMTP_SECURE,
            connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
        } : {}),
    });
};

type MailMessage = { to: string; subject: string; text: string; replyTo?: string };
const mailFailure = () => new Error('MAIL_DELIVERY_FAILED');
const resendOrigin = 'https://api.resend.com';

const resendRequest = async (path: string, init: RequestInit, signal: AbortSignal) => {
    const response = await fetch(`${resendOrigin}${path}`, {
        ...init, signal, redirect: 'error',
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    });
    // Provider errors may echo message text, reset links or credentials. Never
    // propagate their body, headers, stack/cause or raw network errors to callers.
    if (!response.ok) { await response.body?.cancel(); throw mailFailure(); }
    return await response.json() as Record<string, unknown>;
};

const sendMail = async (message: MailMessage, authentication = false) => {
    try {
        const provider = env.MAIL_PROVIDER;
        if (provider !== 'smtp' && provider !== 'resend') throw mailFailure();
        if (!authentication && !env.ADMIN_EMAIL) throw mailFailure();
        if (provider === 'smtp') {
            await createTransporter(!authentication).sendMail({
                ...message, from: `Chabad Yafo <${env.SMTP_USER!}>`,
            });
            return;
        }
        const from = env.MAIL_FROM?.trim();
        const mailbox = from?.match(/^(?:[^<>\r\n]+<([^<>\s,@]+@[^<>\s,@]+\.[^<>\s,@]+)>|([^<>\s,@]+@[^<>\s,@]+\.[^<>\s,@]+))$/);
        if (!env.RESEND_API_KEY?.trim() || !mailbox) throw mailFailure();
        const signal = AbortSignal.timeout(15000);
        if (authentication) {
            if (!env.RESEND_DOMAIN_ID || !/^[a-zA-Z0-9-]+$/.test(env.RESEND_DOMAIN_ID)) throw mailFailure();
            // Tracking is a domain setting, not a send-email option. Check on
            // every auth send (no stale cache); never modify provider settings.
            const domain = await resendRequest(`/domains/${env.RESEND_DOMAIN_ID}`, { method: 'GET' }, signal);
            const senderDomain = (mailbox[1] ?? mailbox[2]).split('@')[1].toLowerCase();
            if (domain.name !== senderDomain || domain.status !== 'verified' ||
                domain.open_tracking !== false || domain.click_tracking !== false) throw mailFailure();
        }
        const sent = await resendRequest('/emails', {
            method: 'POST',
            body: JSON.stringify({ from, to: [message.to], subject: message.subject, text: message.text,
                ...(message.replyTo ? { reply_to: message.replyTo } : {}) }),
        }, signal);
        if (typeof sent.id !== 'string' || !sent.id.trim()) throw mailFailure();
    } catch {
        // No raw error object escapes, including SMTP errors that can contain
        // the authentication exchange. No fallback/retry sends a second copy.
        throw mailFailure();
    }
};

export const sendAdminPasswordResetMail = async (email: string, resetUrl: string) => {
    await sendMail({
        to: email,
        subject: 'איפוס סיסמה למערכת הניהול — בית חב״ד יפו',
        text: `התקבלה בקשה לאיפוס סיסמת החשבון שלכם.\n\n${resetUrl}\n\nהקישור תקף ל־20 דקות ולשימוש אחד בלבד.\nאם לא ביקשתם איפוס סיסמה, אפשר להתעלם מההודעה. הסיסמה לא השתנתה.`,
    }, true);
};

export const sendAdminPasswordChangedMail = async (email: string) => {
    await sendMail({
        to: email,
        subject: 'סיסמת החשבון שונתה — בית חב״ד יפו',
        text: 'סיסמת החשבון שלכם במערכת הניהול של בית חב״ד יפו שונתה.\nכל ההתחברויות הקודמות וקישורי איפוס הסיסמה בוטלו.\nאם לא ביצעתם את הפעולה, פנו מיד למנהל האתר.',
    }, true);
};

export const sendAdminInvitationMail = async (email: string, invitationUrl: string) => {
    await sendMail({
        to: email,
        subject: 'הזמנה למערכת הניהול — בית חב״ד יפו',
        text: `הוזמנתם לחשבון אישי במערכת הניהול של בית חב״ד יפו.\nלבחירת סיסמה והפעלת החשבון:\n\n${invitationUrl}\n\nהקישור תקף ל־24 שעות ולשימוש אחד בלבד.\nאם לא ציפיתם להזמנה, אין צורך לפעול.`,
    }, true);
};

export const sendShabbatRegistrationMail = async (args: {
    fullName: string;
    phone: string;
    email: string;
    adults: string;
    children?: string;
    notes?: string;
}) => {
    const { fullName, phone, email, adults, children, notes } = args;

    const subject = `רישום חדש לסעודת שבת - ${fullName}`;

    const text =
        `📥 רישום חדש לסעודת שבת\n\n` +
        `שם מלא: ${fullName}\n` +
        `טלפון: ${phone}\n` +
        `אימייל: ${email}\n` +
        `מבוגרים: ${adults}\n` +
        `ילדים: ${children || "0"}\n` +
        `הערות: ${notes || "-"}\n`;

    await sendMail({
        to: env.ADMIN_EMAIL!,
        replyTo: email,
        subject,
        text,
    });
};

export const sendRebbeLetterMail = async (args: {
    fullName: string;
    motherName?: string;
    phone?: string;
    email?: string;
    letter: string;
    occasion: string;
    wantsUpdates?: boolean;
}) => {
    const {
        fullName,
        motherName,
        phone,
        email,
        letter,
        occasion,
        wantsUpdates,
    } = args;

    const subject = `מכתב חדש לרבי - ${fullName}`;

    const text =
        `✍️ מכתב חדש לרבי\n\n` +
        `סיבת כתיבה: ${occasionLabels[occasion] || "כללי"}\n` +
        `שם מלא: ${fullName}\n` +
        `שם האם: ${motherName || "-"}\n` +
        `טלפון: ${phone || "-"}\n` +
        `אימייל: ${email || "-"}\n` +
        `מעוניין/ת בעדכונים: ${wantsUpdates ? "כן" : "לא"}\n\n` +
        `תוכן המכתב:\n${letter || "-"}\n`;

    await sendMail({
        to: env.ADMIN_EMAIL!,
        replyTo: email || undefined,
        subject,
        text,
    });
};
