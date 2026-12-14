import { Router } from "express";
import { requireSecureAdminMutation } from "../../middleware/adminMutationSecurity";
import { validBirthDate } from "../../services/daycareRegistrationValidation";
import { requireAdmin } from "../../middleware/adminAuth";
import { DaycareRegistration } from "../../models/DaycareRegistration";
import { listAdminOnboardings } from "../../services/daycareOnboardingService";

const router = Router();
router.use("/daycare/registrations", (_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
const editableFields = new Set([
    "parentName", "phone", "childName", "birthDate", "status", "callNotes",
    // Keep existing administrative and legacy workflow fields editable.
    "email", "childAge", "requiredHours", "requiredHoursOther", "fridayCare",
    "costApproval", "notes", "interestLevel", "priceFits", "desiredHours", "parentPriority",
]);

router.get("/daycare/registrations", requireAdmin, async (_req, res) => {
    try {
        const [registrations, onboardings] = await Promise.all([
            DaycareRegistration.find().sort({ createdAt: -1 }),
            listAdminOnboardings(),
        ]);
        const onboardingByOrigin = new Map<
            string,
            (typeof onboardings)[number]
        >();

        for (const onboarding of onboardings) {
            if (!onboarding.origin?.recordId) {
                continue;
            }

            const key = `${onboarding.origin.type}:${onboarding.origin.recordId}`;

            if (!onboardingByOrigin.has(key)) {
                onboardingByOrigin.set(key, onboarding);
            }
        }
        const withOnboardingSummary = <T extends { id: string; toObject(): object }>(
            record: T,
            sourceType: "daycareRegistration"
        ) => ({
            ...record.toObject(),
            onboardingSummary:
                onboardingByOrigin.get(`${sourceType}:${record.id}`) ?? null,
        });

        return res.json({
            success: true,
            data: {
                registrations: registrations.map((registration) =>
                    withOnboardingSummary(
                        registration,
                        "daycareRegistration"
                    )
                ),
            },
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to get daycare registrations",
        });
    }
});

router.patch("/daycare/public-registrations/:id", requireAdmin, requireSecureAdminMutation, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) throw new Error("INVALID_UPDATE");
        const entries = Object.entries(req.body);
        if (!entries.length || entries.some(([key]) => !editableFields.has(key))) throw new Error("INVALID_UPDATE");
        const updates = Object.fromEntries(entries);
        for (const [key, value] of entries) {
            if (key === "costApproval") {
                if (typeof value !== "boolean") throw new Error("INVALID_UPDATE");
            } else if (typeof value !== "string") throw new Error("INVALID_UPDATE");
        }
        for (const [key, minimum] of [["parentName", 2], ["childName", 1]] as const) {
            if (key in updates) {
                const value = (updates[key] as string).trim();
                if (value.length < minimum || value.length > 120 || /[\u0000-\u001f\u007f]/.test(value)) throw new Error("INVALID_UPDATE");
                updates[key] = value;
            }
        }
        if ("birthDate" in updates && !validBirthDate(updates.birthDate)) throw new Error("INVALID_UPDATE");
        if ("phone" in updates) {
            if (!/^[\d\s()+-]{10,30}$/.test(updates.phone as string)) throw new Error("INVALID_UPDATE");
            updates.phone = (updates.phone as string).replace(/\D/g, "");
        }
        const registration = await DaycareRegistration.findByIdAndUpdate(
            req.params.id,
            { $set: updates },
            {
                new: true,
                runValidators: true,
            }
        );

        if (!registration) {
            return res.status(404).json({
                success: false,
                message: "Registration not found",
            });
        }

        return res.json({
            success: true,
            data: registration,
        });
    } catch (error) {
        return res.status(400).json({
            success: false,
            message: "Failed to update daycare registration",
        });
    }
});

export { router as daycareRegistrationAdminRoutes };
