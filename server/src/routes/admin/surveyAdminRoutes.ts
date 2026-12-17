import { Router, type Response } from "express";
import { isDeepStrictEqual } from "node:util";
import { startSession } from "mongoose";
import type { Types } from "mongoose";
import { requireAdmin } from "../../middleware/adminAuth";
import { requireSecureAdminMutation } from "../../middleware/adminMutationSecurity";
import { Survey } from "../../models/Survey";
import { SurveyResponse } from "../../models/SurveyResponse";
import { SurveyVersion } from "../../models/SurveyVersion";
import { surveySlugPattern, type SurveySnapshot } from "../../schemas/SurveySnapshotSchema";
import { resolveSurveyRoute } from "../../survey/resolveSurveyRoute";
import { validateSurveyDraft } from "../../survey/validateSurveyDraft";
import { publicSnapshot } from "../surveyPublicRoutes";
import { surveyAdminResponseRoutes } from "./surveyAdminResponseRoutes";
import { surveyAdminAnalysisRoutes } from "./surveyAdminAnalysisRoutes";
import { surveyAdminDistributionRoutes } from "./surveyAdminDistributionRoutes";

export const surveyAdminRoutes = Router();

const error = (res: Response, status: number, message: string) => res.status(status).json({ success: false, message });
const missing = (res: Response) => error(res, 404, "הסקר לא נמצא.");
const conflict = (res: Response) => error(res, 409, "הסקר השתנה או שכתובת הסקר כבר בשימוש. רעננו ונסו שוב.");
const unavailable = (res: Response) => error(res, 503, "לא ניתן להשלים את הפעולה כרגע. נסו שוב בהמשך.");
const validId = (id: string) => /^[a-f0-9]{24}$/i.test(id);

surveyAdminRoutes.use(requireAdmin, requireSecureAdminMutation, (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

surveyAdminRoutes.use("/:id/responses", surveyAdminResponseRoutes);
surveyAdminRoutes.use("/:id/analysis", surveyAdminAnalysisRoutes);
surveyAdminRoutes.use("/:id/distribution", surveyAdminDistributionRoutes);

type PublishedVersion = { _id: Types.ObjectId; surveyId: Types.ObjectId; version: number; snapshot: SurveySnapshot };
type DraftFields = Pick<SurveySnapshot, "title" | "introduction" | "completionMessage"> & { name: string; slug: string };

function parseFields(value: unknown): DraftFields | undefined {
    if (typeof value !== "object" || value === null) return undefined;
    const { name, slug, title, introduction = "", completionMessage = "" } = value as Record<string, unknown>;
    if (typeof name !== "string" || !name.trim() || name.trim().length > 160 ||
        typeof slug !== "string" || slug.length > 100 || !surveySlugPattern.test(slug) ||
        typeof title !== "string" || !title.trim() || title.trim().length > 160 ||
        typeof introduction !== "string" || introduction.length > 6000 ||
        typeof completionMessage !== "string" || completionMessage.length > 3000) return undefined;
    return { name: name.trim(), slug, title: title.trim(), introduction, completionMessage };
}

function findSurvey(id: string) {
    return Survey.findById(id).lean();
}

type SurveyRecord = NonNullable<Awaited<ReturnType<typeof findSurvey>>>;

async function publishedVersion(survey: SurveyRecord) {
    if (!survey.activeVersionId) return null;
    return SurveyVersion.findOne({
        _id: survey.activeVersionId, surveyId: survey._id, publishedAt: { $lte: new Date() },
    }, "version surveyId snapshot").lean<PublishedVersion>();
}

function initialSnapshot(fields: DraftFields): SurveySnapshot {
    return {
        locale: "he", direction: "rtl", allowSkipping: true, chapters: [],
        title: fields.title, introduction: fields.introduction, completionMessage: fields.completionMessage,
    };
}

surveyAdminRoutes.get("/", async (_req, res) => {
    try {
        const surveys = await Survey.find({}, "name slug status draft.chapters activeVersionId updatedAt")
            .sort({ updatedAt: -1, _id: 1 }).lean();
        const [versions, counts] = await Promise.all([
            SurveyVersion.find({
                _id: { $in: surveys.flatMap(survey => survey.activeVersionId ? [survey.activeVersionId] : []) },
                publishedAt: { $lte: new Date() },
            }, "surveyId version snapshot.chapters").lean<PublishedVersion[]>(),
            SurveyResponse.aggregate<{ _id: Types.ObjectId; count: number }>([
                { $match: { surveyId: { $in: surveys.map(survey => survey._id) } } },
                { $group: { _id: "$surveyId", count: { $sum: 1 } } },
            ]),
        ]);
        const versionById = new Map(versions.map(version => [String(version._id), version]));
        const countById = new Map(counts.map(row => [String(row._id), row.count]));
        return res.json({ success: true, data: surveys.map(survey => {
            const id = String(survey._id);
            const candidate = versionById.get(String(survey.activeVersionId));
            const active = String(candidate?.surveyId) === id ? candidate : undefined;
            const chapters = active?.snapshot?.chapters ?? survey.draft?.chapters ?? [];
            return {
                id, name: survey.name, slug: survey.slug, status: survey.status,
                activeVersion: active?.version ?? null, updatedAt: survey.updatedAt,
                chapters: chapters.length, questions: chapters.reduce((total, chapter) => total + (chapter.questions?.length ?? 0), 0),
                responses: countById.get(id) ?? 0,
            };
        }) });
    } catch {
        return unavailable(res);
    }
});

surveyAdminRoutes.post("/", async (req, res) => {
    const fields = parseFields(req.body);
    if (!fields) return error(res, 400, "יש למלא שם, כותרת וכתובת באותיות לטיניות קטנות, ספרות ומקפים.");
    try {
        if (await Survey.exists({ slug: fields.slug })) return conflict(res);
        const survey = await Survey.create({ name: fields.name, slug: fields.slug, draft: initialSnapshot(fields) });
        return res.status(201).json({ success: true, data: { id: String(survey._id) } });
    } catch (failure) {
        if ((failure as { code?: number }).code === 11000) return conflict(res);
        return unavailable(res);
    }
});

surveyAdminRoutes.get("/:id", async (req, res) => {
    if (!validId(req.params.id)) return missing(res);
    try {
        const survey = await findSurvey(req.params.id);
        if (!survey) return missing(res);
        const active = await publishedVersion(survey);
        const snapshot = (survey.draft ?? active?.snapshot) as SurveySnapshot | undefined;
        return res.json({ success: true, data: {
            id: String(survey._id), name: survey.name, slug: survey.slug, addressLocked: Boolean(survey.activeVersionId),
            title: snapshot?.title ?? survey.name, introduction: snapshot?.introduction ?? "",
            completionMessage: snapshot?.completionMessage ?? "",
            chapters: snapshot?.chapters ?? [], revision: survey.updatedAt,
            activeVersion: active?.version ?? null,
            hasUnpublishedChanges: Boolean(survey.draft && !isDeepStrictEqual(survey.draft, active?.snapshot)),
            preview: snapshot?.chapters?.length ? {
                ...publicSnapshot(snapshot), slug: survey.slug, channel: null, version: active?.version ?? 1,
            } : null,
        } });
    } catch {
        return unavailable(res);
    }
});

surveyAdminRoutes.patch("/:id", async (req, res) => {
    if (!validId(req.params.id)) return missing(res);
    const fields = parseFields(req.body);
    if (!fields) return error(res, 400, "יש למלא שם, כותרת וכתובת תקינה.");
    try {
        const survey = await findSurvey(req.params.id);
        if (!survey) return missing(res);
        if (survey.activeVersionId && fields.slug !== survey.slug) {
            return error(res, 409, "כתובת הסקר נעולה לאחר פרסום.");
        }
        if (fields.slug !== survey.slug && await Survey.exists({ slug: fields.slug })) return conflict(res);
        const base = survey.draft ?? (await publishedVersion(survey))?.snapshot ?? initialSnapshot(fields);
        const edited = await Survey.updateOne({
            _id: survey._id, updatedAt: survey.updatedAt, activeVersionId: survey.activeVersionId ?? null,
        }, { $set: {
            name: fields.name, slug: fields.slug,
            draft: { ...base, title: fields.title, introduction: fields.introduction, completionMessage: fields.completionMessage },
        } }, { runValidators: true });
        if (!edited.matchedCount) return conflict(res);
        return res.json({ success: true });
    } catch (failure) {
        if ((failure as { code?: number }).code === 11000) return conflict(res);
        return unavailable(res);
    }
});

surveyAdminRoutes.patch("/:id/status", async (req, res) => {
    if (!validId(req.params.id)) return missing(res);
    const status: unknown = req.body?.status;
    if (status !== "active" && status !== "closed") return error(res, 400, "סטטוס הסקר אינו תקין.");
    try {
        const survey = await findSurvey(req.params.id);
        if (!survey) return missing(res);
        if (!await publishedVersion(survey)) return error(res, 409, "פתיחה וסגירה זמינות לסקר שפורסם.");
        const now = new Date();
        if (status === "active" && ((survey.opensAt && survey.opensAt > now) || (survey.closesAt && survey.closesAt <= now))) {
            return error(res, 409, "לא ניתן לפתוח את הסקר מחוץ לחלון המענה שנקבע.");
        }
        const updated = await Survey.updateOne({
            _id: survey._id, updatedAt: survey.updatedAt, activeVersionId: survey.activeVersionId,
        }, { $set: { status } }, { runValidators: true });
        if (!updated.matchedCount) return conflict(res);
        return res.json({ success: true });
    } catch {
        return unavailable(res);
    }
});

surveyAdminRoutes.put("/:id/chapters", async (req, res) => {
    if (!validId(req.params.id)) return missing(res);
    try {
        const survey = await findSurvey(req.params.id);
        if (!survey) return missing(res);
        if (req.body?.revision !== survey.updatedAt?.toISOString()) return conflict(res);
        const active = await publishedVersion(survey);
        const base = (survey.draft ?? active?.snapshot) as SurveySnapshot | undefined;
        if (!base) return error(res, 409, "אין טיוטה זמינה לעריכה.");
        let chapters;
        try {
            chapters = validateSurveyDraft(req.body?.chapters, base.chapters);
        } catch (failure) {
            return error(res, 422, failure instanceof Error ? failure.message : "הטיוטה אינה תקינה.");
        }

        const saved = await Survey.findOneAndUpdate({
            _id: survey._id, updatedAt: survey.updatedAt, activeVersionId: survey.activeVersionId ?? null,
        }, { $set: { draft: { ...base, chapters } } }, { returnDocument: "after", runValidators: true });
        if (!saved) return conflict(res);
        return res.json({ success: true, data: {
            chapters, revision: saved.updatedAt,
            hasUnpublishedChanges: !isDeepStrictEqual({ ...base, chapters }, active?.snapshot),
        } });
    } catch {
        return unavailable(res);
    }
});

class PublicationError extends Error {
    constructor(readonly status: number, message: string) { super(message); }
}

surveyAdminRoutes.post("/:id/publish", async (req, res) => {
    if (!validId(req.params.id)) return missing(res);
    try {
        const session = await startSession();
        try {
            const result = await session.withTransaction(async () => {
                const survey = await Survey.findById(req.params.id).session(session).lean();
                if (!survey) throw new PublicationError(404, "הסקר לא נמצא.");
                if (req.body?.revision !== survey.updatedAt?.toISOString()) {
                    throw new PublicationError(409, "הטיוטה השתנתה. רעננו את העמוד לפני הפרסום.");
                }
                const draft = survey.draft as SurveySnapshot | undefined;
                const active = survey.activeVersionId ? await SurveyVersion.findOne({
                    _id: survey.activeVersionId, surveyId: survey._id,
                }, "snapshot").session(session).lean<Pick<PublishedVersion, "snapshot">>() : null;
                if (!draft || isDeepStrictEqual(draft, active?.snapshot)) {
                    throw new PublicationError(409, "אין שינויים שממתינים לפרסום.");
                }
                let chapters;
                try {
                    chapters = validateSurveyDraft(draft.chapters, active?.snapshot?.chapters ?? []);
                    if (!resolveSurveyRoute(chapters, {}).chapters.length) {
                        throw new Error("יש להוסיף לפחות שאלה אחת שמוצגת למשיבים לפני הפרסום.");
                    }
                } catch (failure) {
                    throw new PublicationError(422, failure instanceof Error ? failure.message : "מבנה הטיוטה אינו תקין.");
                }
                const latest = await SurveyVersion.findOne({ surveyId: survey._id }, "version")
                    .sort({ version: -1 }).session(session).lean();
                const version = (Number(latest?.version) || 0) + 1;
                const [snapshot] = await SurveyVersion.create([{
                    surveyId: survey._id, version, publishedAt: new Date(), snapshot: { ...draft, chapters },
                }], { session });
                const updated = await Survey.findOneAndUpdate({
                    _id: survey._id, updatedAt: survey.updatedAt,
                }, {
                    $set: { activeVersionId: snapshot._id, status: survey.status === "draft" ? "active" : survey.status },
                    $unset: { draft: 1 },
                }, { session, returnDocument: "after", runValidators: true });
                if (!updated) throw new PublicationError(409, "הטיוטה השתנתה. רעננו את העמוד לפני הפרסום.");
                return { version, revision: updated.updatedAt, chapters, hasUnpublishedChanges: false };
            });
            return res.status(201).json({ success: true, data: result });
        } finally {
            await session.endSession();
        }
    } catch (failure) {
        if (failure instanceof PublicationError) return error(res, failure.status, failure.message);
        if ((failure as { code?: number }).code === 11000) return conflict(res);
        return unavailable(res);
    }
});
