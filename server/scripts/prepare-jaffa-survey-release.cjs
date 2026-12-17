// Creates survey indexes and stages the approved questionnaire as an unpublished draft.
const mongoose = require('mongoose');
const { connectDB } = require('../dist/config/connectDB');
const { mongoConnectionPolicy } = require('../dist/config/mongoSafety');
const { jaffaResidentsSurvey } = require('../dist/data/jaffaResidentsSurvey');
const { Survey } = require('../dist/models/Survey');
const { SurveyVersion } = require('../dist/models/SurveyVersion');
const { SurveyResponse } = require('../dist/models/SurveyResponse');
const { SurveyAttempt } = require('../dist/models/SurveyAttempt');
const { SurveyChannel } = require('../dist/models/SurveyChannel');
const { validateSurveyDraft } = require('../dist/survey/validateSurveyDraft');

async function prepareRelease() {
    const target = mongoConnectionPolicy();
    if (target.managed?.mode !== 'development' && !process.argv.includes('--approved-survey-preparation')) {
        throw new Error('Survey release preparation requires explicit approval');
    }

    const { id: slug, title, locale, direction, allowSkipping, chapters } = jaffaResidentsSurvey;
    const draft = {
        title, locale, direction, allowSkipping, chapters: validateSurveyDraft(chapters, []),
        completionMessage: 'תודה שהקדשת מזמנך לענות על השאלון.',
    };
    await connectDB();
    for (const model of [Survey, SurveyVersion, SurveyResponse, SurveyAttempt, SurveyChannel]) {
        await model.createIndexes();
    }
    const result = await Survey.updateOne(
        { slug },
        { $setOnInsert: {
            name: 'הבית של צבי', status: 'draft', measureAbandonment: false, draft,
            createdAt: new Date(), updatedAt: new Date(),
        } },
        { upsert: true, timestamps: false, runValidators: true },
    );
    console.log(result.upsertedCount ? 'Survey draft staged' : 'Existing survey preserved');
}

prepareRelease()
    .catch(error => {
        console.error('Survey preparation failed:', error.code ?? error.name);
        process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
