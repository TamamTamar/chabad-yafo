import { Schema } from "mongoose";
import { notificationEventSchema } from '../services/adminNotifications/registry';
import { validBirthDate } from "../services/daycareRegistrationValidation";

const mobilePhonePattern = /^05\d{8}$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const daycareRegistrationSchema = new Schema(
    {
        adminNotificationEvent: { type: notificationEventSchema, select: false },
        parentName: {
            type: String,
            required: true,
            trim: true,
            minlength: 2,
            maxlength: 120,
        },
        phone: {
            type: String,
            required: true,
            trim: true,
            validate: {
                validator: (value: string) => mobilePhonePattern.test(value),
                message: "מספר טלפון לא תקין",
            },
        },
        email: {
            type: String,
            trim: true,
            validate: {
                validator: (value?: string) => !value || emailPattern.test(value),
                message: "כתובת דוא״ל לא תקינה",
            },
        },
        childName: {
            type: String,
            trim: true,
            maxlength: 120,
            required: function (this: { openingCycle?: string }) { return Boolean(this.openingCycle); },
        },
        birthDate: {
            type: Date,
            required: function (this: { openingCycle?: string }) { return Boolean(this.openingCycle); },
            validate: {
                validator: (value?: Date) => !value || validBirthDate(value.toISOString().slice(0, 10)),
                message: "תאריך לידה לא תקין",
            },
        },
        openingCycle: { type: String, maxlength: 40 },
        childAge: {
            type: String,
            trim: true,
            maxlength: 80,
        },
        requiredHours: {
            type: String,
            enum: ["עד 15:30", "עד 16:00", "אחר"],
        },
        requiredHoursOther: {
            type: String,
            trim: true,
            maxlength: 80,
            validate: {
                validator: function (this: { requiredHours?: string }, value?: string) {
                    return this.requiredHours !== "אחר" || Boolean(value?.trim());
                },
                message: "יש למלא את השעות הרצויות",
            },
        },
        fridayCare: {
            type: String,
            required: true,
            enum: ["כן", "לא"],
            default: "לא",
        },
        costApproval: {
            type: Boolean,
            default: false,
        },
        notes: {
            type: String,
            trim: true,
            maxlength: 700,
        },
        status: {
            type: String,
            required: true,
            enum: [
                "מתעניין",
                "שיחה בוצעה",
                "הגיע לראות",
                "רוצה להירשם",
                "נרשם",
                "לא רלוונטי",
            ],
            default: "מתעניין",
        },
        interestLevel: {
            type: String,
            enum: ["גבוה", "בינוני", "נמוך"],
        },
        priceFits: {
            type: String,
            enum: ["כן", "לא"],
        },
        desiredHours: {
            type: String,
            trim: true,
            maxlength: 160,
        },
        parentPriority: {
            type: String,
            trim: true,
            maxlength: 240,
        },
        callNotes: {
            type: String,
            trim: true,
            maxlength: 1000,
        },
        daycareFamilyId: {
            type: Schema.Types.ObjectId,
            ref: "DaycareFamily",
            required: false,
        },
        daycareChildId: {
            type: Schema.Types.ObjectId,
            ref: "DaycareChild",
            required: false,
        },
    },
    {
        timestamps: true,
    }
);
