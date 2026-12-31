import { generalPaymentNotificationIdentity } from '../services/adminNotifications/paymentIdentity';
import { Types } from 'mongoose';
import { notificationFields } from '../services/adminNotifications/registry';
import express, { Router } from "express";

import { Payment } from "../models/PaymentModel";
import type { PaymentDataToSave } from "../types/payment";
import { logger } from "../utils/logger";

const router = Router();

const toNum = (value: unknown): number => {
    const num = Number.parseFloat(
        String(value ?? "").replace(/[^\d.-]/g, "")
    );

    return Number.isFinite(num) ? num : 0;
};

const toInt = (value: unknown): number => {
    const num = Number.parseInt(
        String(value ?? "").replace(/[^\d-]/g, ""),
        10
    );

    return Number.isFinite(num) ? num : 0;
};

router.post("/payment-callback", express.json(), async (req, res) => {
    try {
        const body = req.body ?? {};

        logger.log("Payment callback received");

        const statusOk =
            String(body.Status ?? "").trim().toUpperCase() === "OK";

        if (!statusOk) {
            logger.log("Payment callback declined");
            return res.status(200).send("OK");
        }

        const amount = toNum(body.Amount);
        const tashlumim = toInt(body.Tashlumim ?? body.Tashloumim ?? 1) || 1;
        const transactionType = String(body.TransactionType ?? "").trim();
        const comments = String(body.Comments ?? body.Comment ?? "").trim();

        const isHK =
            /HK|הקמ|הו.?ק/i.test(transactionType) ||
            String(body.KevaId ?? "").trim() !== "";

        const paymentType: "HK" | "Ragil" = isHK ? "HK" : "Ragil";

        const normalizedTotal =
            paymentType === "HK"
                ? amount * tashlumim
                : amount;

        const clientName = String(body.ClientName ?? "").trim();
        const [firstName = "", ...lastNameParts] = clientName.split(/\s+/);
        const lastName = lastNameParts.join(" ");

        const resolvedFirstName =
            String(body.FirstName ?? "").trim() || firstName;
        const resolvedLastName =
            String(body.LastName ?? "").trim() || lastName || resolvedFirstName;

        const paymentToSave: PaymentDataToSave = {
            FirstName: resolvedFirstName,
            LastName: resolvedLastName,
            Phone: String(body.Phone ?? "").trim(),
            Mail: String(body.Mail ?? body.Email ?? "").trim(),
            PaymentType: paymentType,
            Amount: amount,
            Tashlumim: tashlumim,
            NormalizedTotal: normalizedTotal,

            lizchut: comments,
        };

        const id = new Types.ObjectId();
        const dedupeId = generalPaymentNotificationIdentity(body);
        // Preserve every existing ledger write and response. Without a reliable
        // event identity, omit only the notification rather than inventing one.
        await Payment.create({ ...paymentToSave, _id: id, ...(dedupeId ? notificationFields('payments', String(id), undefined, undefined, 'report', dedupeId) : {}) });

        logger.log("Payment report saved");

        return res.status(200).send("OK");
    } catch (error) {
        logger.error("Payment callback storage failed");

        return res.status(200).send("OK");
    }
});

export { router as paymentRoutes };
