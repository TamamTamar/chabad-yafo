import { attachNotificationSchema } from '../services/adminNotifications/registry';
import { Schema } from "mongoose";

export const familySchema = new Schema(
    {
        workStatus: { type: String, enum: ['unclassified', 'new', 'in_progress', 'handled'], default: 'unclassified' },
        workRevision: { type: Number, default: 0 },
        parentName: {
            type: String,
            required: true,
        },
        phone: {
            type: String,
            required: true,
            unique: true,
        },
        area: {
            type: String,
            required: true,
        },
        ages: {
            type: [String],
            required: true,
            validate: {
                validator: (value: string[]) => value.length > 0,
                message: "יש לבחור לפחות קבוצת גיל אחת",
            },
        },

        interests: {
            type: [String],
            required: true,
            validate: {
                validator: (value: string[]) => value.length > 0,
                message: "יש לבחור לפחות תחום עניין אחד",
            },
        },
        missing: String,
        updates: Boolean,
    },
    {
        timestamps: true,
    }
);
attachNotificationSchema(familySchema, false);
