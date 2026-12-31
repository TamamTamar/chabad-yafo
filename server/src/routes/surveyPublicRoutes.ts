import { notificationFields } from '../services/adminNotifications/registry';
import { Router, type Response } from "express";
import { Types } from "mongoose";
import { createRequestRateLimit } from "../middleware/requestRateLimit";
import { Survey } from "../models/Survey";
import { SurveyResponse } from "../models/SurveyResponse";
import { SurveyAttempt } from "../models/SurveyAttempt";
import { SurveyChannel } from "../models/SurveyChannel";
import { SurveyVersion } from "../models/SurveyVersion";
import { surveyAttemptIdPattern, surveySlugPattern, type SurveySnapshot } from "../schemas/SurveySnapshotSchema";
import type { SelectionCondition, SurveyOption, SurveyQuestion } from "../survey/types";

import { validateSurveySubmission } from "../survey/validateSurveySubmission";

export const surveyPublicRoutes = Router();

function publicCondition(condition: SelectionCondition): SelectionCondition {
    if ("all" in condition) return { all: condition.all.map(publicCondition) };
    if ("any" in condition) return { any: condition.any.map(publicCondition) };
    return { questionId: condition.questionId, includesOption: condition.includesOption, operator: condition.operator };
}

function publicOption([id, label]: SurveyOption): SurveyOption {
    return [id, label];
}

function publicQuestion(question: SurveyQuestion): SurveyQuestion {
    const base = {
        id: question.id,
        prompt: question.prompt,
        visibleWhen: question.visibleWhen && publicCondition(question.visibleWhen),
    };

    switch (question.type) {
        case "text":
            return { ...base, type: question.type };
        case "rating":
            return {
                ...base, type: question.type, min: question.min, max: question.max,
                extraOption: publicOption(question.extraOption),
            };
        case "single-choice":
        case "multiple-choice":
        case "ranking": {
            const choices = {
                ...base,
                options: question.options.map(publicOption),
                exclusiveOptionIds: question.exclusiveOptionIds && [...question.exclusiveOptionIds],
                followUp: question.followUp && !question.followUp.visibility ? publicQuestion(question.followUp) : undefined,
            };

            return question.type === "ranking"
                ? { ...choices, type: question.type, maxSelections: question.maxSelections }
                : question.type === "single-choice"
                    ? { ...choices, type: question.type, presentation: question.presentation === "scale" ? "scale" : undefined }
                    : { ...choices, type: question.type, maxSelections: question.maxSelections };
        }
    }
}

export function publicSnapshot(snapshot: SurveySnapshot) {
    return {
        locale: snapshot.locale,
        direction: snapshot.direction,
        title: snapshot.title,
        introduction: snapshot.introduction,
        completionMessage: snapshot.completionMessage,
        allowSkipping: snapshot.allowSkipping,
        chapters: snapshot.chapters.map(chapter => ({
            id: chapter.id,
            title: chapter.title,
            questions: chapter.questions.filter(question => !question.visibility).map(publicQuestion),
        })),
    };
}

function findSurvey(slug: string) {
    return Survey.findOne({ slug }, "_id status activeVersionId opensAt closesAt measureAbandonment").lean();
}

function sendSurveyUnavailable(res: Response) {
    return res.status(404).json({
        success: false, code: "SURVEY_UNAVAILABLE", message: "הסקר אינו זמין.",
    });
}

type SurveyLookup = Awaited<ReturnType<typeof findSurvey>>;

function checkOpenSurvey(res: Response, survey: SurveyLookup, now: Date): survey is NonNullable<SurveyLookup> {
    if (!survey || survey.status === "draft" || !survey.activeVersionId) {
        sendSurveyUnavailable(res);
        return false;
    }
    if (survey.status === "closed" || (survey.closesAt && survey.closesAt <= now)) {
        res.status(410).json({ success: false, code: "SURVEY_CLOSED", message: "הסקר נסגר." });
        return false;
    }
    if (survey.status !== "active") {
        sendSurveyUnavailable(res);
        return false;
    }
    if (survey.opensAt && survey.opensAt > now) {
        res.status(403).json({ success: false, code: "SURVEY_NOT_OPEN", message: "הסקר עדיין לא נפתח למענה." });
        return false;
    }
    return true;
}

function isChannelCode(value: unknown): value is string | undefined {
    return value === undefined || (typeof value === "string" && surveySlugPattern.test(value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

surveyPublicRoutes.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

surveyPublicRoutes.get("/:slug", async (req, res) => {
    const { slug } = req.params;
    const { channel } = req.query;
    if (!surveySlugPattern.test(slug) || !isChannelCode(channel)) {
        return res.status(400).json({
            success: false, code: "INVALID_SURVEY_LINK", message: "קישור הסקר אינו תקין.",
        });
    }

    try {
        const survey = await findSurvey(slug);
        const now = new Date();
        if (!checkOpenSurvey(res, survey, now)) return;

        const version = await SurveyVersion.findOne({
            _id: survey.activeVersionId,
            surveyId: survey._id,
            publishedAt: { $lte: now },
        }, "-_id version snapshot").lean<{ version: number; snapshot: SurveySnapshot }>();
        if (!version?.snapshot) return sendSurveyUnavailable(res);

        const source = channel === undefined ? null : await SurveyChannel.findOne({
            surveyId: survey._id,
            code: channel,
        }, "-_id code").lean();

        return res.json({
            success: true,
            data: { slug, version: version.version, channel: source?.code ?? null, measureAbandonment: survey.measureAbandonment === true, ...publicSnapshot(version.snapshot) },
        });
    } catch {
        return res.status(503).json({
            success: false, code: "SURVEY_TEMPORARILY_UNAVAILABLE", message: "לא ניתן לטעון את הסקר כרגע. נסו שוב בהמשך.",
        });
    }
});

surveyPublicRoutes.post("/:slug/activity", createRequestRateLimit(120, 60_000), async (req, res) => {
    if (!req.is("application/json")) return res.sendStatus(415);
    const { slug } = req.params;
    const { channel } = req.query;
    const body: unknown = req.body;
    if (!surveySlugPattern.test(slug) || !isChannelCode(channel) || !isRecord(body) ||
        Object.keys(body).some(key => !["version", "attemptId", "chapterId", "started"].includes(key)) ||
        (body.started !== undefined && typeof body.started !== "boolean") || typeof body.version !== "number" ||
        !Number.isSafeInteger(body.version) || body.version < 1 || typeof body.attemptId !== "string" ||
        !surveyAttemptIdPattern.test(body.attemptId) || typeof body.chapterId !== "string") return res.sendStatus(400);
    try {
        const survey = await findSurvey(slug);
        const now = new Date();
        if (!checkOpenSurvey(res, survey, now)) return;
        if (!survey.measureAbandonment) return res.sendStatus(204);
        const [version, source] = await Promise.all([
            SurveyVersion.findOne({ surveyId: survey._id, version: body.version, publishedAt: { $lte: now } },
                "snapshot.chapters.id").lean<{ _id: Types.ObjectId; snapshot: Pick<SurveySnapshot, "chapters"> }>(),
            channel === undefined ? null : SurveyChannel.findOne({ surveyId: survey._id, code: channel }, "_id").lean(),
        ]);
        if (!version?.snapshot.chapters.some(chapter => chapter.id === body.chapterId)) return res.sendStatus(404);
        const key = { surveyId: survey._id, versionId: version._id, attemptId: body.attemptId };
        const opening = body.started === false;
        const activity = { openedOnly: false, lastChapterId: body.chapterId, lastActivityAt: now };
        const opened = { openedAt: now, channelId: source?._id };
        // An opening can create a record but must never undo a start from another tab.
        const update = opening
            ? { $setOnInsert: { ...opened, openedOnly: true, lastActivityAt: now } }
            : { $set: activity, $setOnInsert: opened };
        try {
            await SurveyAttempt.updateOne(key, update, { upsert: true, runValidators: true });
        } catch (error) {
            if (!isRecord(error) || error.code !== 11000) throw error;
            if (!opening) await SurveyAttempt.updateOne(key, { $set: activity });
        }
        return res.sendStatus(204);
    } catch {
        return res.sendStatus(503);
    }
});

surveyPublicRoutes.post("/:slug/responses", createRequestRateLimit(20, 60_000), async (req, res) => {
    if (!req.is("application/json")) {
        return res.status(415).json({
            success: false, code: "UNSUPPORTED_CONTENT_TYPE", message: "יש להגיש את התשובות בפורמט JSON.",
        });
    }

    const { slug } = req.params;
    const { channel } = req.query;
    const body: unknown = req.body;
    if (!surveySlugPattern.test(slug) || !isChannelCode(channel) || !isRecord(body) ||
        typeof body.version !== "number" || !Number.isSafeInteger(body.version) || body.version < 1 ||
        typeof body.attemptId !== "string" || !surveyAttemptIdPattern.test(body.attemptId) ||
        !isRecord(body.answers)) {
        return res.status(400).json({
            success: false, code: "INVALID_SURVEY_SUBMISSION", message: "פרטי הגשת הסקר אינם תקינים.",
        });
    }

    try {
        const survey = await findSurvey(slug);
        const now = new Date();
        if (!checkOpenSurvey(res, survey, now)) return;

        // Resolve the submitted version within this survey, even after a newer publication.
        const version = await SurveyVersion.findOne({
            surveyId: survey._id,
            version: body.version,
            publishedAt: { $lte: now },
        }, "_id snapshot").lean<{ _id: Types.ObjectId; snapshot: SurveySnapshot }>();
        if (!version?.snapshot) {
            return res.status(404).json({
                success: false, code: "SURVEY_VERSION_UNAVAILABLE", message: "גרסת הסקר אינה זמינה.",
            });
        }

        const result = validateSurveySubmission(version.snapshot, body.answers);
        if (!result.valid) {
            return res.status(422).json({
                success: false, code: "INVALID_SURVEY_ANSWERS", message: "יש לבדוק את התשובות ולנסות שוב.",
                questionIds: "invalidQuestionIds" in result ? result.invalidQuestionIds : undefined,
            });
        }

        const source = channel === undefined ? null : await SurveyChannel.findOne({
            surveyId: survey._id,
            code: channel,
        }, "_id").lean();

        const completedAt = new Date();
        if (!checkOpenSurvey(res, survey, completedAt)) return;

        const responseId = new Types.ObjectId();
        const event = notificationFields('surveys', String(responseId), String(survey._id));
        await SurveyResponse.create({
            ...(Object.keys(event).length ? { _id: responseId, ...event } : {}),
            surveyId: survey._id,
            versionId: version._id,
            attemptId: body.attemptId,
            channelId: source?._id,
            locale: version.snapshot.locale,
            completedAt,
            items: result.items,
        });
        return res.status(201).json({ success: true, data: { alreadySubmitted: false } });
    } catch (error) {
        if (isRecord(error) && error.code === 11000 && isRecord(error.keyPattern) &&
            error.keyPattern.surveyId === 1 && error.keyPattern.attemptId === 1) {
            return res.json({ success: true, data: { alreadySubmitted: true } });
        }
        return res.status(503).json({
            success: false, code: "SURVEY_TEMPORARILY_UNAVAILABLE", message: "לא ניתן להגיש את הסקר כרגע. נסו שוב בהמשך.",
        });
    }
});
