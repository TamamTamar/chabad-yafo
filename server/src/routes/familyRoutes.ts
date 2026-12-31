import { Types } from 'mongoose';
import { notificationFields } from '../services/adminNotifications/registry';
import { Router } from "express";
import { Family } from "../models/Family";
import { logger } from "../utils/logger";

const router = Router();

router.post("/", async (req, res) => {
    try {
        const id = new Types.ObjectId();
        const { parentName, phone, area, ages, interests, missing, updates } = req.body;
        const family = await Family.create({ _id: id, parentName, phone, area, ages, interests, missing, updates, workStatus: 'new', workRevision: 0, ...notificationFields('families', String(id)) });

        return res.status(201).json({
            success: true,
            data: family.toObject({ transform: (_doc, value) => { delete (value as unknown as Record<string, unknown>).adminNotificationEvent; return value; } }),
        });
    } catch (error) {
        logger.error("❌ Failed to create family");

        if ((error as any).code === 11000) {
            return res.status(409).json({
                success: false,
                message: "הטלפון הזה כבר רשום במערכת",
            });
        }

        return res.status(500).json({
            success: false,
            message: "אירעה שגיאה בשמירת הפרטים",
        });
    }
});

export { router as familyRoutes };