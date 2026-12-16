import type { PublicDaycareSettings, RegistrationHours } from '../types/daycareRegistrationSettings';

export function isPublicDaycareSettings(value: unknown): value is PublicDaycareSettings {
    if (!value || typeof value !== 'object') return false;
    const s = value as Record<string, unknown>;
    if (s.initialized === false) return s.registrationOpen === true;
    if (s.initialized !== true || typeof s.showPrice !== 'boolean' || typeof s.registrationOpen !== 'boolean' || typeof s.offerId !== 'string' || typeof s.address !== 'string' || typeof s.whatsappE164 !== 'string' || !/^\+[1-9]\d{7,14}$/.test(s.whatsappE164)) return false;
    if (!Number.isSafeInteger(s.ageMinMonths) || !Number.isSafeInteger(s.ageMaxMonths) || Number(s.ageMinMonths) < 0 || Number(s.ageMaxMonths) <= Number(s.ageMinMonths) || !['licensed','pending','unlicensed'].includes(String(s.licenseStatus))) return false;
    if (s.showPrice && (!Number.isSafeInteger(s.monthlyPrice) || Number(s.monthlyPrice) <= 0)) return false;
    if (typeof s.expectedOpeningMonth !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(s.expectedOpeningMonth) || !Array.isArray(s.weeklyHours) || s.weeklyHours.length !== 7) return false;
    const days = new Set<number>();
    for (const h of s.weeklyHours) {
        if (!h || typeof h !== 'object' || !Number.isInteger(h.day) || h.day < 0 || h.day > 6 || days.has(h.day)) return false;
        days.add(h.day);
        if (h.open === null && h.close === null) continue;
        if (typeof h.open !== 'string' || typeof h.close !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(h.open) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(h.close) || h.open >= h.close) return false;
    }
    return true;
}
const monthAge = (n: number) => n === 0 ? 'לידה' : n === 1 ? 'חודש' : n === 12 ? 'שנה' : n === 24 ? 'שנתיים' : `${n} חודשים`;
export const daycareAgeRange = (min: number, max: number) => `מגיל ${monthAge(min)} עד ${monthAge(max)}`;
export function daycareOpeningLabel(month: string) {
    const [year, m] = month.split('-').map(Number);
    return new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric', timeZone: 'Asia/Jerusalem' }).format(new Date(Date.UTC(year, m - 1, 1)));
}
export function daycareWhatsAppLink(phone: string) {
    return `https://wa.me/${phone.replace(/^\+/, '')}?text=${encodeURIComponent('שלום, אשמח לשמוע על קבוצת התינוקות במעון חב״ד יפו.')}`;
}
export function daycareHoursLines(hours: RegistrationHours[]) {
    const labels = ['א׳','ב׳','ג׳','ד׳','ה׳','שישי','שבת'];
    const ordered = [...hours].sort((a,b) => a.day - b.day);
    const groups: Array<{ first: number; last: number; open: string | null; close: string | null }> = [];
    for (const h of ordered) {
        if (h.day === 6 && h.open === null) continue;
        const previous = groups[groups.length - 1];
        // Friday always gets its own row, even when its times equal weekdays.
        if (h.day < 5 && previous && previous.last === h.day - 1 && previous.open === h.open && previous.close === h.close) previous.last = h.day;
        else groups.push({ first: h.day, last: h.day, open: h.open, close: h.close });
    }
    return groups.map(g => ({ label: g.first === g.last ? labels[g.first] : `${labels[g.first]}–${labels[g.last]}`, time: g.open === null ? 'סגור' : `${g.open}–${g.close}` }));
}
