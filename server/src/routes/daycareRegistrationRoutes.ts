import { getRegistrationSettings } from "../services/daycareRegistrationSettingsService";
import { captureNotificationEvent } from '../services/adminNotifications/registry';
import { Router } from "express";
import { DaycareRegistration } from "../models/DaycareRegistration";
import { sendDaycareRegistrationWhatsApp } from "../services/whatsapp";
import { logger } from "../utils/logger";
import { DAYCARE_OPENING } from "../config/daycareOpening";
import { requireSecureAdminMutation } from "../middleware/adminMutationSecurity";
import { createRequestRateLimit } from "../middleware/requestRateLimit";
import { parseInitialRegistration, registrationId } from "../services/daycareRegistrationValidation";

const router = Router();
router.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
router.post("/", requireSecureAdminMutation, createRequestRateLimit(20), async (req, res) => {
    let payload;
    try { payload = parseInitialRegistration(req.body); }
    catch { return res.status(400).json({ success: false, message: "בדקו את השם, הטלפון ותאריך הלידה ונסו שוב." }); }
    try {
        const configuration = await getRegistrationSettings();
        if (configuration.initialized && !configuration.settings.registrationOpen) return res.status(403).json({ success: false, code: "REGISTRATION_CLOSED", message: "ההרשמה לפניות חדשות סגורה כרגע." });
        const id = registrationId(payload, DAYCARE_OPENING.id);
        const event = captureNotificationEvent('registration', String(id));
        await DaycareRegistration.create({
            _id: id,
            ...(event ? { adminNotificationEvent: event } : {}),
            ...payload,
            openingCycle: DAYCARE_OPENING.id,
            status: "מתעניין",
        });
        void Promise.resolve().then(() => sendDaycareRegistrationWhatsApp(payload)).catch(() => {
            logger.error("Daycare registration notification failed");
        });
        return res.status(201).json({ success: true });
    } catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
            return res.status(201).json({ success: true });
        }
        logger.error("Daycare registration storage failed");
        return res.status(503).json({ success: false, message: "אירעה שגיאה בשמירת הפרטים. נסו שוב בעוד מספר דקות." });
    }
});
export { router as daycareRegistrationRoutes };
