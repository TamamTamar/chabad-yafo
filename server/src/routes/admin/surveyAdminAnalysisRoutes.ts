import { Router, type Request } from "express";
import { Survey } from "../../models/Survey";
import { SurveyChannel } from "../../models/SurveyChannel";
import { SurveyResponse } from "../../models/SurveyResponse";
import { SurveyVersion } from "../../models/SurveyVersion";
import { surveyAnalysisProfiles } from "../../survey/surveyAnalysisProfiles";
import type { SurveyAnswer } from "../../survey/resolveSurveyRoute";
import type { SurveyQuestion } from "../../survey/types";
import { surveyQuestionFields } from "../../survey/validateSurveySubmission";
import { day, dateFields, positiveInteger, validId, publicResponseAnswers } from "./surveyAdminResponseRoutes";

import { Workbook } from "exceljs";
import type { Types } from "mongoose";
import type { SurveyChapter } from "../../survey/types";

export const surveyAdminAnalysisRoutes = Router({ mergeParams: true });
const textPageSize = 30;
const localDay = new Intl.DateTimeFormat("en-CA", { timeZone: dateFields.timezone, dateStyle: "short" });
const selections = (value: SurveyAnswer | undefined) => Array.isArray(value) ? value : value === undefined ? [] : [value];

function optionsFor(question: SurveyQuestion) {
    if ("options" in question) return question.options;
    if (question.type !== "rating") return [];
    return [
        ...Array.from({ length: question.max - question.min + 1 }, (_, index) => {
            const score = String(question.min + index);
            return [score, score] as const;
        }),
        question.extraOption,
    ];
}

function createDistribution(question: SurveyQuestion, textPage: number | null) {
    return {
        question,
        answered: 0, skipped: 0, not_shown: 0, not_recorded: 0,
        options: optionsFor(question).map(([id, label]) => ({
            id, label, count: 0,
            ranks: question.type === "ranking" ? Array<number>(question.maxSelections).fill(0) : [],
        })),
        texts: [] as string[],
        textPage,
    };
}

type Distribution = ReturnType<typeof createDistribution>;

function record(distribution: Distribution, item?: { state: "answered" | "skipped" | "not_shown"; value?: SurveyAnswer }) {
    const state = item?.state ?? "not_recorded";
    distribution[state]++;
    if (state !== "answered") return;
    if (distribution.question.type === "text") {
        const offset = ((distribution.textPage ?? 1) - 1) * textPageSize;
        if (typeof item?.value === "string" && (distribution.textPage === null || (distribution.answered > offset && distribution.texts.length < textPageSize))) {
            distribution.texts.push(item.value);
        }
        return;
    }
    [...new Set(selections(item?.value).map(String))].forEach((id, index) => {
        const option = distribution.options.find(entry => entry.id === id);
        if (!option) return;
        option.count++;
        if (index < option.ranks.length) option.ranks[index]++;
    });
}

function result({ question, options, ...stats }: Distribution) {
    return { ...stats, id: question.id, prompt: question.prompt, type: question.type,
        textPageCount: Math.ceil(stats.answered / textPageSize), options: options.map(({ label, count, ranks }) => ({ label, count, ranks })) };
}

function chapterFields(chapter: SurveyChapter) {
    return chapter.questions.flatMap(root => [...surveyQuestionFields(root)].map(field => ({
        field, prompt: field === root ? field.prompt : `${root.prompt} · ${field.prompt}`,
    })));
}

const completionDate = new Intl.DateTimeFormat("sv-SE", {
    timeZone: dateFields.timezone, dateStyle: "short", timeStyle: "medium",
});

function exportOpenAnswer(text: string) {
    return text
        .replace(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+/gi, "[כתובת דוא״ל הוסרה]")
        .replace(/(?<![\p{L}\d])(?:\+972[- .]?\(?0?\)?[- .]?|0)(?:[23489]|[57]\d)[- .]?\d{3}[- .]?\d{4}(?!\d)/gu, "[מספר טלפון הוסר]")
        .replace(/(תעודת זהות|ת[״"׳']?ז|מספר זהות)(\s*[:#-]?\s*)\d{8,9}(?!\d)/g, "$1$2[מספר זהות הוסר]");
}

surveyAdminAnalysisRoutes.get(["/", "/export"], async (req: Request<{ id: string }>, res) => {
    const { id } = req.params;
    if (!validId(id)) return res.status(404).json({ success: false, message: "הסקר לא נמצא." });
    const { channel, question } = req.query;
    const exporting = /^\/export\/?$/i.test(req.path);
    const exportMode = exporting ? req.query.mode : undefined;
    const from = day(req.query.from);
    const to = day(req.query.to);
    const versionNumber = positiveInteger(req.query.version);
    const textPage = positiveInteger(req.query.textPage);
    const rawSegments = req.query.segment;
    const segments = rawSegments === undefined ? [] : Array.isArray(rawSegments) ? rawSegments : [rawSegments];
    const invalid = () => res.status(400).json({ success: false, message: "הסינון אינו תקין לגרסת השאלון שנבחרה." });
    if ((exporting && exportMode !== "raw" && exportMode !== "summary") || from === undefined || to === undefined || (from && to && from > to) || versionNumber === undefined ||
        textPage === undefined || (textPage !== null && textPage > Math.floor(Number.MAX_SAFE_INTEGER / textPageSize)) ||
        (question !== undefined && typeof question !== "string") || segments.some(value => typeof value !== "string") ||
        (channel !== undefined && channel !== "" && channel !== "none" && (typeof channel !== "string" || !validId(channel)))) return invalid();

    try {
        const survey = await Survey.findById(id, "name slug activeVersionId").lean();
        if (!survey) return res.status(404).json({ success: false, message: "הסקר לא נמצא." });
        const surveyId = survey._id;
        const [versions, channels, total] = await Promise.all([
            SurveyVersion.find({ surveyId }, "version").sort({ version: -1 }).lean(),
            SurveyChannel.find({ surveyId }, "name").sort({ name: 1 }).lean(),
            SurveyResponse.countDocuments({ surveyId }),
        ]);
        const meta = { name: survey.name, total, versions: versions.map(entry => entry.version),
            channels: channels.map(entry => ({ id: String(entry._id), label: entry.name })) };
        const versionRef = versionNumber === null
            ? versions.find(entry => entry._id.equals(survey.activeVersionId)) ?? versions[0]
            : versions.find(entry => entry.version === versionNumber);
        if (!versionRef && versionNumber !== null) return invalid();
        const profile = surveyAnalysisProfiles.get(survey.slug);
        const chosenSegments = segments.map(value => {
            const [questionId, optionId] = String(value).split(":", 2);
            return [questionId, optionId] as const;
        });
        if (new Set(chosenSegments.map(([questionId]) => questionId)).size !== chosenSegments.length ||
            (exportMode && chosenSegments.length && versionNumber === null)) return invalid();

        const loadVersion = async (ref: NonNullable<typeof versionRef>) => {
            const version = await SurveyVersion.findOne({ _id: ref._id, surveyId }, "snapshot.chapters").orFail().lean();
            const questionById = new Map(version.snapshot.chapters.flatMap(chapter =>
                chapterFields(chapter).map(({ field }) => [field.id, field] as const)));
            const segmentFields = (profile?.segments ?? []).flatMap(field => {
                const definition = questionById.get(field.questionId);
                return definition && "options" in definition ? [{ ...field, options: definition.options }] : [];
            });
            const validSegments = chosenSegments.every(([questionId, optionId]) => segmentFields.some(field =>
                field.questionId === questionId && field.options.some(([option]) => option === optionId)));
            return { chapters: version.snapshot.chapters, questionById, segmentFields, validSegments };
        };

        const channelRef = channels.find(entry => String(entry._id) === channel);
        if (channel && channel !== "none" && !channelRef) return invalid();
        const names = new Map(channels.map(entry => [String(entry._id), entry.name]));
        const localDate = { $dateToString: dateFields };
        const bounds = [
            ...(from ? [{ $gte: [localDate, from] }] : []),
            ...(to ? [{ $lte: [localDate, to] }] : []),
        ];
        const responses = async function* (versionId: Types.ObjectId) {
            const cursor = SurveyResponse.find({
                surveyId, versionId,
                ...(channel === "none" ? { channelId: null } : channelRef ? { channelId: channelRef._id } : {}),
                ...(bounds.length ? { $expr: { $and: bounds } } : {}),
            }, "completedAt channelId items").sort({ completedAt: -1, _id: -1 }).lean().cursor();

            try {
                for await (const response of cursor) {
                    if (req.aborted || res.destroyed) return;
                    const items = new Map(response.items.map(item => [item.questionId, item]));
                    if (!chosenSegments.every(([questionId, option]) => {
                        const item = items.get(questionId);
                        return item?.state === "answered" && selections(item.value).includes(option);
                    })) continue;
                    yield { date: response.completedAt, channelName: names.get(String(response.channelId)) ?? "ללא ערוץ", items };
                }
            } finally {
                await cursor.close();
            }
        };

        if (exportMode) {
            const workbook = new Workbook();
            const refs = versionNumber === null ? versions : versionRef ? [versionRef] : [];
            if (!refs.length) workbook.addWorksheet("מידע", { views: [{ rightToLeft: true }] }).addRow(["טרם פורסמו גרסאות"]);
            for (const ref of refs) {
                const { chapters, validSegments } = await loadVersion(ref);
                if (!validSegments) return invalid();
                const fields = chapters.flatMap(chapter => chapterFields(chapter).map(question => ({ ...question, chapter: chapter.title })));
                const sheet = workbook.addWorksheet(`גרסה ${ref.version}`, { views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }] });
                if (exportMode === "raw") {
                    sheet.addRow(["תאריך הגשה (שעון ישראל)", "גרסה", "ערוץ הפצה", ...fields.map(({ chapter, prompt }) => `${chapter} · ${prompt}`)]);
                    for await (const { date, channelName, items } of responses(ref._id)) {
                        sheet.addRow([completionDate.format(date), ref.version, channelName, ...fields.map(({ field }) => {
                            const item = items.get(field.id);
                            if (!item) return "אין נתון";
                            if (item.state === "not_shown") return "לא הוצגה";
                            if (item.state === "skipped") return null;
                            if (field.type === "rating" && typeof item.value === "number") return item.value;
                            const answers = publicResponseAnswers(field, item.value);
                            if (field.type === "text") return exportOpenAnswer(answers[0] ?? "");
                            return field.type === "ranking"
                                ? answers.map((answer, index) => `${index + 1}. ${answer}`).join(" · ") : answers.join(" · ");
                        })]);
                    }
                    [26, 10, 23, ...fields.map(() => 38)].forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
                } else {
                    const distributions = fields.map(({ field }) => createDistribution(field, null));
                    for await (const { items } of responses(ref._id)) {
                        distributions.forEach(entry => record(entry, items.get(entry.question.id)));
                    }
                    sheet.addRow(["פרק", "שאלה", "סוג שורה", "אפשרות או תשובה פתוחה", "מקום בדירוג",
                        "מספר משיבים", "אחוז מהעונים", "ענו (מכנה)", "דילגו", "לא הוצגה", "אין נתון", "הערה"]);
                    distributions.forEach((entry, index) => {
                        const { chapter, prompt } = fields[index];
                        const base = [chapter, prompt];
                        const info = [entry.answered, entry.skipped, entry.not_shown, entry.not_recorded];
                        sheet.addRow([...base, "סיכום שאלה", null, null, null, null, ...info,
                            entry.question.type === "multiple-choice" ? "סכום האחוזים עשוי לעבור 100%" : null]);
                        const addOption = (type: string, label: string, count: number, rank: number | null) => {
                            sheet.addRow([...base, type, label, rank, count, entry.answered ? count / entry.answered : null, ...info]);
                        };
                        for (const option of entry.options) {
                            addOption("אפשרות", option.label, option.count, null);
                            option.ranks.forEach((count, rank) => addOption("מקום בדירוג", option.label, count, rank + 1));
                        }
                        for (const text of entry.texts) sheet.addRow([...base, "תשובה פתוחה", exportOpenAnswer(text)]);
                    });
                    [25, 45, 19, 45, 15, 16, 18, 16, 12, 14, 13, 32].forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
                    sheet.getColumn(7).numFmt = "0.0%";
                }
                sheet.getRow(1).font = { bold: true };
                sheet.getRow(1).alignment = { wrapText: true, vertical: "middle" };
            }
            if (res.destroyed) return;
            const file = await workbook.xlsx.writeBuffer();
            return res.attachment(`${survey.slug}-${exportMode}.xlsx`).send(Buffer.from(file));
        }

        if (!versionRef) return res.json({ success: true, data: { ...meta, version: null, filtered: 0, chapters: [], segments: [], overview: [], trend: [], question: null } });
        const { chapters, questionById, segmentFields, validSegments } = await loadVersion(versionRef);
        if (!validSegments) return invalid();
        const selectedQuestion = typeof question === "string" ? questionById.get(question) : undefined;
        if (question && !selectedQuestion) return invalid();
        const overview = selectedQuestion ? [] : (profile?.overview ?? []).flatMap(field => {
            const definition = questionById.get(field.questionId);
            return definition && definition.type !== "text" ? [{ label: field.label, distribution: createDistribution(definition, 1) }] : [];
        });
        const detail = selectedQuestion ? createDistribution(selectedQuestion, textPage ?? 1) : null;
        const distributions = detail ? [detail] : overview.map(entry => entry.distribution);
        let filtered = 0;
        const trend = new Map<string, number>();
        for await (const { date, items } of responses(versionRef._id)) {
            filtered++;
            if (!detail) {
                const key = localDay.format(date);
                trend.set(key, (trend.get(key) ?? 0) + 1);
            }
            distributions.forEach(entry => record(entry, items.get(entry.question.id)));
        }
        if (res.destroyed) return;
        return res.json({ success: true, data: {
            ...meta, version: versionRef.version, filtered, segments: segmentFields,
            chapters: chapters.map(chapter => ({
                id: chapter.id, title: chapter.title,
                questions: chapterFields(chapter).map(({ field, prompt }) => ({ id: field.id, prompt })),
            })),
            overview: overview.map(({ label, distribution }) => ({ label, distribution: result(distribution) })),
            trend: Array.from(trend, ([date, count]) => ({ date, count })).reverse(),
            question: detail && result(detail),
        } });
    } catch {
        return res.status(503).json({ success: false, message: exportMode ? "לא ניתן לייצא את התוצאות כרגע." : "לא ניתן לטעון את ניתוח התוצאות כרגע." });
    }
});
