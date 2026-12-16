import type { RegistrationSettings, RegistrationSettingsChanges } from "../../../../types/daycareRegistrationSettings";
export function settingsChanges(saved: RegistrationSettings, draft: RegistrationSettings): RegistrationSettingsChanges {
    const changes = Object.fromEntries(Object.entries(draft).filter(([key, value]) => key !== 'revision' && key !== 'financialTerms' && JSON.stringify(value) !== JSON.stringify(saved[key as keyof RegistrationSettings]))) as RegistrationSettingsChanges;
    const terms = Object.fromEntries(Object.entries(draft.financialTerms).filter(([key, value]) => value !== saved.financialTerms[key as keyof RegistrationSettings['financialTerms']]));
    if (Object.keys(terms).length) changes.financialTerms = terms;
    return changes;
}
export function validateRegistrationDraft(s: RegistrationSettings): string {
    const validDate = (v: string) => /^20\d{2}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v+'T00:00:00Z')) && new Date(v+'T00:00:00Z').toISOString().slice(0,10) === v;
    if (s.exactOpeningDate != null && !validDate(s.exactOpeningDate)) return 'תאריך פתיחה מדויק אינו תקין.';
    if (s.financialTerms.contractEndDate !== undefined && (!validDate(s.financialTerms.contractEndDate) || !s.financialTerms.contractEndDate.endsWith('-08-31'))) return 'סיום תקופת ההסכם חייב להיות 31 באוגוסט.';
    const integer = (n: number, min: number, max: number) => Number.isSafeInteger(n) && n >= min && n <= max;
    if (!integer(s.monthlyPrice, 1, 1000000) || !integer(s.financialTerms.depositAmount, 0, 1000000) || (s.financialTerms.depositCreditedToFirstMonth && s.financialTerms.depositAmount > s.monthlyPrice)) return 'בדקו את המחיר ואת סכום המקדמה.';
    if (!integer(s.ageMinMonths, 0, 120) || !integer(s.ageMaxMonths, 1, 120) || s.ageMinMonths >= s.ageMaxMonths) return 'טווח הגילאים אינו תקין.';
    if (s.address.trim() !== s.address || s.address.length < 2 || s.address.length > 300 || !/^\+[1-9]\d{7,14}$/.test(s.whatsappE164)) return 'בדקו כתובת ומספר וואטסאפ בינלאומי, לדוגמה ‎+972537700339.';
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(s.expectedOpeningMonth) || !/^[a-zA-Z0-9_-]{1,80}$/.test(s.offerId) || !/^[a-zA-Z0-9_-]{1,60}$/.test(s.openingCycleId) || !/^20\d{2}-20\d{2}$/.test(s.schoolYear) || Number(s.schoolYear.slice(5)) !== Number(s.schoolYear.slice(0,4)) + 1) return 'בדקו מועד פתיחה, מזהי הצעה ומחזור ושנת לימודים.';
    if (s.financialTerms.billingMonths !== null && !integer(s.financialTerms.billingMonths, 1, 120)) return 'השאירו את מספר חודשי החיוב ריק או הזינו מספר שלם וחיובי.';
    if (!s.weeklyHours.some(h => h.open !== null) || s.weeklyHours.some(h => (h.open !== null || h.close !== null) && (!h.open || !h.close || !/^([01]\d|2[0-3]):[0-5]\d$/.test(h.open) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(h.close) || h.open >= h.close))) return 'בדקו את שעות הפתיחה והסיום בימים הפעילים.';
    return '';
}
