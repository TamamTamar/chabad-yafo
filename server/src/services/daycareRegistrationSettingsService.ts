import { DaycareFinanceSettings } from "../models/DaycareFinanceSettings";
import { defaultFinanceSettings } from "../routes/admin/daycareDefaults";
import type { RegistrationSettings } from "../types/daycareRegistrationSettings";

import { DEFAULT_REGISTRATION_SETTINGS, RegistrationSettingsError, parseRegistrationSettingsPatch, validateRegistrationSettings } from "./daycareRegistrationSettingsValidation";
export { DEFAULT_REGISTRATION_SETTINGS, RegistrationSettingsError, parseRegistrationSettingsPatch, validateRegistrationSettings } from "./daycareRegistrationSettingsValidation";
export const readRegistrationSettingsDocument = () => DaycareFinanceSettings.findOne().select("_id registration").lean();
export async function getRegistrationSettings() {
    const doc = await readRegistrationSettingsDocument();
    return { initialized: !!doc?.registration, settings: doc?.registration ?? structuredClone(DEFAULT_REGISTRATION_SETTINGS) };
}
export function toPublicRegistrationSettings(s: RegistrationSettings) {
    return { offerId: s.offerId, showPrice: s.showPrice, ...(s.showPrice ? { monthlyPrice: s.monthlyPrice } : {}),
        ageMinMonths: s.ageMinMonths, ageMaxMonths: s.ageMaxMonths, licenseStatus: s.licenseStatus,
        address: s.address, weeklyHours: s.weeklyHours.map(h => ({ day: h.day, open: h.open, close: h.close })),
        expectedOpeningMonth: s.expectedOpeningMonth, registrationOpen: s.registrationOpen, whatsappE164: s.whatsappE164 };
}
// Uses the existing _id index only. Concurrent initial saves in an empty DB target
// the same ID; a duplicate-key/CAS miss becomes 409 rather than a second singleton.
const FIRST_SETTINGS_ID = "6d616f6e7265677365747469";
export async function saveRegistrationSettings(body: unknown) {
    const { revision, changes } = parseRegistrationSettingsPatch(body);
    const doc = await readRegistrationSettingsDocument();
    const current = doc?.registration ?? structuredClone(DEFAULT_REGISTRATION_SETTINGS);
    if (revision !== current.revision) throw new RegistrationSettingsError("ההגדרות עודכנו בחלון אחר. טענו מחדש לפני שמירה.", 409);
    const next = validateRegistrationSettings({ ...current, ...changes, financialTerms: { ...current.financialTerms, ...changes.financialTerms }, revision: revision + 1 });
    const set: Record<string, unknown> = {};
    if (!doc?.registration) set.registration = next;
    else {
        for (const [key, value] of Object.entries(changes)) {
            if (key === "financialTerms") for (const [name, term] of Object.entries(value as object)) set[`registration.financialTerms.${name}`] = term;
            else set[`registration.${key}`] = value;
        }
        if (!Object.keys(set).length) throw new RegistrationSettingsError("לא נמצאו שינויים לשמירה.");
        set["registration.revision"] = next.revision;
    }
    try {
        const saved = await DaycareFinanceSettings.findOneAndUpdate(
            { _id: doc?._id ?? FIRST_SETTINGS_ID, ...(doc?.registration ? { "registration.revision": revision } : { registration: { $exists: false } }) },
            { $set: set, ...(!doc ? { $setOnInsert: structuredClone(defaultFinanceSettings) } : {}) },
            { new: true, upsert: !doc, runValidators: true, setDefaultsOnInsert: false }
        ).lean();
        if (!saved?.registration) throw new RegistrationSettingsError("ההגדרות השתנו. טענו מחדש ונסו שוב.", 409);
        return { initialized: true, settings: saved.registration };
    } catch (error) {
        if ((error as { code?: number }).code === 11000) throw new RegistrationSettingsError("ההגדרות אותחלו בחלון אחר. טענו מחדש.", 409);
        throw error;
    }
}
