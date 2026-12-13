import { Router } from "express";
import { getOrCreateFinanceSettingsForMutation } from "./daycareInitializationService";
import { requireSecureAdminMutation } from "../../middleware/adminMutationSecurity";
import { requireAdmin } from "../../middleware/adminAuth";
import { DaycareFinanceSettings } from "../../models/DaycareFinanceSettings";
import {
    getDaycareTaskActualCosts,
    getFinanceSettings,
    getFinanceUpdatePayload,
} from "./daycareAdminService";

const router = Router();

router.get("/daycare/finance", requireAdmin, async (_req, res) => {
    try {
        const [settings, taskActualCosts] = await Promise.all([
            getFinanceSettings(),
            getDaycareTaskActualCosts(),
        ]);

        return res.json({
            success: true,
            data: {
                ...settings,
                taskActualCosts,
            },
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to get daycare finance settings",
        });
    }
});

router.patch("/daycare/finance", requireAdmin, requireSecureAdminMutation, async (req, res) => {
    try {
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) throw new Error("Invalid settings");
        if ("openingTargetChildren" in req.body && (!Number.isSafeInteger(req.body.openingTargetChildren) || req.body.openingTargetChildren < 1)) throw new Error("Invalid target");
        // A target-only save must not reset financial amounts or monthly data.
        const targetOnly = Object.keys(req.body).length === 1 && "openingTargetChildren" in req.body;
        const updates = targetOnly ? { openingTargetChildren: req.body.openingTargetChildren } : getFinanceUpdatePayload(req.body);
        const currentSettings = await getOrCreateFinanceSettingsForMutation();
        const [settings, taskActualCosts] = await Promise.all([
            DaycareFinanceSettings.findByIdAndUpdate(
                currentSettings._id,
                { $set: updates },
                {
                    new: true,
                    runValidators: true,
                }
            ),
            getDaycareTaskActualCosts(),
        ]);

        return res.json({
            success: true,
            data: settings
                ? {
                      ...settings.toObject(),
                      taskActualCosts,
                  }
                : settings,
        });
    } catch (error) {
        return res.status(400).json({
            success: false,
            message: "Failed to update daycare finance settings",
        });
    }
});

export { router as daycareFinanceRoutes };
