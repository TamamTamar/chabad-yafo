import type { RegistrationSettings } from '../types/daycareRegistrationSettings';
import type { InfantJoinMode, InfantTermsSnapshot, InfantBillingMonth } from '../types/daycareInfantTerms';
import { DaycareOnboardingServiceError } from './daycareOnboarding/core';
export function validCalendarDate(value: unknown): value is string {
    return typeof value === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(value) &&
        !Number.isNaN(Date.parse(value + 'T00:00:00Z')) && new Date(value + 'T00:00:00Z').toISOString().slice(0,10) === value;
}
export function suggestInfantJoinMode(entryDate: string, openingDate?: string | null): InfantJoinMode | undefined {
    return validCalendarDate(entryDate) && validCalendarDate(openingDate) ? entryDate <= openingDate ? 'beforeOpening' : 'activeGroup' : undefined;
}
export function captureInfantTerms(settings: RegistrationSettings, input: { joinMode?: InfantJoinMode; entryDate?: string }, now = new Date()): InfantTermsSnapshot {
    if (!input.joinMode || !['beforeOpening','activeGroup'].includes(input.joinMode)) throw new DaycareOnboardingServiceError('יש לבחור סוג הצטרפות לקבוצת התינוקות.',400,'INFANT_JOIN_MODE_REQUIRED');
    if (input.entryDate !== undefined && !validCalendarDate(input.entryDate)) throw new DaycareOnboardingServiceError('תאריך הכניסה אינו תקין.',400,'INVALID_ENTRY_DATE');
    const terms: InfantTermsSnapshot = {
        version:'infant-v1',offerId:settings.offerId,settingsRevision:settings.revision,capturedAt:now.toISOString(),
        joinMode:input.joinMode,entryDate:input.entryDate ?? null,openingDate:settings.exactOpeningDate ?? null,
        expectedOpeningMonth:settings.expectedOpeningMonth,contractEndDate:settings.financialTerms.contractEndDate ?? '2027-08-31',
        monthlyPrice:settings.monthlyPrice,includesEnrichmentFee:settings.financialTerms.includesEnrichmentFee,
        depositAmount:input.joinMode === 'beforeOpening' ? settings.financialTerms.depositAmount : 0,
        depositCreditedToFirstMonth:true,proration:'calendarDaysInclusive',address:settings.address,weeklyHours:structuredClone(settings.weeklyHours),
    };
    if (terms.entryDate) buildInfantBillingPlan(terms);
    return terms;
}
export function buildInfantBillingPlan(terms: InfantTermsSnapshot): InfantBillingMonth[] {
    if (!terms.entryDate) return [];
    if (!validCalendarDate(terms.entryDate) || !validCalendarDate(terms.contractEndDate) || terms.entryDate > terms.contractEndDate) throw new DaycareOnboardingServiceError('תאריך הכניסה חייב להיות בתוך תקופת ההסכם.',400,'INVALID_ENTRY_DATE');
    const [year,month,day]=terms.entryDate.split('-').map(Number);
    const end=terms.contractEndDate.slice(0,7); const rows: InfantBillingMonth[]=[];
    for(let date=new Date(Date.UTC(year,month-1,1));date.toISOString().slice(0,7)<=end;date.setUTCMonth(date.getUTCMonth()+1)) {
        const key=date.toISOString().slice(0,7);const days=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
        const billableDays=rows.length===0 ? days-day+1 : days;
        // Round once to the payment currency's minor unit; never round the daily rate.
        const cents=Math.round(terms.monthlyPrice*100*billableDays/days);
        const depositCredit=rows.length===0 ? terms.depositAmount : 0;
        if (depositCredit*100>cents) throw new DaycareOnboardingServiceError('המקדמה גבוהה מהחיוב היחסי בחודש הראשון. נדרשת החלטה לפני יצירת התיק או גבייה.',409,'DEPOSIT_EXCEEDS_FIRST_MONTH');
        rows.push({month:key,calendarDays:days,billableDays,tuition:cents/100,depositCredit,balance:(cents-depositCredit*100)/100});
    }
    return rows;
}

// Separate the registration advance from tuition. The variable first month
// cannot be sent as a fixed-amount standing order for every remaining month.
export function buildInfantCollectionInstructions(terms: InfantTermsSnapshot) {
    const months=buildInfantBillingPlan(terms);
    return {
        deposit: terms.depositAmount ? { paymentType:'Ragil' as const, amount:terms.depositAmount, installments:1 } : null,
        firstMonth: months[0]?.balance ? { paymentType:'Ragil' as const, amount:months[0].balance, installments:1, month:months[0].month } : null,
        recurring: months.length>1 ? { paymentType:'HK' as const, amount:terms.monthlyPrice, installments:months.length-1, firstMonth:months[1].month, lastMonth:months[months.length-1].month } : null,
        requiresEntryDate: !terms.entryDate,
    };
}

export function effectiveInfantTerms(onboarding: { infantTerms?: InfantTermsSnapshot; infantEntryDate?: string }): InfantTermsSnapshot | undefined {
    if (!onboarding.infantTerms) return undefined;
    const resolved={ ...onboarding.infantTerms, entryDate: onboarding.infantTerms.entryDate ?? onboarding.infantEntryDate ?? null };
    if (!onboarding.infantTerms.entryDate && resolved.entryDate && resolved.agreementDraft) {
        resolved.agreementDraft=structuredClone(resolved.agreementDraft);
        resolved.agreementDraft.subtitle=resolved.agreementDraft.subtitle?.replace('(ייקבע בהמשך)',resolved.entryDate);
        const section=resolved.agreementDraft.sections.find(s=>s.id==='tuition-payment');
        if(section) for(const row of buildInfantBillingPlan(resolved)) section.blocks.push({id:'billing-'+row.month,type:'paragraph',text:`${row.month}: שכר לימוד ${row.tuition.toLocaleString('he-IL')} ₪; קיזוז מקדמה ${row.depositCredit.toLocaleString('he-IL')} ₪; יתרה לחודש ${row.balance.toLocaleString('he-IL')} ₪.`});
    }
    return resolved;
}
