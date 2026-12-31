import { Router } from "express";
import { Types } from 'mongoose';
import { rebbeLetter } from '../../models/RebbeLetterModel';
import { requireAdmin } from "../../middleware/adminAuth";
import { DaycareRegistration } from "../../models/DaycareRegistration";
import { Family } from "../../models/Family";
import {
    getAllPayments,
    getAllRebbeLetters,
    isValidRebbeLetterStatus,
    updateRebbeLetterStatus,
} from "../../services/adminService";

const router = Router();
router.patch('/families/:id/work-status', requireAdmin, async (req, res) => {
    try {
        if (!Types.ObjectId.isValid(String(req.params.id)) || !['unclassified', 'new', 'in_progress', 'handled'].includes(req.body.status) || !Number.isSafeInteger(req.body.revision)) return res.status(400).json({ message: 'העדכון אינו תקין' });
        const revision = req.body.revision === 0 ? { $or: [{ workRevision: 0 }, { workRevision: { $exists: false } }] } : { workRevision: req.body.revision };
        const family = await Family.findOneAndUpdate({ _id: req.params.id, ...revision }, { $set: { workStatus: req.body.status }, $inc: { workRevision: 1 } }, { returnDocument: 'after', runValidators: true });
        return family ? res.json({ success: true, data: family }) : res.status(409).json({ message: 'הרשומה השתנתה או אינה זמינה. רעננו ונסו שוב.' });
    } catch { return res.status(503).json({ message: 'העדכון לא נשמר' }); }
});

router.get("/families", requireAdmin, async (req, res) => {
    try {
        if (req.query.record !== undefined && (typeof req.query.record !== 'string' || !Types.ObjectId.isValid(req.query.record))) return res.status(400).json({ message: 'מזהה אינו תקין' });
        const families = await Family.find(req.query.record ? { _id: req.query.record } : {}).sort({ createdAt: -1 });

        return res.json({
            success: true,
            data: families,
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to get families",
        });
    }
});

router.get("/daycare-registrations", requireAdmin, async (_req, res) => {
    try {
        const registrations = await DaycareRegistration.find().sort({
            createdAt: -1,
        });

        return res.json({
            success: true,
            data: registrations,
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to get daycare registrations",
        });
    }
});

router.get("/rebbe-letters", requireAdmin, async (req, res) => {
    try {
        const record = req.query.record;
        if (record !== undefined && (typeof record !== 'string' || !Types.ObjectId.isValid(record))) return res.status(400).json({ success: false, message: 'מזהה הרשומה אינו תקין' });
        const letters = record ? await rebbeLetter.find({ _id: record }) : await getAllRebbeLetters();

        return res.json({
            success: true,
            data: letters,
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to get rebbe letters",
        });
    }
});

router.get("/payments", requireAdmin, async (_req, res) => {
    try {
        const payments = await getAllPayments();

        return res.json({
            success: true,
            data: payments,
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to get payments",
        });
    }
});

router.patch("/rebbe-letters/:id/status", requireAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        if (!isValidRebbeLetterStatus(status)) {
            return res.status(400).json({
                success: false,
                message: "סטטוס לא תקין",
            });
        }

        const updatedLetter = await updateRebbeLetterStatus(id, status);

        if (!updatedLetter) {
            return res.status(404).json({
                success: false,
                message: "המכתב לא נמצא",
            });
        }

        return res.json({
            success: true,
            data: updatedLetter,
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "שגיאה בעדכון סטטוס",
        });
    }
});

export { router as generalAdminRoutes };
