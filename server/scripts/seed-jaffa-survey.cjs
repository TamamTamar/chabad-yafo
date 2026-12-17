const mongoose = require('mongoose');
const { connectDB } = require('../dist/config/connectDB');
const { mongoConnectionPolicy } = require('../dist/config/mongoSafety');
const { jaffaResidentsSurvey } = require('../dist/data/jaffaResidentsSurvey');
const { Survey } = require('../dist/models/Survey');
const { SurveyVersion } = require('../dist/models/SurveyVersion');
const { SurveyAttempt } = require('../dist/models/SurveyAttempt');
const { SurveyChannel } = require('../dist/models/SurveyChannel');
const { SurveyResponse } = require('../dist/models/SurveyResponse');

async function seedJaffaSurvey() {
    if (process.env.NODE_ENV !== 'development' || mongoConnectionPolicy().managed?.mode !== 'development') {
        throw new Error('Jaffa survey seed requires the managed development database');
    }

    await connectDB();
    await Survey.createIndexes();
    await SurveyVersion.createIndexes();
    await SurveyResponse.createIndexes();
    await SurveyAttempt.createIndexes();
    await SurveyChannel.createIndexes();

    const { id: slug, title, locale, direction, allowSkipping, chapters } = jaffaResidentsSurvey;
    const survey = await Survey.findOne({ slug }) ?? await Survey.findOneAndUpdate({ slug }, {
        $setOnInsert: { name: 'הבית של צבי', status: 'draft' },
    }, { upsert: true, returnDocument: 'after', runValidators: true });

    if (!survey.activeVersionId && survey.status === 'draft') {
        const key = { surveyId: survey._id, version: 1 };
        let version = await SurveyVersion.findOne(key);
        if (!version) {
            try {
                version = await SurveyVersion.create({
                    ...key,
                    publishedAt: new Date(),
                    snapshot: {
                        title, locale, direction, allowSkipping, chapters,
                        completionMessage: 'תודה שהקדשת מזמנך לענות על השאלון.',
                    },
                });
            } catch (error) {
                if (error?.code !== 11000) throw error;
                version = await SurveyVersion.findOne(key);
                if (!version) throw error;
            }
        }

        // A retry repairs an interrupted initial activation without replacing a published version.
        await Survey.updateOne({ _id: survey._id, status: 'draft', activeVersionId: null }, {
            $set: { status: 'active', activeVersionId: version._id },
        });
    }

    const current = await Survey.findById(survey._id, 'status activeVersionId').lean();
    console.log(`Jaffa residents survey: ${current.status}, active version ${current.activeVersionId ? 'present' : 'absent'}`);
}

seedJaffaSurvey()
    .catch(error => {
        console.error('Failed to seed Jaffa residents survey:', error.message);
        process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
