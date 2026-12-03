const mongoose = require('mongoose');
const { connectDB } = require('../dist/config/connectDB');
const { mongoConnectionPolicy } = require('../dist/config/mongoSafety');
const { Campaign } = require('../dist/models/Campaign');
const { CampaignItem } = require('../dist/models/CampaignItem');

const activities = [
    {
        title: 'הדלקות מרכזיות',
        description: 'הדלקת נרות קהילתית במרחב הציבורי של יפו.',
        category: 'הדלקות',
        donationType: 'shared',
    },
    {
        title: 'פעילות ילדים בנמל יפו',
        description: 'פעילות חנוכה לילדים ולמשפחות בנמל.',
        category: 'משפחות',
        location: 'נמל יפו',
        image: '/jaffa-waterfront-social-preview.webp',
        donationType: 'exclusive',
    },
    {
        title: 'חלוקת ערכות חנוכה',
        description: 'ערכות להדלקת נרות בבתי משפחות ביפו.',
        category: 'חלוקה',
        donationType: 'units',
    },
    {
        title: 'הדלקות בבניינים ובעסקים',
        description: 'הדלקות משותפות עם שכנים ובעלי עסקים ברחבי יפו.',
        category: 'הדלקות',
        donationType: 'free',
    },
    {
        title: 'שיירת האור',
        description: 'שיירת חנוכה חגיגית ברחובות יפו.',
        category: 'קהילה',
        donationType: 'shared',
    },
];

async function seedHanukkah() {
    if (process.env.NODE_ENV !== 'development' || mongoConnectionPolicy().managed?.mode !== 'development') {
        throw new Error('Hanukkah seed requires the managed development database');
    }

    await connectDB();
    await Campaign.createIndexes();
    await CampaignItem.createIndexes();

    const campaign = await Campaign.findOneAndUpdate({ slug: 'hanukkah' }, {
        $setOnInsert: {
            title: 'מבצע חנוכה תשפ״ז ביפו',
            description: 'חב״ד יפו מדליקה נרות עם הקהילה ומביאה את שמחת החג למשפחות ברחבי העיר. בחרו פעילות שתרצו להקדיש.',
            coverImage: '/jaffa-waterfront-social-preview.webp',
            status: 'active',
            showProgress: true,
        },
    }, { upsert: true, returnDocument: 'after', runValidators: true });

    await CampaignItem.bulkWrite(activities.map((item, sortOrder) => ({
        updateOne: {
            filter: { campaignId: campaign._id, title: item.title },
            update: { $setOnInsert: { ...item, status: 'active', sortOrder } },
            upsert: true,
        },
    })));

    console.log('Hanukkah demo campaign available at /hanukkah');
}

seedHanukkah()
    .catch((error) => {
        console.error('Failed to seed Hanukkah demo:', error.message);
        process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
