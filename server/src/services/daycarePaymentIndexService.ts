import { DaycareInfantPayment } from '../models/DaycareInfantPayment';
import { requireMaintenanceAuthorization } from "../config/maintenanceAuthorization";
import { DaycareOnboarding } from "../models/DaycareOnboarding";
import { DaycarePayment } from "../models/DaycarePayment";

export const ensureDaycarePaymentStorage = async () => {
    requireMaintenanceAuthorization();
    await DaycarePayment.createIndexes();

    // Existing personal links predate tuition fields. A pipeline keeps any
    // configured values and initializes only missing values atomically.
    await DaycareOnboarding.collection.updateMany(
        {
            $or: [
                { monthlyTuitionAmount: { $exists: false } },
                { standingOrderStatus: { $exists: false } },
            ],
        },
        [
            {
                $set: {
                    monthlyTuitionAmount: { $ifNull: ["$monthlyTuitionAmount", 5500] },
                    standingOrderStatus: {
                        $ifNull: ["$standingOrderStatus", "pending"],
                    },
                },
            },
        ]
    );
};

// Separate explicit operation; never invokes the historical tuition backfill.
export const ensureDaycareInfantPaymentStorage = async () => {
    requireMaintenanceAuthorization();
    await DaycareInfantPayment.createIndexes();
};
