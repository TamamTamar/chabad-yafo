import type { RegistrationSettings, RegistrationSettingsChanges } from "../types/daycareRegistrationSettings";
export const DEFAULT_REGISTRATION_SETTINGS: RegistrationSettings = {
    exactOpeningDate: null, offerId: "infants-2027-01", revision: 0, monthlyPrice: 4200, showPrice: true,
    ageMinMonths: 3, ageMaxMonths: 12, licenseStatus: "licensed",
    address: "רחוב יוסי בן יוסי 1, צפון יפו",
    weeklyHours: Array.from({ length: 7 }, (_, day) => ({ day, open: day < 6 ? "07:30" : null, close: day < 5 ? "16:00" : day === 5 ? "11:45" : null })),
    expectedOpeningMonth: "2027-01", registrationOpen: true, whatsappE164: "+972537700339",
    openingCycleId: "2027-01", schoolYear: "2026-2027",
    financialTerms: { contractEndDate: "2027-08-31", includesEnrichmentFee: true, depositAmount: 500, depositCreditedToFirstMonth: true,
        partialOpeningMonthPolicy: "prorated", prorationFormula: null, billingMonths: null,
        priceLocksAt: "onboardingCreation", existingCasesPolicy: "preserve" },
};
export class RegistrationSettingsError extends Error {
    constructor(message: string, public status = 400) { super(message); }
}
const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const fail = () => { throw new RegistrationSettingsError("הגדרות לא תקינות. בדקו את הערכים ונסו שוב."); };
const known = (x: Record<string, unknown>, keys: string[]) => { if (Object.keys(x).some(k => !keys.includes(k))) fail(); };
export function validateRegistrationSettings(s: RegistrationSettings) {
    const text = (v: unknown, min: number, max: number) => typeof v === "string" && v.trim() === v && v.length >= min && v.length <= max;
    const num = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
    if (!text(s.offerId, 1, 80) || !/^[a-zA-Z0-9_-]+$/.test(s.offerId) || !num(s.revision, 0, Number.MAX_SAFE_INTEGER - 1) || !num(s.monthlyPrice, 1, 1000000) || typeof s.showPrice !== "boolean" || typeof s.registrationOpen !== "boolean") fail();
    if (!num(s.ageMinMonths, 0, 120) || !num(s.ageMaxMonths, 1, 120) || s.ageMinMonths >= s.ageMaxMonths || !["licensed", "pending", "unlicensed"].includes(s.licenseStatus)) fail();
    if (!text(s.address, 2, 300) || typeof s.expectedOpeningMonth !== "string" || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(s.expectedOpeningMonth) || !/^\+[1-9]\d{7,14}$/.test(s.whatsappE164) || !text(s.openingCycleId, 1, 60) || !/^[a-zA-Z0-9_-]+$/.test(s.openingCycleId)) fail();
    if (typeof s.schoolYear !== "string" || !/^20\d{2}-20\d{2}$/.test(s.schoolYear) || Number(s.schoolYear.slice(5)) !== Number(s.schoolYear.slice(0, 4)) + 1) fail();
    if (!Array.isArray(s.weeklyHours) || s.weeklyHours.length !== 7 || new Set(s.weeklyHours.map(h => h?.day)).size !== 7) fail();
    let active = false;
    for (const h of s.weeklyHours) {
        if (!object(h)) fail(); known(h as unknown as Record<string, unknown>, ["day", "open", "close"]);
        if (!num(h.day, 0, 6)) fail();
        if (h.open === null && h.close === null) continue;
        if (typeof h.open !== "string" || typeof h.close !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(h.open) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(h.close) || h.open >= h.close) fail();
        active = true;
    }
    if (!active) fail();
    const validDate = (v: unknown) => typeof v === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v+'T00:00:00Z')) && new Date(v+'T00:00:00Z').toISOString().slice(0,10) === v;
    if (s.exactOpeningDate != null && !validDate(s.exactOpeningDate)) fail();
    const f = s.financialTerms;
    if (!object(f)) fail();
    if (f.contractEndDate !== undefined && (!validDate(f.contractEndDate) || !f.contractEndDate.endsWith('-08-31'))) fail();
    known(f, Object.keys(DEFAULT_REGISTRATION_SETTINGS.financialTerms));
    if (typeof f.includesEnrichmentFee !== "boolean" || typeof f.depositCreditedToFirstMonth !== "boolean" || !num(f.depositAmount, 0, 1000000) || (f.depositCreditedToFirstMonth && f.depositAmount > s.monthlyPrice) || f.partialOpeningMonthPolicy !== "prorated" || f.prorationFormula !== null || f.priceLocksAt !== "onboardingCreation" || f.existingCasesPolicy !== "preserve" || (f.billingMonths !== null && !num(f.billingMonths, 1, 120))) fail();
    return s;
}
export function parseRegistrationSettingsPatch(body: unknown) {
    if (!object(body)) return fail(); known(body, ["revision", "changes"]);
    if (!Number.isSafeInteger(body.revision) || Number(body.revision) < 0 || !object(body.changes)) return fail();
    known(body.changes, Object.keys(DEFAULT_REGISTRATION_SETTINGS).filter(k => k !== "revision"));
    if ("financialTerms" in body.changes) { if (!object(body.changes.financialTerms)) return fail(); known(body.changes.financialTerms, Object.keys(DEFAULT_REGISTRATION_SETTINGS.financialTerms)); }
    return { revision: body.revision as number, changes: body.changes as RegistrationSettingsChanges };
}
