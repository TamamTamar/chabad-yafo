import type { SelectionCondition, SurveyChapter } from "../survey/types";

export type { SurveyChapter, SurveyOption, SurveyQuestion } from "../survey/types";

const afterSchoolInterest = {
    any: [
        { questionId: "q23", includesOption: "yes" },
        { questionId: "q23", includesOption: "maybe" },
    ],
} as const satisfies SelectionCondition;

export const jaffaResidentsSurvey = {
    id: "jaffa-residents",
    locale: "he",
    direction: "rtl",
    title: "לספר על יפו שלך",
    allowSkipping: true,
    chapters: [
        {
            id: "jaffa-connection",
            title: "קשר ליפו ומאפייני שימוש",
            questions: [
                {
                    id: "q01",
                    type: "multiple-choice",
                    prompt: "מה הקשר שלך ליפו?",
                    options: [
                        ["residence", "מגורים"], ["work", "עבודה"], ["study", "לימודים"],
                        ["regular-visit", "ביקור קבוע"], ["other", "אחר"],
                        ["prefer-not-to-say", "מעדיף לא לומר"],
                    ],
                    exclusiveOptionIds: ["prefer-not-to-say"],
                    followUp: {
                        id: "q01-other", type: "text", prompt: "פירוט",
                        visibleWhen: { questionId: "q01", includesOption: "other" },
                    },
                },
                {
                    id: "q02",
                    type: "single-choice",
                    prompt: "באיזה אזור כללי של יפו אתה שוהה רוב הזמן?",
                    options: [
                        ["old-jaffa", "יפו העתיקה"], ["flea-market", "שוק הפשפשים וסביבתו"],
                        ["south-jaffa", "דרום יפו"], ["east-jaffa", "מזרח יפו"],
                        ["other-area", "אזור אחר ביפו"], ["unknown", "לא יודע"],
                        ["prefer-not-to-say", "מעדיף לא לומר"],
                    ],
                },
                {
                    id: "q03",
                    type: "single-choice",
                    prompt: "מה הגיל שלך?",
                    options: [
                        ["18-24", "18–24"], ["25-34", "25–34"], ["35-44", "35–44"],
                        ["45-54", "45–54"], ["55-64", "55–64"], ["65-plus", "65+"],
                        ["prefer-not-to-say", "מעדיף לא לומר"],
                    ],
                },
                {
                    id: "q04",
                    type: "single-choice",
                    prompt: "האם בבית שלך מתגוררים ילדים עד גיל 18?",
                    options: [["yes", "כן"], ["no", "לא"], ["prefer-not-to-say", "מעדיף לא לומר"]],
                    followUp: {
                        id: "q04-ages",
                        type: "multiple-choice",
                        prompt: "אם כן, אילו קבוצות גיל?",
                        options: [["0-3", "0–3"], ["4-6", "4–6"], ["7-11", "7–11"], ["12-17", "12–17"]],
                        visibleWhen: { questionId: "q04", includesOption: "yes" },
                    },
                },
                {
                    id: "q05",
                    type: "single-choice",
                    prompt: "כמה פעמים בחודש אתה משתתף בפעילות קהילתית/תרבותית ביפו?",
                    options: [["none", "לא משתתף"], ["once", "פעם"], ["2-3", "2–3"], ["4-plus", "4 ומעלה"]],
                },
            ],
        },
        {
            id: "existing-needs-and-services",
            title: "צרכים ומענים קיימים",
            questions: [
                {
                    id: "q06",
                    type: "multiple-choice",
                    prompt: "באילו מסגרות אתה משתמש כיום?",
                    options: [
                        ["community-center", "מרכז קהילתי"], ["library", "ספרייה"], ["kids-classes", "חוגי ילדים"],
                        ["culture-center", "בית תרבות"], ["religious-activity", "פעילות דתית"], ["museum", "מוזיאון"],
                        ["public-events", "אירועים ציבוריים"], ["none", "אין"], ["other", "אחר"],
                    ],
                    exclusiveOptionIds: ["none"],
                    followUp: {
                        id: "q06-other", type: "text", prompt: "פירוט",
                        visibleWhen: { questionId: "q06", includesOption: "other" },
                    },
                },
                {
                    id: "q07",
                    type: "single-choice",
                    presentation: "scale",
                    prompt: "עד כמה קל לך למצוא ביפו פעילות שמתאימה לך או למשפחתך?",
                    options: [
                        ["very-easy", "קל מאוד"], ["easy", "די קל"], ["hard", "קשה"],
                        ["very-hard", "קשה מאוד"], ["did-not-look", "לא חיפשתי"],
                    ],
                },
                {
                    id: "q08",
                    type: "multiple-choice",
                    prompt: "אילו פעילויות חסרות לדעתך ביפו?",
                    options: [
                        ["culture-and-heritage", "תרבות ומורשת"], ["youth-meetups", "מפגשי צעירים"],
                        ["after-school", "ילדים אחרי בית ספר"], ["lectures", "הרצאות"], ["art", "אמנות"],
                        ["family-activities", "פעילויות משפחתיות"], ["community-hosting", "אירוח קהילתי"],
                        ["workshops", "סדנאות"], ["nothing-missing", "לא חסר"], ["other", "אחר"],
                    ],
                    exclusiveOptionIds: ["nothing-missing"],
                    followUp: {
                        id: "q08-other", type: "text", prompt: "פירוט",
                        visibleWhen: { questionId: "q08", includesOption: "other" },
                    },
                },
                {
                    id: "q09",
                    type: "multiple-choice",
                    prompt: "מה מונע ממך להשתתף בפעילויות כיום?",
                    options: [
                        ["lack-of-interest", "חוסר עניין"], ["price", "מחיר"], ["hours", "שעות"],
                        ["transport", "תחבורה"], ["accessibility", "נגישות"], ["language", "שפה"],
                        ["lack-of-information", "אין מידע"], ["activity-mix", "הרכב הפעילות"], ["other", "אחר"],
                    ],
                    followUp: {
                        id: "q09-other", type: "text", prompt: "פירוט",
                        visibleWhen: { questionId: "q09", includesOption: "other" },
                    },
                },
                {
                    id: "q10",
                    type: "text",
                    prompt: "אם יכולת לשנות דבר אחד בהיצע הפעילות ביפו — מה הוא?",
                },
            ],
        },
        {
            id: "potential-center",
            title: "מרכז אפשרי — עניין ושימוש",
            questions: [
                {
                    id: "q11",
                    type: "single-choice",
                    presentation: "scale",
                    prompt: "עד כמה היית מתעניין במרכז רב־שימושי המשלב תרבות, מורשת, מפגש, ילדים וקפה?",
                    options: [
                        ["not-at-all", "בכלל לא"], ["a-little", "מעט"], ["moderate", "בינוני"],
                        ["much", "הרבה"], ["very-much", "מאוד"], ["unknown", "לא יודע"],
                    ],
                },
                {
                    id: "q12",
                    type: "multiple-choice",
                    prompt: "באילו פעילויות עשוי להיות לך עניין?",
                    options: [
                        ["local-exhibits", "תערוכות מקומיות"], ["jaffa-history", "היסטוריה של יפו"],
                        ["art-exhibits", "תערוכות אמנות"], ["community-meetups", "מפגשי קהילה"],
                        ["lectures", "הרצאות"], ["kids-classes", "חוגי ילדים"],
                        ["cafe-and-meeting-space", "קפה ומרחב מפגש"], ["events", "אירועים"],
                        ["not-interested", "לא מעוניין"], ["other", "אחר"],
                    ],
                    exclusiveOptionIds: ["not-interested"],
                    followUp: {
                        id: "q12-other", type: "text", prompt: "פירוט",
                        visibleWhen: { questionId: "q12", includesOption: "other" },
                    },
                },
                {
                    id: "q13",
                    type: "single-choice",
                    prompt: "באיזו תדירות סביר שתבקר אם יהיו פעילויות מתאימות?",
                    options: [
                        ["never", "לעולם לא"], ["annual", "פעם בשנה"], ["several-per-year", "כמה פעמים בשנה"],
                        ["monthly", "חודשי"], ["weekly", "שבועי"], ["unknown", "לא יודע"],
                    ],
                },
                {
                    id: "q14",
                    type: "multiple-choice",
                    prompt: "באילו שעות נוח לך להגיע?",
                    options: [
                        ["morning", "בוקר"], ["noon", "צהריים"], ["afternoon", "אחר הצהריים"],
                        ["evening", "ערב"], ["weekend", "סוף שבוע לפי אופי הפעילות"],
                    ],
                },
                {
                    id: "q15",
                    type: "rating",
                    prompt: "מה החשיבות של כניסה חופשית לחלק מן הגלריה/חנות/מרחב המפגש?",
                    min: 1,
                    max: 5,
                    extraOption: ["unknown", "לא יודע"],
                },
                {
                    id: "q16",
                    type: "text",
                    prompt: "מהו החסם המשמעותי ביותר שהיה מונע הגעה?",
                },
            ],
        },
        {
            id: "museum-and-heritage",
            title: "מוזיאון ומורשת",
            questions: [
                {
                    id: "q17",
                    type: "multiple-choice",
                    prompt: "אילו נושאי תצוגה מעניינים אותך?",
                    options: [
                        ["jaffa-jewish-history", "תולדות יהודי יפו"],
                        ["jaffa-multicultural-history", "היסטוריה רב־תרבותית של יפו"],
                        ["community-and-emissary-stories", "סיפורי קהילות ושלוחים"], ["chabad", "תנועת חב״ד"],
                        ["jewish-art", "אמנות יהודית"], ["judaica", "יודאיקה"],
                        ["not-interested", "אין עניין"], ["other", "אחר"],
                    ],
                    exclusiveOptionIds: ["not-interested"],
                    followUp: {
                        id: "q17-other", type: "text", prompt: "פירוט",
                        visibleWhen: { questionId: "q17", includesOption: "other" },
                    },
                },
                {
                    id: "q18",
                    type: "multiple-choice",
                    prompt: "כיצד תעדיף לבקר?",
                    options: [
                        ["independent", "עצמאית"], ["guided", "סיור מודרך"], ["with-children", "עם ילדים"],
                        ["with-group", "עם קבוצה"], ["unknown", "לא יודע"],
                    ],
                    exclusiveOptionIds: ["unknown"],
                },
                {
                    id: "q19",
                    type: "single-choice",
                    prompt: "מה משך הביקור שנראה לך מתאים?",
                    options: [
                        ["up-to-30", "עד 30 דקות"], ["30-60", "30–60"], ["60-90", "60–90"],
                        ["over-90", "מעל 90"], ["unknown", "לא יודע"],
                    ],
                },
                {
                    id: "q20",
                    type: "multiple-choice",
                    prompt: "באיזו שפה תרצה לקבל תוכן?",
                    options: [
                        ["hebrew", "עברית"], ["arabic", "ערבית"], ["english", "אנגלית"],
                        ["russian", "רוסית"], ["other-language", "שפה אחרת"],
                    ],
                },
                {
                    id: "q21",
                    type: "single-choice",
                    prompt: "מהו מחיר כניסה שאתה רואה כסביר לביקור אישי?",
                    options: [
                        ["free-only", "חינם בלבד"], ["1-20", "1–20 ₪"], ["21-35", "21–35 ₪"],
                        ["36-50", "36–50 ₪"], ["over-50", "מעל 50 ₪"], ["unknown", "לא יודע"],
                    ],
                },
                {
                    id: "q22",
                    type: "single-choice",
                    prompt: "האם תבקר בתערוכות מתחלפות או באירועי תרבות אם יוצעו?",
                    options: [["yes", "כן"], ["maybe", "אולי"], ["no", "לא"]],
                },
            ],
        },
        {
            id: "families-children-and-community",
            title: "משפחות, ילדים וקהילה",
            questions: [
                {
                    id: "q23",
                    type: "single-choice",
                    prompt: "למשיבים עם ילדים רלוונטיים בלבד: האם יש עניין במסגרת פעילות אחרי בית הספר לגילאי 5–11?",
                    options: [["yes", "כן"], ["maybe", "אולי"], ["no", "לא"], ["not-applicable", "לא רלוונטי"]],
                    visibleWhen: {
                        all: [
                            { questionId: "q04", includesOption: "yes" },
                            {
                                any: [
                                    { questionId: "q04-ages", includesOption: "4-6" },
                                    { questionId: "q04-ages", includesOption: "7-11" },
                                ],
                            },
                        ],
                    },
                },
                {
                    id: "q24",
                    type: "single-choice",
                    prompt: "אם כן או אולי — באיזו תדירות?",
                    options: [
                        ["1", "יום בשבוע"], ["2", "2"], ["3", "3"],
                        ["4-plus", "4 ומעלה"], ["unknown", "לא יודע"],
                    ],
                    visibleWhen: afterSchoolInterest,
                },
                {
                    id: "q25",
                    type: "multiple-choice",
                    prompt: "מה היית מצפה למצוא?",
                    options: [
                        ["homework-help", "עזרה בלימודים"], ["art", "אמנות"], ["social-activity", "פעילות חברתית"],
                        ["heritage-and-culture", "מורשת ותרבות"], ["light-sports", "ספורט קל"],
                        ["outdoor-activity", "פעילות חוץ"], ["other", "אחר"],
                    ],
                    visibleWhen: afterSchoolInterest,
                    followUp: {
                        id: "q25-other", type: "text", prompt: "פירוט",
                        visibleWhen: { questionId: "q25", includesOption: "other" },
                    },
                },
                {
                    id: "q26",
                    type: "single-choice",
                    prompt: "איזה תשלום חודשי נראה ריאלי בעיניך למסגרת בת 2–3 מפגשים שבועיים?",
                    options: [
                        ["free-only", "ללא תשלום בלבד"], ["up-to-150", "עד 150 ₪"],
                        ["151-300", "151–300"], ["301-450", "301–450"],
                        ["over-450", "מעל 450"], ["unknown", "לא יודע"],
                    ],
                    visibleWhen: afterSchoolInterest,
                },
                {
                    id: "q27",
                    type: "single-choice",
                    prompt: "האם היית משתתף במפגשים פתוחים, סדנאות או אירועים קהילתיים?",
                    options: [["yes", "כן"], ["maybe", "אולי"], ["no", "לא"]],
                    followUp: { id: "q27-reason", type: "text", prompt: "ולמה?" },
                },
            ],
        },
        {
            id: "location-accessibility-and-meeting",
            title: "מקום, נגישות ומפגש",
            questions: [
                {
                    id: "q28",
                    type: "multiple-choice",
                    prompt: "איך היית מגיע למרכז כזה?",
                    options: [
                        ["walking", "הליכה"], ["bicycle", "אופניים"], ["public-transport", "תחבורה ציבורית"],
                        ["car", "רכב"], ["other", "אחר"],
                    ],
                    followUp: {
                        id: "q28-other", type: "text", prompt: "פירוט",
                        visibleWhen: { questionId: "q28", includesOption: "other" },
                    },
                },
                {
                    id: "q29",
                    type: "ranking",
                    prompt: "מה חשוב לך ביותר במיקום?",
                    options: [
                        ["close-to-home", "קרבה לבית"], ["near-public-transport", "ליד תחבורה ציבורית"],
                        ["accessible", "נגישות לעגלות/כיסאות גלגלים"], ["parking", "חניה"],
                        ["near-shops", "קרבה למסחר"], ["other", "אחר"],
                    ],
                    maxSelections: 3,
                    followUp: {
                        id: "q29-other", type: "text", prompt: "פירוט",
                        visibleWhen: { questionId: "q29", includesOption: "other" },
                    },
                },
                {
                    id: "q30",
                    type: "single-choice",
                    presentation: "scale",
                    prompt: "האם חצר מוצלת או מרחב ישיבה פתוח היו משפיעים על הרצון לבקר?",
                    options: [
                        ["not-at-all", "בכלל לא"], ["a-little", "מעט"], ["moderate", "בינוני"],
                        ["much", "הרבה"], ["unknown", "לא יודע"],
                    ],
                },
                {
                    id: "q31",
                    type: "single-choice",
                    prompt: "האם חדר מפגש פתוח לציבור עם קפה ויכולת לשהות בו ללא רכישה חשוב לך?",
                    options: [["yes", "כן"], ["maybe", "אולי"], ["no", "לא"]],
                },
                {
                    id: "q32",
                    type: "text",
                    prompt: "אילו התאמות נגישות או מידע היו מקלים על ביקורך?",
                },
            ],
        },
        {
            id: "perception-and-feedback",
            title: "תפיסת הפרויקט והערות",
            questions: [
                {
                    id: "q33",
                    type: "text",
                    prompt: "מה לדעתך היתרון האפשרי של מרכז כזה על פני השירותים הקיימים?",
                },
                {
                    id: "q34",
                    type: "single-choice",
                    prompt: "מהי הדאגה העיקרית שלך מפרויקט כזה?",
                    options: [
                        ["crowding-and-noise", "עומס ורעש"], ["traffic-and-parking", "תנועה וחניה"],
                        ["activity-character", "אופי הפעילות"], ["price", "מחיר"],
                        ["duplicate-services", "כפילות שירותים"], ["other", "אחר"], ["no-concern", "אין דאגה"],
                    ],
                    followUp: { id: "q34-details", type: "text", prompt: "ניתן להרחיב" },
                },
                {
                    id: "q35",
                    type: "single-choice",
                    presentation: "scale",
                    prompt: "האם לדעתך המתחם צריך לאפשר שימושים לציבור הרחב ללא תלות בהשתייכות לקהילה מסוימת?",
                    options: [
                        ["definitely", "בהחלט"], ["usually", "בדרך כלל"], ["unsure", "לא בטוח"],
                        ["no", "לא"], ["prefer-not-to-answer", "מעדיף לא לענות"],
                    ],
                },
                {
                    id: "q36",
                    type: "text",
                    prompt: "הערות או הצעות נוספות?",
                },
            ],
        },
    ],
} as const satisfies {
    readonly id: string;
    readonly locale: string;
    readonly direction: "rtl" | "ltr";
    readonly title: string;
    readonly allowSkipping: boolean;
    readonly chapters: readonly SurveyChapter[];
};
