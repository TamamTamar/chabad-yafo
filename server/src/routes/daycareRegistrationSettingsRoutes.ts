import { buildInfantAgreementDraft } from "../services/daycareInfantAgreement";
import { captureInfantTerms } from "../services/daycareInfantTerms";
import { infantOnboardingEnabled } from "../config/daycareInfantRelease";
import { Router } from "express";
import { requireAdmin } from "../middleware/adminAuth";
import { requireSecureAdminMutation } from "../middleware/adminMutationSecurity";
import { getRegistrationSettings, saveRegistrationSettings, toPublicRegistrationSettings, RegistrationSettingsError } from "../services/daycareRegistrationSettingsService";
const admin = Router(), publicRouter = Router();
admin.use("/daycare/registration-settings", (_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); }, requireAdmin);
admin.get("/daycare/registration-settings", async (_req, res) => {
    try { return res.json({ success: true, data: { ...await getRegistrationSettings(), infantOnboardingEnabled: infantOnboardingEnabled() } }); }
    catch { return res.status(503).json({ success: false, message: "לא ניתן לטעון את ההגדרות. נסו שוב." }); }
});
admin.get("/daycare/registration-settings/infant-agreement-preview", async (req, res) => {
    const { joinMode } = req.query;
    if (joinMode !== "beforeOpening" && joinMode !== "activeGroup") return res.sendStatus(400);
    try {
        const { settings } = await getRegistrationSettings();
        const terms = captureInfantTerms(settings, { joinMode });
        return res.json({ success: true, data: { ...terms, agreementDraft: buildInfantAgreementDraft(terms) } });
    } catch {
        return res.status(503).json({ success: false, message: "לא ניתן להכין תצוגת הסכם כרגע." });
    }
});
admin.patch("/daycare/registration-settings", requireSecureAdminMutation, async (req, res) => {
    try { return res.json({ success: true, data: await saveRegistrationSettings(req.body) }); }
    catch (error) { return res.status(error instanceof RegistrationSettingsError ? error.status : 503).json({ success: false, message: error instanceof RegistrationSettingsError ? error.message : "שמירת ההגדרות נכשלה. נסו שוב." }); }
});
publicRouter.get("/public-settings", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
        const result = await getRegistrationSettings();
        return res.json({ success: true, data: result.initialized ? { initialized: true, ...toPublicRegistrationSettings(result.settings) } : { initialized: false, registrationOpen: true } });
    } catch { return res.status(503).json({ success: false, message: "לא ניתן לטעון את פרטי המעון כרגע." }); }
});
export { admin as daycareRegistrationSettingsAdminRoutes, publicRouter as daycarePublicSettingsRoutes };
