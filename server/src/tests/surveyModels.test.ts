import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import mongoose from "mongoose";
import { jaffaResidentsSurvey } from "../data/jaffaResidentsSurvey";
import { Survey } from "../models/Survey";
import { SurveyAttempt } from "../models/SurveyAttempt";
import { SurveyChannel } from "../models/SurveyChannel";
import { SurveyResponse } from "../models/SurveyResponse";
import { SurveyVersion } from "../models/SurveyVersion";

const surveyId = new mongoose.Types.ObjectId();
const versionId = new mongoose.Types.ObjectId();
const attemptId = randomUUID();
const now = new Date("2026-12-17T10:00:00Z");

const snapshot = {
    locale: jaffaResidentsSurvey.locale,
    direction: jaffaResidentsSurvey.direction,
    title: jaffaResidentsSurvey.title,
    allowSkipping: jaffaResidentsSurvey.allowSkipping,
    chapters: jaffaResidentsSurvey.chapters,
};

const publishedVersion = { surveyId, version: 1, publishedAt: now, snapshot };
const response = {
    surveyId, versionId, attemptId, locale: "he", completedAt: now,
    items: [
        { questionId: "q01", state: "answered", value: ["residence", "work"] },
        { questionId: "q02", state: "skipped" },
        { questionId: "q23", state: "not_shown" },
    ],
};

test("an editable draft and a published snapshot are separate and preserve question and option IDs", async () => {
    const survey = new Survey({ slug: "jaffa-residents", name: "Jaffa residents", draft: snapshot });
    const version = new SurveyVersion(publishedVersion);
    await survey.validate();
    await version.validate();

    assert.equal(survey.status, "draft");
    assert.equal(survey.activeVersionId, undefined);
    survey.draft!.title = "Edited draft";
    const published = version.toObject().snapshot;
    assert(published);
    assert.equal(published.title, jaffaResidentsSurvey.title);
    assert.deepEqual(published.chapters, jaffaResidentsSurvey.chapters);
    await assert.rejects(new SurveyVersion({ ...publishedVersion, publishedAt: undefined }).validate(), /publishedAt/);
});

test("published version updates and replacements are rejected before reaching MongoDB", async () => {
    const existing = SurveyVersion.hydrate({ _id: versionId, ...publishedVersion });
    existing.markModified("snapshot.chapters");
    await assert.rejects(existing.save(), /Published survey versions cannot be updated/);
    await assert.rejects(
        SurveyVersion.updateOne({ _id: versionId }, { $set: { "snapshot.title": "Changed" } }).exec(),
        /Published survey versions cannot be updated/,
    );
    await assert.rejects(
        SurveyVersion.replaceOne({ _id: versionId }, publishedVersion).exec(),
        /Published survey versions cannot be updated/,
    );
    await assert.rejects(
        SurveyVersion.bulkWrite([{
            updateOne: { filter: { _id: versionId }, update: { $set: { "snapshot.title": "Changed" } } },
        }]),
        /Published survey versions cannot be updated/,
    );
});

test("responses require a version and completion timestamp and distinguish answer states", async () => {
    await new SurveyResponse(response).validate();
    await assert.rejects(new SurveyResponse({ ...response, versionId: undefined }).validate(), /versionId/);
    await assert.rejects(new SurveyResponse({ ...response, completedAt: undefined }).validate(), /completedAt/);
    await assert.rejects(new SurveyResponse({ ...response, items: [] }).validate(), /items/);
    await assert.rejects(new SurveyResponse({
        ...response,
        items: [response.items[0], response.items[0]],
    }).validate(), /items/);

    for (const item of [
        { questionId: "q02", state: "skipped", value: "old-town" },
        { questionId: "q23", state: "not_shown", value: "yes" },
        { questionId: "q01", state: "answered" },
        { questionId: "q01", state: "answered", value: { unsolicited: "object" } },
    ]) {
        await assert.rejects(new SurveyResponse({ ...response, items: [item] }).validate(), /items\.0\.value/);
    }
});

test("anonymous attempts accept chapter activity but reject answers and identifying fields", async () => {
    const attempt = {
        surveyId, versionId, attemptId, lastChapterId: "jaffa-connection", startedAt: now, lastActivityAt: now,
    };
    await new SurveyAttempt(attempt).validate();
    await assert.rejects(new SurveyAttempt({ ...attempt, attemptId: "user@example.com" }).validate(), /attemptId/);
    assert.throws(() => new SurveyAttempt({ ...attempt, answers: { q01: "work" } }), /strict mode/);
    assert.throws(() => new SurveyAttempt({ ...attempt, ipAddress: "192.0.2.1" }), /strict mode/);
    assert.throws(() => new SurveyResponse({ ...response, email: "user@example.com" }), /strict mode/);
});

test("scoped unique indexes are declared without enabling index or collection creation", async () => {
    const models = [
        { schema: Survey.schema, key: { slug: 1 } },
        { schema: SurveyVersion.schema, key: { surveyId: 1, version: 1 } },
        { schema: SurveyResponse.schema, key: { surveyId: 1, attemptId: 1 } },
        { schema: SurveyAttempt.schema, key: { surveyId: 1, attemptId: 1 } },
        { schema: SurveyChannel.schema, key: { surveyId: 1, code: 1 } },
    ];

    for (const { schema, key } of models) {
        assert.equal(schema.get("autoCreate"), false);
        assert.equal(schema.get("autoIndex"), false);
        const uniqueIndexes = schema.indexes().filter(([, options]) => options.unique);
        assert.deepEqual(uniqueIndexes.map(([index]) => index), [key]);
    }

    await new SurveyChannel({ surveyId, code: "whatsapp", name: "WhatsApp" }).validate();
    assert.equal(mongoose.connection.readyState, 0);
});
