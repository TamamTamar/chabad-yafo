import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import express from "express";
import { jaffaResidentsSurvey } from "../data/jaffaResidentsSurvey";
import { Survey } from "../models/Survey";
import { SurveyChannel } from "../models/SurveyChannel";
import { SurveyVersion } from "../models/SurveyVersion";
import { surveyPublicRoutes } from "../routes/surveyPublicRoutes";

const activeSurvey = {
    _id: "survey-id",
    activeVersionId: "version-id",
    status: "active",
    name: "internal survey name",
    draft: { title: "unpublished title" },
};
const past = new Date("2000-01-01T00:00:00Z");
const future = new Date("2100-01-01T00:00:00Z");

function query(result: unknown) {
    return { lean: async () => result };
}

async function requestSurvey(t: TestContext) {
    const app = express();
    app.use("/api/surveys", surveyPublicRoutes);
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve));
    t.after(() => new Promise<void>((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
    }));

    const address = server.address();
    assert(address && typeof address !== "string");
    return async (path = "/jaffa-residents", method = "GET") => {
        const response = await fetch(`http://127.0.0.1:${address.port}/api/surveys${path}`, { method });
        const body: unknown = response.headers.get("content-type")?.includes("application/json")
            ? await response.json()
            : await response.text();
        return { status: response.status, cacheControl: response.headers.get("cache-control"), body };
    };
}

test("returns only public questionnaire fields from the active published snapshot", async t => {
    t.mock.method(Survey, "findOne", (filter: object, projection: string) => {
        assert.deepEqual(filter, { slug: "jaffa-residents" });
        assert.equal(projection, "_id status activeVersionId opensAt closesAt measureAbandonment");
        return query({ ...activeSurvey, opensAt: past, closesAt: future });
    });
    t.mock.method(SurveyVersion, "findOne", (filter: object, projection: string) => {
        assert.deepEqual(filter, {
            _id: activeSurvey.activeVersionId, surveyId: activeSurvey._id,
            publishedAt: { $lte: (filter as { publishedAt: { $lte: Date } }).publishedAt.$lte },
        });
        assert((filter as { publishedAt: { $lte: Date } }).publishedAt.$lte instanceof Date);
        assert.equal(projection, "-_id version snapshot");
        const chapters = jaffaResidentsSurvey.chapters.map(chapter => ({
            ...chapter, internalNote: "private",
            questions: chapter.questions.map(question => ({ ...question, internalNote: "private" })),
        }));
        return query({
            _id: "version-id", version: 3, publishedAt: past,
            snapshot: {
                ...jaffaResidentsSurvey, chapters, introduction: "פתיח", completionMessage: "תודה",
                internalNote: "private", responses: [],
            },
        });
    });
    const channelLookup = t.mock.method(SurveyChannel, "findOne", (filter: object, projection: string) => {
        assert.deepEqual(filter, { surveyId: activeSurvey._id, code: "whatsapp" });
        assert.equal(projection, "-_id code");
        return query({ code: "whatsapp", _id: "channel-id", name: "private" });
    });

    const get = await requestSurvey(t);
    const response = await get("/jaffa-residents?channel=whatsapp");
    const { locale, direction, title, allowSkipping, chapters } = jaffaResidentsSurvey;
    assert.deepEqual(response, {
        status: 200,
        cacheControl: "no-store",
        body: {
            success: true,
            data: {
                slug: "jaffa-residents", version: 3, channel: "whatsapp", measureAbandonment: false, locale, direction, title,
                introduction: "פתיח", completionMessage: "תודה", allowSkipping, chapters: structuredClone(chapters),
            },
        },
    });
    assert.equal(channelLookup.mock.callCount(), 1);
    assert.equal((await get("/jaffa-residents", "POST")).status, 404);
});

test("missing surveys, drafts and surveys with no active version are equally unavailable", async t => {
    for (const record of [null, { ...activeSurvey, status: "draft" }, { ...activeSurvey, activeVersionId: undefined }]) {
        const lookup = t.mock.method(Survey, "findOne", () => query(record));
        const versionLookup = t.mock.method(SurveyVersion, "findOne", () => query(null));
        const get = await requestSurvey(t);
        assert.deepEqual(await get(), {
            status: 404, cacheControl: "no-store",
            body: { success: false, code: "SURVEY_UNAVAILABLE", message: "הסקר אינו זמין." },
        });
        assert.equal(versionLookup.mock.callCount(), 0);
        lookup.mock.restore();
        versionLookup.mock.restore();
    }
});

test("status and opening/closing dates gate public access before reading the snapshot", async t => {
    const versionLookup = t.mock.method(SurveyVersion, "findOne", () => query(null));
    const get = await requestSurvey(t);
    for (const [record, status, code] of [
        [{ ...activeSurvey, opensAt: future }, 403, "SURVEY_NOT_OPEN"],
        [{ ...activeSurvey, status: "closed" }, 410, "SURVEY_CLOSED"],
        [{ ...activeSurvey, closesAt: past }, 410, "SURVEY_CLOSED"],
    ] as const) {
        const lookup = t.mock.method(Survey, "findOne", () => query(record));
        const response = await get();
        assert.equal(response.status, status);
        assert.equal(response.cacheControl, "no-store");
        assert.equal((response.body as { code: string }).code, code);
        lookup.mock.restore();
    }
    assert.equal(versionLookup.mock.callCount(), 0);
});

test("a missing, foreign or unpublished referenced version has no public fallback", async t => {
    t.mock.method(Survey, "findOne", () => query(activeSurvey));
    const versionLookup = t.mock.method(SurveyVersion, "findOne", () => query(null));
    const get = await requestSurvey(t);
    assert.equal((await get()).status, 404);
    assert.equal(versionLookup.mock.callCount(), 1);
});

test("omitted and unknown channel codes permit an unattributed read", async t => {
    t.mock.method(Survey, "findOne", () => query(activeSurvey));
    t.mock.method(SurveyVersion, "findOne", () => query({ version: 3, snapshot: jaffaResidentsSurvey }));
    const channelLookup = t.mock.method(SurveyChannel, "findOne", () => query(null));
    const get = await requestSurvey(t);

    for (const path of ["/jaffa-residents", "/jaffa-residents?channel=unknown"]) {
        const response = await get(path);
        assert.equal(response.status, 200);
        assert.equal((response.body as { data: { channel: null } }).data.channel, null);
    }
    assert.equal(channelLookup.mock.callCount(), 1);
});

test("malformed parameters are rejected without a model read", async t => {
    const lookup = t.mock.method(Survey, "findOne", () => query(null));
    const get = await requestSurvey(t);
    for (const path of ["/INVALID", "/jaffa-residents?channel=", "/jaffa-residents?channel=a&channel=b", "/jaffa-residents?channel[code]=a"]) {
        assert.equal((await get(path)).status, 400);
    }
    assert.equal(lookup.mock.callCount(), 0);
});

test("a model failure returns a generic unavailable response", async t => {
    t.mock.method(Survey, "findOne", () => { throw new Error("private database detail"); });
    const get = await requestSurvey(t);
    assert.deepEqual(await get(), {
        status: 503, cacheControl: "no-store",
        body: {
            success: false, code: "SURVEY_TEMPORARILY_UNAVAILABLE",
            message: "לא ניתן לטעון את הסקר כרגע. נסו שוב בהמשך.",
        },
    });
});
