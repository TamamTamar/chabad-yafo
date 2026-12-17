export interface RegistrationHours { day: number; open: string | null; close: string | null }
export interface RegistrationSettings {
    offerId: string; revision: number; monthlyPrice: number; showPrice: boolean;
    ageMinMonths: number; ageMaxMonths: number;
    licenseStatus: "licensed" | "pending" | "unlicensed";
    exactOpeningDate?: string | null; address: string; weeklyHours: RegistrationHours[]; expectedOpeningMonth: string;
    registrationOpen: boolean; whatsappE164: string; openingCycleId: string; schoolYear: string;
    financialTerms: {
        contractEndDate?: string; includesEnrichmentFee: boolean; depositAmount: number; depositCreditedToFirstMonth: boolean;
        partialOpeningMonthPolicy: "prorated"; prorationFormula: null; billingMonths: number | null;
        priceLocksAt: "onboardingCreation"; existingCasesPolicy: "preserve";
    };
}
export interface RegistrationSettingsResult { initialized: boolean; settings: RegistrationSettings; infantOnboardingEnabled?: boolean }
export type RegistrationSettingsChanges = Partial<Omit<RegistrationSettings, "revision" | "financialTerms">> & { financialTerms?: Partial<RegistrationSettings["financialTerms"]> };

export type PublicDaycareSettings =
    | { initialized: false; registrationOpen: true }
    | ({ initialized: true; monthlyPrice?: number } & Pick<RegistrationSettings,
        'offerId' | 'showPrice' | 'ageMinMonths' | 'ageMaxMonths' | 'licenseStatus' |
        'address' | 'weeklyHours' | 'expectedOpeningMonth' | 'registrationOpen' | 'whatsappE164'>);
export type InitializedPublicDaycareSettings = Extract<PublicDaycareSettings, { initialized: true }>;
