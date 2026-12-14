import campaignImage from "../../assets/gallery/optimized/full/holidays/h4.webp";
import { lightingMapLocations } from "./map/lightingLocations";
import kitsImage from "../../assets/hanukkah/kits.webp";
import paradeImage from "../../assets/hanukkah/light-parade.webp";
import menorahImage from "../../assets/hanukkah/new-menorah.webp";
import type { ActivitiesCampaignData, CampaignLightingLocation } from "../Campaign/types";


import centralImage from "../../assets/hanukkah/street-lighting.webp";
import childrenImage from "../../assets/hanukkah-children-event.png";
import buildingsImage from "../../assets/hanukkah/business-lighting.webp";

// Locations and verified WGS84 coordinates are maintained together.
const lightingDetails: CampaignLightingLocation[] = lightingMapLocations.map(point => ({
    id: point.id, name: point.name, image: undefined,
    description: `מוקד הדלקת חנוכה – ${point.name}.`,
    location: point.address, schedule: [],
}));

export const hanukkahContent: ActivitiesCampaignData = {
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
    ].map((item) => ({ ...item, category: "חנוכה", suggestedAmounts: [] })),
};
