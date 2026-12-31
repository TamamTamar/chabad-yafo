import { attachNotificationSchema } from '../services/adminNotifications/registry';
import mongoose, { Schema, Types } from 'mongoose';
export interface InfantPaymentRecord {
    onboardingId:Types.ObjectId; purpose:'deposit'|'firstMonth'|'recurring'; publicId:string;
    amount:number; installments:number; paymentType:'Ragil'|'HK'; startFrom?:string;
    status:'created'|'confirmed'|'failed'; externalTransactionId?:string; confirmedAt?:Date;
    createdAt:Date; expiresAt:Date;
}
const schema=new Schema<InfantPaymentRecord>({
    onboardingId:{type:Schema.Types.ObjectId,required:true,immutable:true},
    purpose:{type:String,enum:['deposit','firstMonth','recurring'],required:true,immutable:true},
    publicId:{type:String,required:true,immutable:true},amount:{type:Number,min:0.01,required:true,immutable:true},
    installments:{type:Number,min:1,max:120,required:true,immutable:true},paymentType:{type:String,enum:['Ragil','HK'],required:true,immutable:true},
    startFrom:{type:String,immutable:true},status:{type:String,enum:['created','confirmed','failed'],default:'created',required:true},
    externalTransactionId:String,confirmedAt:Date,createdAt:{type:Date,required:true},expiresAt:{type:Date,required:true},
},{strict:'throw',autoCreate:false,autoIndex:false});
// A purpose is a one-time logical operation, including after retries/expiry.
// An expired intent is reconciled, never silently charged again under a new id.
schema.index({onboardingId:1,purpose:1},{unique:true});
schema.index({publicId:1},{unique:true});
schema.index({externalTransactionId:1},{unique:true,partialFilterExpression:{externalTransactionId:{$type:'string'}}});
attachNotificationSchema(schema, false);
export const DaycareInfantPayment=mongoose.model<InfantPaymentRecord>('DaycareInfantPayment',schema);
