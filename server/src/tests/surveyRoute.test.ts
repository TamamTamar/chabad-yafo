import assert from "node:assert/strict";
import test from "node:test";
import { jaffaResidentsSurvey } from "../data/jaffaResidentsSurvey";
import { resolveSurveyRoute, type SurveyAnswers } from "../survey/resolveSurveyRoute";
import type { SurveyChapter } from "../survey/types";

function resolveResidentsRoute(answers: SurveyAnswers) {
    return resolveSurveyRoute(jaffaResidentsSurvey.chapters, answers);
}

function families(answers: SurveyAnswers) {
    const route = resolveResidentsRoute(answers);
    return route.chapters.find(chapter => chapter.id === "families-children-and-community")?.questionIds;
}

test("a household without children still sees the community question", () => {
    assert.deepEqual(families({ q04: "no" }), ["q27", "q27-reason"]);
    assert.deepEqual(families({}), ["q27", "q27-reason"]);
});

test("an ineligible age or a missing age skips the after-school questions", () => {
    assert.deepEqual(families({ q04: "yes", "q04-ages": ["0-3", "12-17"] }), ["q27", "q27-reason"]);
    assert.deepEqual(families({ q04: "yes" }), ["q27", "q27-reason"]);
    assert.deepEqual(families({ q04: "prefer-not-to-say", "q04-ages": ["7-11"] }), ["q27", "q27-reason"]);
});

test("either eligible age group shows the interest question before an answer is given", () => {
    for (const age of ["4-6", "7-11"]) {
        assert.deepEqual(families({ q04: "yes", "q04-ages": ["0-3", age] }), ["q23", "q27", "q27-reason"]);
    }
});

test("yes and maybe show questions 24–26, while no keeps only the interest and community questions", () => {
    for (const interest of ["yes", "maybe", "no"] as const) {
        const followUps = interest === "no" ? [] : ["q24", "q25", "q26"];
        assert.deepEqual(
            families({ q04: "yes", "q04-ages": ["7-11"], q23: interest }),
            ["q23", ...followUps, "q27", "q27-reason"],
        );
    }
});

test("editing an earlier answer clears hidden descendants and recalculates progress", () => {
    const draft = {
        q04: "yes", "q04-ages": ["4-6"], q23: "yes", q24: "2",
        q25: ["other"], "q25-other": "פירוט", q26: "free-only", q27: "yes",
    };
    const before = resolveResidentsRoute(draft);
    assert.equal(before.progress.answeredQuestions, 8);

    const notInterested = resolveResidentsRoute({ ...draft, q23: "no" });
    assert.deepEqual(notInterested.answers, { q04: "yes", "q04-ages": ["4-6"], q23: "no", q27: "yes" });

    const after = resolveResidentsRoute({ ...draft, q04: "no" });
    assert.deepEqual(after.answers, { q04: "no", q27: "yes" });
    assert.deepEqual(after.progress, {
        totalSteps: 7,
        totalQuestions: before.progress.totalQuestions - 6,
        answeredQuestions: 2,
    });
    assert.equal(draft["q25-other"], "פירוט");
    const reopened = resolveResidentsRoute({ ...after.answers, q04: "yes", "q04-ages": ["7-11"] });
    assert.equal(reopened.answers.q23, undefined);
});

test("an empty chapter is skipped and the remaining chapters retain contiguous steps", () => {
    const chapters: SurveyChapter[] = [
        { id: "start", title: "Start", questions: [
            { id: "gate", type: "single-choice", prompt: "Gate", options: [["yes", "Yes"], ["no", "No"]] },
        ] },
        { id: "optional", title: "Optional", questions: [
            { id: "detail", type: "text", prompt: "Detail", visibleWhen: { questionId: "gate", includesOption: "yes" } },
        ] },
        { id: "end", title: "End", questions: [{ id: "comment", type: "text", prompt: "Comment" }] },
    ];
    const route = resolveSurveyRoute(chapters, { gate: "no", detail: "stale", comment: " ", unknown: "stale" });
    assert.deepEqual(route.chapters.map(({ id, step }) => [id, step]), [["start", 1], ["end", 2]]);
    assert.deepEqual(route.progress, { totalSteps: 2, totalQuestions: 2, answeredQuestions: 1 });
    assert.deepEqual(route.answers, { gate: "no" });
});

test("cycles cannot hide in an unvisited OR branch", () => {
    const chapters: SurveyChapter[] = [{
        id: "cycle",
        title: "Cycle",
        questions: [
            { id: "gate", type: "single-choice", prompt: "Gate", options: [["yes", "Yes"]] },
            {
                id: "a", type: "single-choice", prompt: "A", options: [["yes", "Yes"]],
                visibleWhen: { any: [{ questionId: "gate", includesOption: "yes" }, { questionId: "b", includesOption: "yes" }] },
            },
            {
                id: "b", type: "single-choice", prompt: "B", options: [["yes", "Yes"]],
                visibleWhen: { questionId: "a", includesOption: "yes" },
            },
        ],
    }];
    assert.throws(() => resolveSurveyRoute(chapters, { gate: "yes" }), /Circular survey question dependency/);
});
