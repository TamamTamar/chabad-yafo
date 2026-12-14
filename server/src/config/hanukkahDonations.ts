// Code-owned identifiers, copy and donation semantics only. No prices or quantity defaults.
export type DonationOption = {id: string; label: string; kind: string; requiresCandle?: boolean; amount: number; enabled?: boolean; totalSlots?: number};
export type CampaignDonationConfig = {type: 'options'; enabled?: boolean; initialOptionId: string; plannedQuantity?: number; customAmount?: {min: number}; locations?: {id: string; label: string; candles: {id: string; label: string}[]}[]; options: DonationOption[]; amountGroups?: {title: string; optionIds: string[]}[]} | {type: 'units'; enabled?: boolean; unitLabel: string; unitPrice: number; plannedQuantity: number; quickQuantities: number[]; initialQuantity: number; minQuantity: number; quantityStep: number};
type Metadata = {type: 'units'; unitLabel: string} | {type: 'options'; options: Omit<DonationOption, 'amount' | 'enabled' | 'totalSlots'>[]; locations?: {id: string; label: string}[]; amountGroups?: {title: string; optionIds: string[]}[]};
export const hanukkahDonationMetadata: Record<string, Metadata> = {
  "hanukkah-new-menorahs": {
    "type": "options",
    "options": [
      {
        "id": "whole",
        "label": "הקדשת חנוכייה שלמה",
        "kind": "dedication"
      },
      {
        "id": "contribution-1800",
        "label": "השתתפות ברכישה",
        "kind": "participation"
      },
      {
        "id": "partner",
        "label": "שותפות ברכישה",
        "kind": "participation"
      },
      {
        "id": "contribution-360",
        "label": "השתתפות ברכישה",
        "kind": "participation"
      }
    ],
    "amountGroups": [
      {
        "title": "השתתפות ברכישת החנוכיות",
        "optionIds": [
          "contribution-360",
          "partner",
          "contribution-1800"
        ]
      }
    ]
  },
  "hanukkah-central-lightings": {
    "type": "options",
    "options": [
      {
        "id": "location",
        "label": "הקדשת מוקד לכל ימי החג",
        "kind": "dedication"
      },
      {
        "id": "evening",
        "label": "הקדשת הדלקה בערב מסוים",
        "kind": "dedication",
        "requiresCandle": true
      },
      {
        "id": "costs",
        "label": "השתתפות בהוצאות ההדלקות",
        "kind": "participation"
      }
    ],
    "locations": [
      {
        "id": "שוק הפשפשים",
        "label": "שוק הפשפשים"
      },
      {
        "id": "נמל יפו",
        "label": "נמל יפו"
      },
      {
        "id": "הגשר",
        "label": "תיאטרון גשר"
      },
      {
        "id": "בית חב״ד",
        "label": "בית חב״ד"
      },
      {
        "id": "המצפור",
        "label": "פארק החורשות"
      }
    ]
  },
  "hanukkah-port-children": {
    "type": "options",
    "options": [
      {
        "id": "main",
        "label": "חסות ראשית לאירוע",
        "kind": "sponsorship"
      },
      {
        "id": "drumming",
        "label": "הקדשת הפעלת התיפוף באולטרה",
        "kind": "dedication"
      },
      {
        "id": "activity",
        "label": "השתתפות במימון ההפעלה",
        "kind": "participation"
      },
      {
        "id": "doughnuts",
        "label": "השתתפות במימון הסופגניות",
        "kind": "participation"
      },
      {
        "id": "accessories",
        "label": "הקדשת אביזרי האור",
        "kind": "dedication"
      },
      {
        "id": "partner",
        "label": "שותפות בפעילות הילדים",
        "kind": "participation"
      }
    ]
  },
  "hanukkah-kits": {
    "type": "units",
    "unitLabel": "ערכות חנוכה"
  },
  "hanukkah-buildings-businesses": {
    "type": "options",
    "options": [
      {
        "id": "sponsor",
        "label": "חסות לפעילות",
        "kind": "sponsorship"
      },
      {
        "id": "participation",
        "label": "השתתפות בפעילות",
        "kind": "participation"
      }
    ]
  },
  "hanukkah-light-parade": {
    "type": "options",
    "options": [
      {
        "id": "sponsor",
        "label": "חסות לשיירה",
        "kind": "sponsorship"
      },
      {
        "id": "participation",
        "label": "השתתפות בשיירה",
        "kind": "participation"
      }
    ]
  },
  "hanukkah-general": {
    "type": "options",
    "options": [
      {
        "id": "amount-180",
        "label": "תרומה כללית למבצע",
        "kind": "participation"
      },
      {
        "id": "amount-360",
        "label": "תרומה כללית למבצע",
        "kind": "participation"
      },
      {
        "id": "amount-770",
        "label": "תרומה כללית למבצע",
        "kind": "participation"
      },
      {
        "id": "amount-1800",
        "label": "תרומה כללית למבצע",
        "kind": "participation"
      },
      {
        "id": "amount-5000",
        "label": "תרומה כללית למבצע",
        "kind": "participation"
      },
      {
        "id": "amount-10000",
        "label": "תרומה כללית למבצע",
        "kind": "participation"
      }
    ],
    "amountGroups": [
      {
        "title": "תרומה כללית למבצע",
        "optionIds": [
          "amount-180",
          "amount-360",
          "amount-770",
          "amount-1800",
          "amount-5000",
          "amount-10000"
        ]
      }
    ]
  }
};
