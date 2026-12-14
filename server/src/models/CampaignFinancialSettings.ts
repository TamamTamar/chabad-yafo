import mongoose from 'mongoose';
const money = {type: Number, min: 1, max: 100000, validate: (value: number) => Number.isSafeInteger(Math.round(value * 100)) && Math.abs(value * 100 - Math.round(value * 100)) < 0.000001};
const count = {type: Number, min: 0, max: 1000000, validate: Number.isSafeInteger};
const optionSchema = new mongoose.Schema({optionId: {type: String, required: true}, amount: {...money, required: true}, enabled: {type: Boolean, required: true}, totalSlots: count}, {_id: false});
const candleSchema = new mongoose.Schema({id: {type: String, required: true}, startsAt: {type: Date, required: true}, candleNumber: {type: Number, min: 1, max: 8, validate: Number.isInteger}, enabled: {type: Boolean, required: true}}, {_id: false});
const activitySchema = new mongoose.Schema({
    activityId: {type: String, required: true}, kind: {type: String, enum: ['options', 'units'], required: true}, enabled: {type: Boolean, required: true},
    fundraisingGoal: {type: Number, min: 0, validate: Number.isFinite}, plannedQuantity: count, totalSlots: count,
    initialOptionId: String, customAmount: {type: new mongoose.Schema({enabled: {type: Boolean, required: true}, min: {...money, required: true}}, {_id: false}), default: undefined},
    options: {type: [optionSchema], default: undefined},
    unitPrice: money, minQuantity: count, initialQuantity: count, quantityStep: count, quickQuantities: {type: [Number], default: undefined},
    locations: {type: [new mongoose.Schema({locationId: {type: String, required: true}, candles: [candleSchema]}, {_id: false})], default: undefined},
}, {_id: false});
const schema = new mongoose.Schema({
    _id: {type: String, required: true}, version: {type: Number, required: true}, revision: {...count, required: true},
    fundraisingGoal: {type: Number, min: 0, validate: Number.isFinite}, activities: {type: [activitySchema], required: true},
}, {timestamps: true});
export const CampaignFinancialSettings = mongoose.model('CampaignFinancialSettings', schema);
