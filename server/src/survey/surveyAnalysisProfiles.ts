type ProfileField = { questionId: string; label: string };

export type SurveyAnalysisProfile = {
    segments: readonly ProfileField[];
    overview: readonly ProfileField[];
};

const age = { questionId: "q03", label: "גיל" };
const connection = { questionId: "q01", label: "קשר ליפו" };
const area = { questionId: "q02", label: "אזור ביפו" };

export const surveyAnalysisProfiles = new Map<string, SurveyAnalysisProfile>([
    ["jaffa-residents", {
        segments: [age, area, connection, { questionId: "q04", label: "ילדים בבית" }],
        overview: [
            { ...age, label: "התפלגות גילאים" }, connection, { ...area, label: "אזורי שהייה" },
            { questionId: "q11", label: "עניין במרכז" },
        ],
    }],
]);
