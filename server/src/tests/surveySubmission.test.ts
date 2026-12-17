import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { type TestContext } from "node:test";
import express from "express";
import { jaffaResidentsSurvey } from "../data/jaffaResidentsSurvey";
import { Survey } from "../models/Survey";
import { SurveyChannel } from "../models/SurveyChannel";
import { SurveyResponse } from "../models/SurveyResponse";
import { SurveyVersion } from "../models/SurveyVersion";
import { surveyPublicRoutes } from "../routes/surveyPublicRoutes";
import { validateSurveySubmission } from "../survey/validateSurveySubmission";
import type { SurveyResponseItem } from "../survey/validateSurveySubmission";

const survey = { _id: "survey-id", status: "active", activeVersionId: "current-version-id" };
let nextClient = 1;

function query(value: unknown) {
    return { lean: async () => value };
}

async function wire(t: TestContext) {
    const app = express();
    app.set("trust proxy", 1);
    app.use(express.json());
    app.use("/api/surveys", surveyPublicRoutes);

    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve, reject) => {
        server.once("listening", resolve);
        server.once("error", reject);
    });
    t.after(() => new Promise<void>((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
    }));
    const address = server.address();
    assert(address && typeof address !== "string");
    const client = `192.0.2.${nextClient++}`;

    return async (body: unknown, channel?: string, contentType = "application/json") => {
        const search = channel === undefined ? "" : `?channel=${encodeURIComponent(channel)}`;
        const response = await fetch(`http://127.0.0.1:${address.port}/api/surveys/jaffa-residents/responses${search}`, {
            method: "POST",
            headers: { "Content-Type": contentType, "X-Forwarded-For": client },
            body: JSON.stringify(body),
        });
        return { status: response.status, headers: response.headers, body: await response.json() };
    };
}

function mockOpenSurvey(t: TestContext) {
    t.mock.method(Survey, "findOne", () => query(survey));
    return t.mock.method(SurveyVersion, "findOne", () => query({
        _id: survey.activeVersionId, snapshot: jaffaResidentsSurvey,
    }));
}

function submission(answers: Record<string, unknown> = {}, version = 2) {
    return { version, attemptId: randomUUID(), answers };
}

test("stores only completed answers with their version, channel and question states", async t => {
    mockOpenSurvey(t);
    t.mock.method(SurveyChannel, "findOne", (filter: object) => {
        assert.deepEqual(filter, { surveyId: survey._id, code: "whatsapp" });
        return query({ _id: "channel-id" });
    });
    const writes: { completedAt: Date; items: SurveyResponseItem[]; [key: string]: unknown }[] = [];
    t.mock.method(SurveyResponse, "create", async (record: typeof writes[number]) => { writes.push(record); });
    const post = await wire(t);
    const payload = submission({
        q01: ["work", "residence"], q04: "yes", "q04-ages": ["7-11"], q23: "maybe", q24: "2",
        q15: 5, q29: ["parking", "near-public-transport", "close-to-home"], q36: "  הערה  ",
    });

    const result = await post({ ...payload, ipAddress: "192.0.2.7" }, "whatsapp");
    assert.equal(result.status, 201);
    assert.equal(result.headers.get("cache-control"), "no-store");
    assert.deepEqual(result.body, { success: true, data: { alreadySubmitted: false } });
    assert.equal(writes.length, 1);
    const { items, completedAt, ...record } = writes[0];
    assert(completedAt instanceof Date);
    assert.deepEqual(record, {
        surveyId: survey._id, versionId: survey.activeVersionId, attemptId: payload.attemptId,
        channelId: "channel-id", locale: "he",
    });
    const byId = new Map(items.map(item => [item.questionId, item]));
    assert.deepEqual(byId.get("q24"), { questionId: "q24", state: "answered", value: "2" });
    assert.deepEqual(byId.get("q29"), { questionId: "q29", state: "answered", value: payload.answers.q29 });
    assert.deepEqual(byId.get("q36"), { questionId: "q36", state: "answered", value: "הערה" });
    assert.deepEqual(byId.get("q27"), { questionId: "q27", state: "skipped" });
    assert.deepEqual(byId.get("q06-other"), { questionId: "q06-other", state: "not_shown" });
});

test("rejects invalid values before writing a response", async t => {
    mockOpenSurvey(t);
    const create = t.mock.method(SurveyResponse, "create", async () => {});
    const post = await wire(t);
    for (const answers of [
        { q02: "unknown-option" },
        { q02: ["old-jaffa"] },
        { q15: 6 },
        { q15: 2.5 },
        { q06: ["none", "library"] },
        { q01: ["work", "work"] },
        { q29: ["parking", "close-to-home", "near-shops", "accessible"] },
        { q29: ["parking", "parking"] },
        { q29: ["invalid"] },
        { q36: { text: "incompatible" } },
        { q36: "a".repeat(4001) },
        { q99: "unexpected" },
        { q04: ["yes"], "q04-ages": ["7-11"], q23: "yes" },
    ]) {
        const response = await post(submission(answers));
        assert.equal(response.status, 422, JSON.stringify(answers).slice(0, 150));
        assert.equal(response.body.code, "INVALID_SURVEY_ANSWERS");
    }
    assert.equal(create.mock.callCount(), 0);
});

test("discards hidden answers and their descendants, including stale invalid values", async t => {
    mockOpenSurvey(t);
    const create = t.mock.method(SurveyResponse, "create", async (record: { items: SurveyResponseItem[] }) => record);
    const post = await wire(t);
    assert.equal((await post(submission({
        q04: "no", "q04-ages": ["7-11"], q23: "yes", q24: 999, q25: ["other"],
        "q25-other": "פירוט ישן", q26: "free-only", q27: "no",
    }))).status, 201);

    const items = create.mock.calls[0].arguments[0].items;
    assert(items);
    for (const id of ["q04-ages", "q23", "q24", "q25", "q25-other", "q26"]) {
        assert.deepEqual(items.find(item => item.questionId === id), { questionId: id, state: "not_shown" });
    }
    assert.deepEqual(items.find(item => item.questionId === "q27"), { questionId: "q27", state: "answered", value: "no" });
});

test("treats the unique-index race as an already submitted response", async t => {
    mockOpenSurvey(t);
    const saved = new Set<string>();
    t.mock.method(SurveyResponse, "create", async (record: { attemptId: string }) => {
        if (saved.has(record.attemptId)) {
            throw Object.assign(new Error("duplicate"), { code: 11000, keyPattern: { surveyId: 1, attemptId: 1 } });
        }
        saved.add(record.attemptId);
    });
    const post = await wire(t);
    const payload = submission();
    const responses = await Promise.all([post(payload), post(payload)]);
    assert.deepEqual(responses.map(result => result.status).sort(), [200, 201]);
    assert.deepEqual(responses.find(result => result.status === 200)?.body, {
        success: true, data: { alreadySubmitted: true },
    });
    assert.equal(saved.size, 1);
});

test("uses the requested historical snapshot within the open survey and ignores unrecognized channels", async t => {
    t.mock.method(Survey, "findOne", () => query(survey));
    const oldSnapshot = {
        locale: "he",
        allowSkipping: true,
        chapters: [{ id: "old", title: "ישן", questions: [
            { id: "q01", type: "single-choice", prompt: "גרסה קודמת", options: [["old-option", "אפשרות קודמת"]] },
        ] }],
    };
    const versionLookup = t.mock.method(SurveyVersion, "findOne", (filter: {
        surveyId: string; version: number; publishedAt: { $lte: Date };
    }) => {
        assert.equal(filter.surveyId, survey._id);
        assert(filter.publishedAt.$lte instanceof Date);
        return query(filter.version === 1 ? { _id: "old-version-id", snapshot: oldSnapshot } : null);
    });
    t.mock.method(SurveyChannel, "findOne", () => query(null));
    const create = t.mock.method(SurveyResponse, "create", async (record: object) => record);
    const post = await wire(t);
    assert.equal((await post(submission({ q01: "old-option" }, 1), "not-configured")).status, 201);
    const stored = create.mock.calls[0].arguments[0];
    assert(stored && "versionId" in stored && stored.versionId === "old-version-id");
    assert("channelId" in stored && stored.channelId === undefined);
    assert.equal((await post(submission({}, 9))).status, 404);
    assert.equal(versionLookup.mock.callCount(), 2);
    assert.equal(create.mock.callCount(), 1);
});

test("rejects a closed survey or expired window before loading versions or writing", async t => {
    const version = t.mock.method(SurveyVersion, "findOne", () => query(null));
    const create = t.mock.method(SurveyResponse, "create", async () => {});
    const post = await wire(t);
    for (const record of [{ ...survey, status: "closed" }, { ...survey, closesAt: new Date(0) }]) {
        const lookup = t.mock.method(Survey, "findOne", () => query(record));
        const result = await post(submission());
        assert.equal(result.status, 410);
        assert.equal(result.body.code, "SURVEY_CLOSED");
        lookup.mock.restore();
    }
    assert.equal(version.mock.callCount(), 0);
    assert.equal(create.mock.callCount(), 0);
});

test("checks request format and rate limits submission bursts before reading models", async t => {
    const lookup = t.mock.method(Survey, "findOne", () => query(null));
    const post = await wire(t);
    assert.equal((await post(submission(), undefined, "text/plain")).status, 415);
    assert.equal((await post({ ...submission(), attemptId: "not-a-uuid" })).status, 400);
    for (let count = 0; count < 18; count++) {
        assert.equal((await post({})).status, 400);
    }
    const limited = await post(submission());
    assert.equal(limited.status, 429);
    assert(limited.headers.get("retry-after"));
    assert.equal(limited.headers.get("cache-control"), "no-store");
    assert.equal(lookup.mock.callCount(), 0);
});

test("skipping honors the published setting and permits genuinely omitted answers", () => {
    const snapshot = { chapters: [{ id: "one", title: "פרק", questions: [
        { id: "text", type: "text" as const, prompt: "שאלה" },
    ] }] };
    assert.deepEqual(validateSurveySubmission({ ...snapshot, allowSkipping: true }, { text: " " }), {
        valid: true, items: [{ questionId: "text", state: "skipped" }],
    });
    assert.deepEqual(validateSurveySubmission({ ...snapshot, allowSkipping: false }, {}), {
        valid: false, invalidQuestionIds: ["text"],
    });
});
