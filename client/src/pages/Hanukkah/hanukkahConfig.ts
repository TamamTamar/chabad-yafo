import campaignImage from "../../assets/gallery/optimized/full/holidays/h4.webp";
import { lightingMapLocations } from "./map/lightingLocations";
import kitsImage from "../../assets/hanukkah/kits.webp";
import paradeImage from "../../assets/hanukkah/light-parade.webp";
import menorahImage from "../../assets/hanukkah/new-menorah.webp";
import type { ActivitiesCampaignData, CampaignDonationConfig, CampaignLightingLocation } from "../Campaign/types";


import centralImage from "../../assets/hanukkah/street-lighting.webp";
import childrenImage from "../../assets/hanukkah-children-event.png";
import buildingsImage from "../../assets/hanukkah/business-lighting.webp";

// Locations and verified WGS84 coordinates are maintained together.
const lightingDetails: CampaignLightingLocation[] = lightingMapLocations.map(point => ({
    id: point.id, name: point.name, image: undefined,
    description: `מוקד הדלקת חנוכה – ${point.name}.`,
    location: point.address, schedule: [],
}));

const lightingLocations = lightingDetails.map(({ id, name }) => ({ id, label: name, candles: [] }));

const donationChoices: Record<string, CampaignDonationConfig> = {
    "hanukkah-new-menorahs": {
        type: "options", amountGroups: [{ title: "השתתפות ברכישת החנוכיות", optionIds: ["contribution-360", "partner", "contribution-1800"] }], initialOptionId: "contribution-360", plannedQuantity: 2, customAmount: { min: 1 },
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
        type: "options", amountGroups: [{ title: "תרומה כללית למבצע", optionIds: ["amount-180", "amount-360", "amount-770", "amount-1800", "amount-5000", "amount-10000"] }], initialOptionId: "amount-180", customAmount: { min: 1 },
        options: [180, 360, 770, 1800, 5000, 10000].map(amount => ({ id: `amount-${amount}`, label: "תרומה כללית למבצע", amount, kind: "participation" })),
    },
};

export const hanukkahConfig: ActivitiesCampaignData = {
    campaign: {
        slug: "hanukkah",
        appearance: "night",
        lightItemId: "hanukkah-central-lightings",
        heroTitle: "השנה, אתם\nמדליקים את יפו.",
        subtitle: "חנוכה תשפ״ז עם חב״ד יפו",
        title: "מאירים את יפו – חנוכה תשפ״ז",
        description: "בהדלקות במרחב הציבורי, בפעילות לילדים, בחלוקת ערכות ובהדלקות בבניינים ובעסקים — חב״ד יפו מביאה את אור החנוכה לכל רחבי העיר. בואו לקחת חלק בפעילויות ובהקדשות של החג.",
        coverImage: campaignImage,
        coverImagePosition: "65% 48%",
        coverImageFit: "cover",
        showProgress: false,
        primaryButton: { label: "בחרו איפה להוסיף אור", href: "#campaign-lights" },
    },
    items: [
        {
            _id: "hanukkah-central-lightings",
            title: "הדלקות חנוכה מרכזיות",
            lightingLocations: lightingDetails,
            image: centralImage,
            imageAlt: "רגע הדלקת החנוכייה ברחוב ביפו",
            imagePosition: "center 40%",
            imageFit: "contain" as const,
            featured: true,
            buttonLabel: "קחו חלק בהדלקות",
            description: "מדליקים יחד במוקדים ברחבי יפו:",
            cardSummary: "חמישה מוקדי אור ברחבי יפו.",
            details: lightingMapLocations.map(point => point.name),
        },
        {
            _id: "hanukkah-port-children",
            title: "פעילות חנוכה לילדים",
            image: childrenImage,
            imageAlt: "מודעת אירוע חנוכה לילדים: תיפוף באולטרה, יום שני 7.12 בשעה 16:00, נמל יפו מחסן 2",
            imageFit: "contain" as const,
            imageCaption: "מודעת האירוע · לחצו להגדלה",
            featured: true,
            buttonLabel: "הקדישו פעילות לילדים",
            description: "אור, קצב ושמחת חנוכה לילדים בנמל יפו.",
            eventDate: "2026-12-07T16:00:00+02:00",
            location: "נמל יפו, מחסן 2",
            details: ["הפעלת תיפוף באולטרה לילדים", "הדלקת חנוכייה חגיגית", "לפיד זוהר לכל ילד", "סופגנייה", "צמיד זוהר"],
        },
        {
            _id: "hanukkah-kits",
            title: "חלוקת ערכות חנוכה",
            image: kitsImage,
            imageAlt: "חנוכיות צבעוניות מסודרות על שולחן לחלוקת ערכות חנוכה",
            imagePosition: "center 55%",
            buttonLabel: "השתתפו בחלוקת הערכות",
            description: "חלוקת ערכות חנוכה לעוברים ושבים.",
            cardSummary: "ערכות חנוכה לעוברים ושבים.",
        },
        {
            _id: "hanukkah-buildings-businesses",
            title: "הדלקות בבניינים ובעסקים",
            image: buildingsImage,
            imageAlt: "פעילות חנוכה בתוך בית עסק ביפו",
            imagePosition: "center 58%",
            buttonLabel: "הקדישו הדלקה",
            description: "מביאים את אור החג גם למקומות העבודה ולבנייני המגורים:",
            cardSummary: "אור החנוכה מגיע לבית ולעסק.",
            details: ["בנק מרכנתיל", "מלון סטאי", "אלמברה", "בניינים בשדרות ירושלים"],
        },
        {
            _id: "hanukkah-light-parade",
            title: "שיירת האור",
            image: paradeImage,
            imageAlt: "שיירת רכבים עם חנוכיות לצד הרכבת הקלה ביפו",
            imagePosition: "center 50%",
            imageFit: "contain" as const,
            buttonLabel: "קחו חלק בשיירת האור",
            description: "שיירת רכבים עם חנוכיות.",
            notice: "מועד הפעילות טרם נקבע סופית.",
        },
        {
            _id: "hanukkah-new-menorahs", title: "רכישת שתי חנוכיות חדשות",
            description: "קחו חלק ברכישת החנוכיות למבצע חנוכה.", image: menorahImage,
            imageAlt: "חנוכייה גדולה ביפו בצילום מזווית נמוכה", imagePosition: "center 48%", imageFit: "contain" as const, buttonLabel: "השתתפו ברכישת חנוכייה", placement: "additional" as const,
        },
        {
            _id: "hanukkah-general", title: "תרומה כללית למבצע חנוכה",
            description: "שותפים באור ובפעילויות חנוכה של חב״ד יפו.", visual: "gift" as const,
            buttonLabel: "קחו חלק במבצע", placement: "additional" as const,
        },
    ].map((item) => ({ ...item, category: "חנוכה", suggestedAmounts: [], donation: donationChoices[item._id] })),
};
