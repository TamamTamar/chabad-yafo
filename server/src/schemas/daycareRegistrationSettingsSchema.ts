import { Schema } from "mongoose";
import type { RegistrationSettings } from "../types/daycareRegistrationSettings";
import { validateRegistrationSettings } from "../services/daycareRegistrationSettingsValidation";
const hours = new Schema({ day: Number, open: { type: String, default: null }, close: { type: String, default: null } }, { _id: false });
const terms = new Schema({ contractEndDate: String, includesEnrichmentFee: Boolean, depositAmount: Number, depositCreditedToFirstMonth: Boolean,
    partialOpeningMonthPolicy: String, prorationFormula: { type: Schema.Types.Mixed, default: null }, billingMonths: { type: Number, default: null }, priceLocksAt: String, existingCasesPolicy: String }, { _id: false });
export const registrationSettingsSchema = new Schema<RegistrationSettings>({
    exactOpeningDate: { type: String, required: false }, offerId: String, revision: Number, monthlyPrice: Number, showPrice: Boolean,
    ageMinMonths: Number, ageMaxMonths: Number, licenseStatus: String, address: String,
    weeklyHours: { type: [hours], default: undefined }, expectedOpeningMonth: String,
    registrationOpen: Boolean, whatsappE164: String, openingCycleId: String, schoolYear: String,
    financialTerms: { type: terms, required: true },
}, { _id: false, strict: "throw" });
registrationSettingsSchema.pre("validate", function () { validateRegistrationSettings(this.toObject() as RegistrationSettings); });
