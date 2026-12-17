import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_REGISTRATION_SETTINGS, parseRegistrationSettingsPatch, validateRegistrationSettings } from '../services/daycareRegistrationSettingsValidation';
import { captureInfantTerms, buildInfantBillingPlan, suggestInfantJoinMode, validCalendarDate, buildInfantCollectionInstructions } from '../services/daycareInfantTerms';
import { buildInfantAgreementDraft } from '../services/daycareInfantAgreement';
import { parseCreateOnboardingFromInquiry } from '../schemas/daycareOnboardingValidation';
import { DaycareOnboarding } from '../models/DaycareOnboarding';
import { DAYCARE_AGREEMENT_DRAFT_2026 } from '../config/daycareAgreementDraft2026';
const settings=()=>structuredClone(DEFAULT_REGISTRATION_SETTINGS);
test('exact opening date is optional, date-only, and absent dates do not invent a first day',()=>{
 const s=settings();assert.doesNotThrow(()=>validateRegistrationSettings(s));assert.equal(s.exactOpeningDate,null);
 for(const date of ['2027-02-29','2027-04-31','2027-1-01','not-a-date'])assert.throws(()=>validateRegistrationSettings({...s,exactOpeningDate:date}));
 assert.doesNotThrow(()=>validateRegistrationSettings({...s,exactOpeningDate:'2027-01-18'}));
 assert.equal(suggestInfantJoinMode('2027-01-19',null),undefined);
 assert.equal(suggestInfantJoinMode('2027-01-17','2027-01-18'),'beforeOpening');
 assert.equal(suggestInfantJoinMode('2027-01-18','2027-01-18'),'beforeOpening');
 assert.equal(suggestInfantJoinMode('2027-01-19','2027-01-18'),'activeGroup');
 assert.doesNotThrow(()=>parseRegistrationSettingsPatch({revision:0,changes:{exactOpeningDate:null}}));
});
test('explicit admin override determines the deposit and terms survive all subsequent settings changes',()=>{
 const s=settings();s.exactOpeningDate='2027-01-18';const before=structuredClone(s);
 const terms=captureInfantTerms(s,{joinMode:'beforeOpening',entryDate:'2027-02-01'});
 assert.equal(terms.depositAmount,500);assert.equal(terms.monthlyPrice,4200);
 const saved=structuredClone(terms);s.monthlyPrice=9000;s.financialTerms.depositAmount=800;s.exactOpeningDate='2027-03-01';s.weeklyHours[0].open='09:00';
 assert.deepEqual(terms,saved);assert.equal(terms.weeklyHours[0].open,before.weeklyHours[0].open);
 assert.equal(captureInfantTerms(s,{joinMode:'activeGroup',entryDate:'2027-01-01'}).depositAmount,0);
 assert.throws(()=>captureInfantTerms(s,{}),/סוג הצטרפות/);
 assert.equal((DaycareOnboarding.schema.path('infantTerms') as unknown as {options:{immutable:boolean}}).options.immutable,true);
});
test('calendar proration includes entry day, deducts the deposit once, ends in August, and has no annual total',()=>{
 const first=captureInfantTerms(settings(),{joinMode:'beforeOpening',entryDate:'2027-01-16'});
 const plan=buildInfantBillingPlan(first);assert.equal(plan.length,8);
 assert.deepEqual(plan[0],{month:'2027-01',calendarDays:31,billableDays:16,tuition:2167.74,depositCredit:500,balance:1667.74});
 assert.ok(plan.slice(1).every(r=>r.tuition===4200&&r.balance===4200&&r.depositCredit===0));assert.equal(plan.at(-1)?.month,'2027-08');
 assert.equal(plan[0].depositCredit+plan[0].balance,plan[0].tuition);assert.equal('annualTotal' in first,false);
 const active=buildInfantBillingPlan(captureInfantTerms(settings(),{joinMode:'activeGroup',entryDate:'2027-04-30'}));assert.equal(active[0].balance,140);assert.equal(active.length,5);
 assert.equal(buildInfantBillingPlan(captureInfantTerms(settings(),{joinMode:'activeGroup',entryDate:'2027-08-31'}))[0].balance,135.48);
 assert.deepEqual(buildInfantBillingPlan(captureInfantTerms(settings(),{joinMode:'beforeOpening'})),[]);
});
test('excess deposits stop for a decision, rather than silently carrying credit or charging a negative amount',()=>{
 assert.throws(()=>captureInfantTerms(settings(),{joinMode:'beforeOpening',entryDate:'2027-04-30'}),e=>(e as {code?:string}).code==='DEPOSIT_EXCEEDS_FIRST_MONTH');
 for(const date of ['2027-02-29','2027-09-01'])assert.throws(()=>captureInfantTerms(settings(),{joinMode:'activeGroup',entryDate:date}));
 assert.equal(validCalendarDate('2028-02-29'),true);
});
test('creation payload accepts only entry date and explicit joining mode, never parent-supplied financial terms',()=>{
 assert.equal(parseCreateOnboardingFromInquiry({schoolYear:'2026-2027',joinMode:'activeGroup',entryDate:'2027-04-30'}).success,true);
 for(const patch of [{joinMode:'automatic'},{entryDate:'2027-02-29'},{monthlyPrice:1},{depositAmount:0},{infantTerms:{monthlyPrice:1}}])assert.equal(parseCreateOnboardingFromInquiry({schoolYear:'2026-2027',...patch}).success,false);
 assert.equal(parseCreateOnboardingFromInquiry({schoolYear:'2026-2027'}).success,true,'legacy payload remains supported');
});
test('infant agreement is a separate draft from snapshotted terms; old template is unchanged',()=>{
 const original=JSON.stringify(DAYCARE_AGREEMENT_DRAFT_2026);
 const t=captureInfantTerms(settings(),{joinMode:'activeGroup',entryDate:'2027-04-30'});const draft=buildInfantAgreementDraft(t);const text=JSON.stringify(draft);
 assert.match(text,/4,200/);assert.match(text,/2027-08-31/);assert.match(text,/ללא מקדמת הרשמה/);assert.match(text,/כולל יום הכניסה/);assert.doesNotMatch(text,/66,000|5,500|חודש ספטמבר|לאחר יום 15|12 תשלומים חודשיים שווים/);
 assert.equal(JSON.stringify(DAYCARE_AGREEMENT_DRAFT_2026),original);
});

test('collection separates the deposit, first-month remainder and the remaining full months',()=>{
 const terms=captureInfantTerms(settings(),{joinMode:'beforeOpening',entryDate:'2027-01-16'});
 const plan=buildInfantCollectionInstructions(terms);
 assert.equal(plan.deposit?.amount,500);assert.equal(plan.firstMonth?.amount,1667.74);
 assert.deepEqual(plan.recurring,{paymentType:'HK',amount:4200,installments:7,firstMonth:'2027-02',lastMonth:'2027-08'});
 const last=buildInfantCollectionInstructions(captureInfantTerms(settings(),{joinMode:'activeGroup',entryDate:'2027-08-31'}));
 assert.equal(last.recurring,null);assert.equal(last.deposit,null);assert.equal(last.firstMonth?.amount,135.48);
});
