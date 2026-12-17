import type { RegistrationHours } from './daycareRegistrationSettings';
export type InfantJoinMode = 'beforeOpening' | 'activeGroup';
export interface InfantTermsSnapshot {
    agreementDraft?: import('./daycareAgreement').IDaycareStructuredDocument;
    version: 'infant-v1'; offerId: string; settingsRevision: number; capturedAt: string;
    joinMode: InfantJoinMode; entryDate: string | null; openingDate: string | null;
    expectedOpeningMonth: string; contractEndDate: string; monthlyPrice: number;
    includesEnrichmentFee: boolean; depositAmount: number; depositCreditedToFirstMonth: true;
    proration: 'calendarDaysInclusive'; address: string; weeklyHours: RegistrationHours[];
}
export interface InfantBillingMonth {
    month: string; calendarDays: number; billableDays: number; tuition: number;
    depositCredit: number; balance: number;
}
