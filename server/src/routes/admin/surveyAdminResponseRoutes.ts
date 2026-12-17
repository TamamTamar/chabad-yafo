import { Router, type Request } from "express";
import { Types } from "mongoose";
import { Survey } from "../../models/Survey";
import { SurveyChannel } from "../../models/SurveyChannel";
import { SurveyResponse } from "../../models/SurveyResponse";
import { SurveyVersion } from "../../models/SurveyVersion";
import type { SurveySnapshot } from "../../schemas/SurveySnapshotSchema";
import type { SurveyAnswer } from "../../survey/resolveSurveyRoute";
import type { SurveyQuestion } from "../../survey/types";
import { surveyQuestionFields } from "../../survey/validateSurveySubmission";

export const surveyAdminResponseRoutes = Router({ mergeParams: true });

const pageSize = 30;
export const validId = (id: string) => /^[a-f0-9]{24}$/i.test(id);
export const dateFields = { format: "%Y-%m-%d", date: "$completedAt", timezone: "Asia/Jerusalem" } as const;

export function day(value: unknown) {
    if (value === undefined || value === "") return null;
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : undefined;
}

export function positiveInteger(value: unknown) {
    if (value === undefined || value === "") return null;
    if (typeof value !== "string" || !/^\d+$/.test(value)) return undefined;
    const result = Number(value);
    return Number.isSafeInteger(result) && result >= 1 ? result : undefined;
}

export function publicResponseAnswers(question: SurveyQuestion, value: SurveyAnswer | undefined): string[] {
    if (value === undefined) return [];
    if (question.type === "text") return typeof value === "string" ? [value] : [];
    if (question.type === "rating") {
        return [typeof value === "number" ? String(value) : question.extraOption[1]];
    }
    const labels = new Map(question.options);
    const choices = typeof value === "string" ? [value] : Array.isArray(value) ? value : [];
    return choices.map(id => labels.get(id) ?? "אפשרות שאינה זמינה");
}

surveyAdminResponseRoutes.get("/", async (req: Request<{ id: string }>, res) => {
    const { id } = req.params;
    if (!validId(id)) return res.status(404).json({ success: false, message: "הסקר לא נמצא." });

    const from = day(req.query.from);
    const to = day(req.query.to);
    const version = positiveInteger(req.query.version);
    const page = positiveInteger(req.query.page);
    const channel = req.query.channel;
    if (from === undefined || to === undefined || (from && to && from > to) || version === undefined ||
        page === undefined || (page !== null && page > Math.floor(Number.MAX_SAFE_INTEGER / pageSize)) ||
        (channel !== undefined && channel !== "" && channel !== "none" && (typeof channel !== "string" || !validId(channel)))) {
        return res.status(400).json({ success: false, message: "הסינון אינו תקין. בדקו את טווח התאריכים ואת הפרטים שנבחרו." });
    }

    try {
        const survey = await Survey.findById(id, "name").lean();
        if (!survey) return res.status(404).json({ success: false, message: "הסקר לא נמצא." });
        const surveyId = survey._id;
        const [versions, channels, total] = await Promise.all([
            SurveyVersion.find({ surveyId }, "_id version").sort({ version: -1 }).lean(),
            SurveyChannel.find({ surveyId }, "_id name").sort({ name: 1 }).lean(),
            SurveyResponse.countDocuments({ surveyId }),
        ]);
        const versionById = new Map(versions.map(item => [String(item._id), Number(item.version)]));
        const channelById = new Map(channels.map(item => [String(item._id), item.name]));
        const matchingVersion = version === null ? null : versions.find(item => item.version === version);
        const matchingChannel = typeof channel === "string" && validId(channel)
            ? channels.find(item => String(item._id) === channel) : null;

        const localDate = { $dateToString: dateFields };
        const dateBounds = [
            ...(from ? [{ $gte: [localDate, from] }] : []),
            ...(to ? [{ $lte: [localDate, to] }] : []),
        ];
        const filter = {
            surveyId,
            ...(version === null ? {} : { versionId: matchingVersion?._id ?? null }),
            ...(channel === "none" ? { channelId: null } : matchingChannel ? { channelId: matchingChannel._id } : {}),
            ...(dateBounds.length ? { $expr: { $and: dateBounds } } : {}),
        };
        const validScope = (version === null || Boolean(matchingVersion)) &&
            (!channel || channel === "none" || Boolean(matchingChannel));
        const filtered = validScope ? await SurveyResponse.countDocuments(filter) : 0;
        const pageCount = Math.max(1, Math.ceil(filtered / pageSize));
        const currentPage = Math.min(page ?? 1, pageCount);
        const records = filtered ? await SurveyResponse.find(filter, "_id completedAt versionId channelId")
            .sort({ completedAt: -1, _id: -1 }).skip((currentPage - 1) * pageSize).limit(pageSize).lean() : [];

        return res.json({ success: true, data: {
            name: survey.name, total, filtered, page: currentPage, pageCount,
            versions: versions.map(item => Number(item.version)),
            channels: channels.map(item => ({ id: String(item._id), label: item.name })),
            submissions: records.map(item => ({
                id: String(item._id), completedAt: item.completedAt,
                version: versionById.get(String(item.versionId)) ?? null,
                channel: channelById.get(String(item.channelId)) ?? null,
            })),
        } });
    } catch {
        return res.status(503).json({ success: false, message: "לא ניתן לטעון את ההגשות כרגע." });
    }
});

surveyAdminResponseRoutes.get("/:responseId", async (req: Request<{ id: string; responseId: string }>, res) => {
    const { id, responseId } = req.params;
    const missing = () => res.status(404).json({ success: false, message: "ההגשה לא נמצאה." });
    if (!validId(id) || !validId(responseId)) return missing();

    try {
        const surveyId = new Types.ObjectId(id);
        const response = await SurveyResponse.findOne({ _id: responseId, surveyId }, "completedAt versionId channelId items").lean();
        if (!response) return missing();
        const [version, channel] = await Promise.all([
            SurveyVersion.findOne({ _id: response.versionId, surveyId }, "version snapshot.chapters")
                .lean<{ version: number; snapshot: Pick<SurveySnapshot, "chapters"> }>(),
            response.channelId ? SurveyChannel.findOne({ _id: response.channelId, surveyId }, "name").lean() : null,
        ]);
        if (!version?.snapshot) return res.status(409).json({ success: false, message: "גרסת השאלון של ההגשה אינה זמינה." });

        const answers = new Map(response.items.map(item => [item.questionId, item]));
        return res.json({ success: true, data: {
            completedAt: response.completedAt, version: version.version, channel: channel?.name ?? null,
            chapters: version.snapshot.chapters.map(chapter => ({
                id: chapter.id, title: chapter.title,
                questions: chapter.questions.flatMap(root => [...surveyQuestionFields(root)].map(question => {
                    const item = answers.get(question.id);
                    return {
                        id: question.id, prompt: question.prompt, state: item?.state ?? "not_recorded",
                        ranked: question.type === "ranking",
                        answers: item?.state === "answered" ? publicResponseAnswers(question, item.value) : [],
                    };
                })),
            })),
        } });
    } catch {
        return res.status(503).json({ success: false, message: "לא ניתן לטעון את פרטי ההגשה כרגע." });
    }
});
