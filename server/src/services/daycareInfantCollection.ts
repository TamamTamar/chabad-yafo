import { infantCollectionEnabled } from "../config/daycareInfantRelease";
import { randomUUID } from 'node:crypto';
import { DaycareInfantPayment } from '../models/DaycareInfantPayment';
import type { IDaycareOnboarding } from '../types/daycareOnboarding';
import { buildInfantBillingPlan, buildInfantCollectionInstructions, effectiveInfantTerms } from './daycareInfantTerms';
import { DaycareOnboardingServiceError } from './daycareOnboarding/core';
import type { Types } from 'mongoose';
export async function getInfantCollection(onboarding:IDaycareOnboarding & {_id:Types.ObjectId}) {
    if(!onboarding.infantTerms)throw new DaycareOnboardingServiceError('התיק אינו במסלול התינוקות.',404,'INFANT_CASE_NOT_FOUND');
    const instructions=buildInfantCollectionInstructions(effectiveInfantTerms(onboarding)!);
    const records=await DaycareInfantPayment.find({onboardingId:onboarding._id}).lean();
    const confirmed=new Set(records.filter(r=>r.status==='confirmed').map(r=>r.purpose));
    const required=(['deposit','firstMonth','recurring'] as const).filter(p=>instructions[p]!==null);
    const next=required.find(p=>!confirmed.has(p));
    return {instructions,confirmed:[...confirmed],next,ready:!instructions.requiresEntryDate&&!next,records};
}
export async function prepareInfantCollection(onboarding:IDaycareOnboarding & {_id:Types.ObjectId},now=new Date()) {
    if (!infantCollectionEnabled()) throw new DaycareOnboardingServiceError("גביית מסלול התינוקות ממתינה לאישור.", 409, "INFANT_COLLECTION_NOT_AVAILABLE");
    const state=await getInfantCollection(onboarding);
    if(state.instructions.requiresEntryDate)throw new DaycareOnboardingServiceError('יש לקבוע תאריך כניסה בתיק לפני גבייה.',409,'INFANT_ENTRY_DATE_REQUIRED');
    if(!state.next)throw new DaycareOnboardingServiceError('כל פעולות הגבייה הנדרשות הושלמו.',409,'INFANT_COLLECTION_COMPLETE');
    const purpose=state.next;const instruction=state.instructions[purpose]!;
    if(purpose==='firstMonth' && now.toLocaleDateString('en-CA',{timeZone:'Asia/Jerusalem'}) < effectiveInfantTerms(onboarding)!.entryDate!)throw new DaycareOnboardingServiceError('חיוב חודש הכניסה יהיה זמין במועד הכניסה.',409,'INFANT_FIRST_MONTH_NOT_DUE');
    if(purpose==='recurring') {
        const nextMonth=buildInfantBillingPlan(effectiveInfantTerms(onboarding)!)[1].month;
        if(now.toLocaleDateString('en-CA',{timeZone:'Asia/Jerusalem'})>nextMonth+'-07')throw new DaycareOnboardingServiceError('מועד תחילת הסדרה חלף; יש לבדוק את החיובים מול הנהלת המעון לפני הקמה.',409,'INFANT_REQUIRES_RECONCILIATION');
    }
    const previous=state.records.find(r=>r.purpose===purpose);
    if(previous) {
        if(previous.status==='created'&&previous.expiresAt>now)return previous;
        throw new DaycareOnboardingServiceError('יש לבדוק את עסקת התשלום הקודמת לפני ניסיון נוסף.',409,'INFANT_REQUIRES_RECONCILIATION');
    }
    // Refuse to collect unless explicit maintenance created and verified the unique indexes.
    const indexes=await DaycareInfantPayment.collection.indexes().catch(()=>[]);
    if(!indexes.some(i=>i.unique&&Object.keys(i.key).length===2&&i.key.onboardingId===1&&i.key.purpose===1)||!indexes.some(i=>i.unique&&i.key.publicId===1)||!indexes.some(i=>i.unique&&i.key.externalTransactionId===1))throw new DaycareOnboardingServiceError('גביית התינוקות ממתינה להכנת תשתית הסליקה.',503,'INFANT_PAYMENT_INDEXES_REQUIRED');
    const startFrom=purpose==='recurring' ? state.instructions.recurring!.firstMonth+'-07' : undefined;
    try{return await DaycareInfantPayment.create({onboardingId:onboarding._id,purpose,publicId:randomUUID(),amount:instruction.amount,installments:instruction.installments,paymentType:instruction.paymentType,startFrom,status:'created',createdAt:now,expiresAt:new Date(now.getTime()+30*60*1000)})}
    catch(e){if((e as {code?:number}).code===11000)throw new DaycareOnboardingServiceError('פעולת תשלום כבר הוכנה בחלון אחר. יש לרענן את התיק.',409,'INFANT_PAYMENT_ALREADY_PREPARED');throw e}
}
