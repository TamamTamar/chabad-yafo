import { Router, type Request } from "express";
import type { Types } from "mongoose";
import { Survey } from "../../models/Survey";
import { SurveyAttempt } from "../../models/SurveyAttempt";
import { SurveyChannel } from "../../models/SurveyChannel";
import { SurveyResponse } from "../../models/SurveyResponse";
import { SurveyVersion } from "../../models/SurveyVersion";
import { surveySlugPattern, type SurveySnapshot } from "../../schemas/SurveySnapshotSchema";
import { validId } from "./surveyAdminResponseRoutes";

export const surveyAdminDistributionRoutes = Router({ mergeParams: true });
const inactivityHours = 24;

surveyAdminDistributionRoutes.get("/", async (req: Request<{ id: string }>, res) => {
    try {
        if (!validId(req.params.id)) return res.sendStatus(404);
        const survey = await Survey.findById(req.params.id, "name slug activeVersionId measureAbandonment").lean();
        if (!survey) return res.sendStatus(404);
        const surveyId = survey._id;
        const cutoff = new Date(Date.now() - inactivityHours * 60 * 60 * 1000);
        type AttemptGroup = { _id: { version: Types.ObjectId; chapter?: string; state: "complete" | "abandoned" | "inProgress" | "openedOnly" }; count: number };
        const [channels, counts, attempts, versions] = await Promise.all([
            SurveyChannel.find({ surveyId }, "code name").sort({ name: 1 }).lean(),
            SurveyResponse.aggregate<{ _id: Types.ObjectId | null; count: number }>([
                { $match: { surveyId } }, { $group: { _id: "$channelId", count: { $sum: 1 } } },
            ]),
            SurveyAttempt.aggregate<AttemptGroup>([
                { $match: { surveyId } },
                { $lookup: {
                    from: SurveyResponse.collection.name,
                    localField: "attemptId", foreignField: "attemptId",
                    let: { version: "$versionId" },
                    pipeline: [{ $match: { surveyId, $expr: { $eq: ["$versionId", "$$version"] } } }, { $limit: 1 }, { $project: { _id: 1 } }],
                    as: "submitted",
                } },
                { $group: {
                    _id: {
                        version: "$versionId", chapter: "$lastChapterId",
                        state: { $cond: [{ $gt: [{ $size: "$submitted" }, 0] }, "complete",
                            { $cond: [{ $eq: ["$openedOnly", true] }, "openedOnly",
                                { $cond: [{ $lte: ["$lastActivityAt", cutoff] }, "abandoned", "inProgress"] }] }] },
                    },
                    count: { $sum: 1 },
                } },
            ]),
            SurveyVersion.find({ surveyId }, "version snapshot.chapters.id snapshot.chapters.title").sort({ version: -1 })
                .lean<{ _id: Types.ObjectId; version: number; snapshot: Pick<SurveySnapshot, "chapters"> }[]>(),
        ]);
        const byChannel = new Map(counts.map(item => [String(item._id), item.count]));
        const totals = { opened: 0, started: 0, complete: 0, abandoned: 0, inProgress: 0 };
        const byVersion = new Map<string, Map<string | undefined, number>>();
        for (const { _id, count } of attempts) {
            totals.opened += count;
            if (_id.state === "openedOnly") continue;
            totals.started += count;
            totals[_id.state] += count;
            if (_id.state === "abandoned") {
                const key = String(_id.version);
                const groups = byVersion.get(key) ?? new Map<string | undefined, number>();
                groups.set(_id.chapter, count);
                byVersion.set(key, groups);
            }
        }
        return res.json({ success: true, data: {
            name: survey.name, slug: survey.slug, published: Boolean(survey.activeVersionId),
            measureAbandonment: survey.measureAbandonment === true, inactivityHours, ...totals,
            withoutChannel: byChannel.get("null") ?? 0,
            channels: channels.map(channel => ({ code: channel.code, name: channel.name, submissions: byChannel.get(String(channel._id)) ?? 0 })),
            breakdown: versions.map(version => {
                const groups = byVersion.get(String(version._id));
                const chapters = version.snapshot.chapters.map(chapter => ({
                    id: chapter.id, title: chapter.title, count: groups?.get(chapter.id) ?? 0,
                }));
                const other = Array.from(groups?.values() ?? []).reduce((sum, count) => sum + count, 0) -
                    chapters.reduce((sum, chapter) => sum + chapter.count, 0);
                if (other) chapters.push({ id: "", title: "פרק לא ידוע", count: other });
                return { version: version.version, chapters };
            }),
        } });
    } catch {
        return res.status(503).json({ success: false, message: "לא ניתן לטעון את נתוני ההפצה." });
    }
});

surveyAdminDistributionRoutes.post("/channels", async (req: Request<{ id: string }>, res) => {
    if (!validId(req.params.id)) return res.sendStatus(404);
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
    if (!name || name.length > 100 || code.length > 64 || !surveySlugPattern.test(code)) {
        return res.status(400).json({ success: false, message: "הזינו שם וקוד ערוץ תקינים." });
    }
    try {
        const survey = await Survey.findById(req.params.id, "activeVersionId").lean();
        if (!survey) return res.sendStatus(404);
        const key = { surveyId: survey._id, code };
        const now = new Date();
        const result = await SurveyChannel.updateOne(key, { $setOnInsert: { name, createdAt: now, updatedAt: now } },
            { upsert: true, runValidators: true, timestamps: false });
        if (!result.upsertedCount) return res.status(409).json({ success: false, message: "קוד הערוץ כבר קיים." });
        return res.sendStatus(201);
    } catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === 11000) {
            return res.status(409).json({ success: false, message: "קוד הערוץ כבר קיים." });
        }
        return res.status(503).json({ success: false, message: "לא ניתן ליצור את הערוץ." });
    }
});

surveyAdminDistributionRoutes.patch("/settings", async (req: Request<{ id: string }>, res) => {
    if (!validId(req.params.id)) return res.sendStatus(404);
    const enabled: unknown = req.body?.measureAbandonment;
    if (typeof enabled !== "boolean") return res.sendStatus(400);
    try {
        const result = await Survey.updateOne({ _id: req.params.id }, { $set: { measureAbandonment: enabled } });
        return res.sendStatus(result.matchedCount ? 204 : 404);
    } catch {
        return res.status(503).json({ success: false, message: "שמירת הגדרות המדידה נכשלה." });
    }
});
