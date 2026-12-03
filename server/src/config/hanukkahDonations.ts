// Authoritative payment catalog. Client display prices are never trusted.
type CampaignDonationConfig = { type: "options"; initialOptionId: string; plannedQuantity?: number; customAmount?: {min: number}; locations?: {id: string; label: string; candles: {id: string; label: string}[]}[]; options: {id: string; label: string; amount: number; kind: string; requiresCandle?: boolean}[] } | {type: "units"; unitLabel: string; unitPrice: number; plannedQuantity: number; quickQuantities: number[]; initialQuantity: number; minQuantity: number; quantityStep: number};
const lightingLocations = ["שוק הפשפשים", "נמל יפו", "הגשר", "בית חב״ד", "המצפור"].map(label => ({
    id: label,
    label: label === "המצפור" ? "פארק החורשות" : label === "הגשר" ? "תיאטרון גשר" : label,
    candles: [],
}));

export const hanukkahDonationChoices: Record<string, CampaignDonationConfig> = {
    "hanukkah-new-menorahs": {
        type: "options", initialOptionId: "contribution-360", plannedQuantity: 2, customAmount: { min: 1 },
        options: [
            { id: "whole", label: "הקדשת חנוכייה שלמה", amount: 3500, kind: "dedication" },
            { id: "contribution-1800", label: "השתתפות ברכישה", amount: 1800, kind: "participation" },
            { id: "partner", label: "שותפות ברכישה", amount: 770, kind: "participation" },
            { id: "contribution-360", label: "השתתפות ברכישה", amount: 360, kind: "participation" },
        ],
    },
    "hanukkah-central-lightings": {
        type: "options", initialOptionId: "costs", customAmount: { min: 1 }, locations: lightingLocations,
        options: [
            { id: "location", label: "הקדשת מוקד לכל ימי החג", amount: 1000, kind: "dedication" },
            { id: "evening", label: "הקדשת הדלקה בערב מסוים", amount: 180, kind: "dedication", requiresCandle: true },
            { id: "costs", label: "השתתפות בהוצאות ההדלקות", amount: 100, kind: "participation" },
        ],
    },
    "hanukkah-port-children": {
        type: "options", initialOptionId: "partner", customAmount: { min: 1 },
        options: [
            { id: "main", label: "חסות ראשית לאירוע", amount: 10200, kind: "sponsorship" },
            { id: "drumming", label: "הקדשת הפעלת התיפוף באולטרה", amount: 5000, kind: "dedication" },
            { id: "activity", label: "השתתפות במימון ההפעלה", amount: 770, kind: "participation" },
            { id: "doughnuts", label: "השתתפות במימון הסופגניות", amount: 500, kind: "participation" },
            { id: "accessories", label: "הקדשת אביזרי האור", amount: 200, kind: "dedication" },
            { id: "partner", label: "שותפות בפעילות הילדים", amount: 180, kind: "participation" },
        ],
    },
    "hanukkah-kits": {
        type: "units", unitLabel: "ערכות חנוכה", unitPrice: 100, plannedQuantity: 300,
        quickQuantities: [1, 3, 5, 10, 18, 50, 100], initialQuantity: 1, minQuantity: 1, quantityStep: 1,
    },
    "hanukkah-buildings-businesses": {
        type: "options", initialOptionId: "participation", customAmount: { min: 1 },
        options: [
            { id: "sponsor", label: "חסות לפעילות", amount: 300, kind: "sponsorship" },
            { id: "participation", label: "השתתפות בפעילות", amount: 100, kind: "participation" },
        ],
    },
    "hanukkah-light-parade": {
        type: "options", initialOptionId: "participation", customAmount: { min: 1 },
        options: [
            { id: "sponsor", label: "חסות לשיירה", amount: 300, kind: "sponsorship" },
            { id: "participation", label: "השתתפות בשיירה", amount: 100, kind: "participation" },
        ],
    },
    "hanukkah-general": {
        type: "options", initialOptionId: "amount-180", customAmount: { min: 1 },
        options: [180, 360, 770, 1800, 5000, 10000].map(amount => ({ id: `amount-${amount}`, label: "תרומה כללית למבצע", amount, kind: "participation" })),
    },
};

