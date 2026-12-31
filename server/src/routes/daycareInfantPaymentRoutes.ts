import { notificationFields } from '../services/adminNotifications/registry';
import { infantCollectionEnabled } from "../config/daycareInfantRelease";
import { DaycareChild } from '../models/DaycareChild';
import { DaycareFamily } from '../models/DaycareFamily';
import { DaycarePayment } from '../models/DaycarePayment';
import express, { Router } from 'express';
import { DaycareInfantPayment } from '../models/DaycareInfantPayment';
import { DaycareOnboarding } from '../models/DaycareOnboarding';
import { areDaycareDonationPaymentsEnabled } from '../config/daycareDonationSecurity';
import { getPublicOnboardingDocumentByToken } from '../services/daycareOnboarding/publicFlow';
import { DaycareOnboardingServiceError } from '../services/daycareOnboarding/core';
import { getInfantCollection, prepareInfantCollection } from '../services/daycareInfantCollection';
import { buildSignedDaycareCallbackUrl,isDaycareDonationCallbackConfigured,isTrustedNedarimCallbackRequest,isValidDaycareDonationIntentSignature } from '../services/daycareDonationCallbackSecurity';
import { resolveNedarimExternalTransactionId } from '../services/daycareDonationProvider';
import { setPublicOnboardingSecurityHeaders, publicOnboardingRateLimit } from '../middleware/publicOnboardingSecurity';
const router=Router();
const fail=(res:express.Response,e:unknown)=>res.status(e instanceof DaycareOnboardingServiceError?e.statusCode:503).json({success:false,code:e instanceof DaycareOnboardingServiceError?e.code:'INFANT_COLLECTION_UNAVAILABLE',message:e instanceof DaycareOnboardingServiceError?e.message:'לא ניתן להכין את התשלום כרגע.'});
router.get('/onboarding/:token/infant-collection',setPublicOnboardingSecurityHeaders,publicOnboardingRateLimit,async(req,res)=>{
 try{const onboarding=await getPublicOnboardingDocumentByToken(req.params.token,new Date());const {records,...state}=await getInfantCollection(onboarding);return res.json({success:true,data:{...state,collectionEnabled:infantCollectionEnabled() && areDaycareDonationPaymentsEnabled() && isDaycareDonationCallbackConfigured(),records:records.map(r=>({purpose:r.purpose,status:r.status,amount:r.amount,installments:r.installments}))}})}catch(e){return fail(res,e)}
});
router.post('/onboarding/:token/infant-intents',setPublicOnboardingSecurityHeaders,publicOnboardingRateLimit,async(req,res)=>{
 try{
  if(!infantCollectionEnabled())return res.status(409).json({success:false,code:"INFANT_COLLECTION_NOT_AVAILABLE",message:"גביית מסלול התינוקות ממתינה לאישור."});
  if(!areDaycareDonationPaymentsEnabled())return res.status(503).json({success:false,message:'שירות התשלום אינו זמין כרגע.'});
  if(!isDaycareDonationCallbackConfigured())return res.status(503).json({success:false,message:'כתובת אישור התשלום טרם הוגדרה.'});
  const onboarding=await getPublicOnboardingDocumentByToken(req.params.token,new Date());
  const [child,family]=await Promise.all([onboarding.childId?DaycareChild.findById(onboarding.childId).select('firstName lastName').lean():null,onboarding.familyId?DaycareFamily.findById(onboarding.familyId).select('guardians').lean():null]);
  if((onboarding.childId&&!child)||(onboarding.familyId&&!family))return res.status(409).json({success:false,message:'פרטי המשפחה אינם זמינים.'});
  const payer=family?.guardians?.[0];
  const payment=await prepareInfantCollection(onboarding);
  const {callbackUrl,signature}=buildSignedDaycareCallbackUrl(req,payment.publicId,'daycare-payments/infant-callback');
  return res.status(201).json({success:true,data:{intentId:payment.publicId,amount:payment.amount,installments:payment.installments,paymentType:payment.paymentType,purpose:payment.purpose,startFrom:payment.startFrom,day:payment.paymentType==='HK'?7:undefined,childName:child?`${child.firstName} ${child.lastName}`.trim():'הרישום האישי',payer:{name:payer?.fullName??onboarding.temporaryParentName??'',phone:payer?.phone??onboarding.temporaryParentPhone??'',email:payer?.email??''},callbackUrl,param1:payment.publicId,param2:signature}});
 }catch(e){return fail(res,e)}
});
router.post('/infant-callback/:intent/:signature',express.urlencoded({extended:false}),async(req,res)=>{
 try{
  if(!isTrustedNedarimCallbackRequest(req))return res.status(403).send('FORBIDDEN');
  if(!isValidDaycareDonationIntentSignature(req.params.intent,req.params.signature))return res.status(403).send('INVALID_SIGNATURE');
  const payment=await DaycareInfantPayment.findOne({publicId:req.params.intent});if(!payment)return res.status(404).send('NOT_FOUND');
  if(String(req.body?.Status).toUpperCase()!=='OK')return res.status(409).send('PAYMENT_NOT_CONFIRMED');
  if(req.body?.Currency !== undefined && String(req.body.Currency)!=='1')return res.status(409).send('CURRENCY_MISMATCH');
  if(payment.paymentType==='HK' && req.body?.Tashloumim !== undefined && Number(req.body.Tashloumim)!==payment.installments)return res.status(409).send('INSTALLMENTS_MISMATCH');
  const amount=Number(String(req.body?.Amount??'').replace(/,/g,''));if(!Number.isFinite(amount)||Math.round(amount*100)!==Math.round(payment.amount*100))return res.status(409).send('AMOUNT_MISMATCH');
  const transaction=resolveNedarimExternalTransactionId({body:req.body,paymentType:payment.paymentType,intentPublicId:payment.publicId});if(!transaction)return res.status(409).send('TRANSACTION_ID_MISSING');
  if(await DaycarePayment.exists({externalTransactionId:transaction}))return res.status(409).send('TRANSACTION_CONFLICT');
  const onboarding=await DaycareOnboarding.findById(payment.onboardingId);if(!onboarding?.infantTerms)return res.status(409).send('CASE_CHANGED');
  if(payment.status!=='confirmed')await DaycareInfantPayment.updateOne({_id:payment._id,status:'created'},{$set:{status:'confirmed',externalTransactionId:transaction,confirmedAt:new Date(),...notificationFields('infant',String(payment._id),String(payment.onboardingId))}});
  const state=await getInfantCollection(onboarding);
  if(state.ready)await DaycareOnboarding.updateOne({_id:onboarding._id,infantTerms:{$exists:true}},{$set:{'steps.$[fee].status':'pendingReview','steps.$[fee].source':'online','steps.$[fee].updatedAt':new Date(),'steps.$[fee].updatedBy':'nedarim',...(payment.paymentType==='HK'?{standingOrderStatus:'active',standingOrderEstablishedAt:new Date(),standingOrderTransactionId:transaction}:{})}},{arrayFilters:[{'fee.key':'registrationFeeReceived'}]});
  return res.send('OK');
 }catch(error){return res.status((error as {code?:number}).code===11000?409:500).send((error as {code?:number}).code===11000?'TRANSACTION_CONFLICT':'RETRY')}
});
export default router;
