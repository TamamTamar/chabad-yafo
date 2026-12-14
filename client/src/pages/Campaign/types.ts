import type { PublicCampaignItem, PublicCampaignResponse } from "../../services/campaignService";

export type CampaignDonationOption = {
  id: string;
  label: string;
  amount: number;
  enabled?: boolean;
  totalSlots?: number;
  kind: "participation" | "dedication" | "sponsorship";
  requiresCandle?: boolean;
  description?: string;
};

export type CampaignDonationConfig = {
  type: "options";
  enabled?: boolean;
  options: CampaignDonationOption[];
  initialOptionId: string;
  amountGroups?: Array<{ title: string; optionIds: string[] }>;
  customAmount?: { min: number };
  plannedQuantity?: number;
  locations?: Array<{
    id: string;
    label: string;
    candles: Array<{ id: string; label: string }>;
  }>;
} | {
  type: "units";
  enabled?: boolean;
  unitLabel: string;
  unitPrice: number;
  plannedQuantity: number;
  quickQuantities: number[];
  initialQuantity: number;
  minQuantity: number;
  quantityStep: number;
};

export type CampaignLightingLocation = {
  id: string;
  name: string;
  image?: string;
  imageAlt?: string;
  description: string;
  location: string;
  schedule: string[];
};

// Presentation data may omit a donation mode until the campaign defines one.
export type CampaignActivityItem = Omit<PublicCampaignItem, "donationType"> & {
  available?: boolean;
  donationType?: PublicCampaignItem["donationType"];
  donation?: CampaignDonationConfig;
  placement?: "additional";
  details?: string[];
  lightingLocations?: CampaignLightingLocation[];
  notice?: string;
  cardSummary?: string;
  imageAlt?: string;
  imageCaption?: string;
  imageFit?: "contain";
  imagePosition?: string;
  featured?: boolean;
  buttonLabel?: string;
  visual?: "gift" | "parade";
};

export type ActivitiesCampaignData = Omit<PublicCampaignResponse, "items"> & {
  campaign: PublicCampaignResponse["campaign"] & {
    primaryButton?: CampaignPrimaryButton;
    appearance?: "night";
    lightItemId?: string;
    heroTitle?: string;
    coverImagePosition?: string;
    coverImageFit?: "contain" | "cover";
    subtitle?: string;
  };
  items: CampaignActivityItem[];
};

export type CampaignFaqItem = {
  q: string;
  a: string;
  open?: boolean;
};

export type CampaignInstructionSection = {
  title: string;
  intro?: string;
  items: Array<{
    title: string;
    text: string;
    expandedContent?: {
      label: string;
      title: string;
      paragraphs: string[];
      note?: string;
    };
    cta?: {
      label: string;
      href: string;
      external?: boolean;
      variant?: "primary" | "secondary";
    };
  }>;
  note?: string;
};

export type CampaignPrimaryButton = {
  label: string;
  href: string;
  icon?: "coin" | "arrow";
};

export type DonationCampaignConfig = {
  // identity
  slug: string; // "purim" | "machatzit" וכו'
  shaliachName: string;
  yearLabel: string;

  // hero
  heroImage: string;
  heroVariant?: "default" | "compact";
  title: string; // כותרת עמוד (למשל "מתנות לאביונים")

  // content
  paragraphs: string[];
  preparation?: {
    sections: Array<{
      title: string;
      paragraphs: string[];
      occasions?: string[];
      variant?: "note";
    }>;
    donation: {
      title: string;
      paragraphs: string[];
      buttonLabel: string;
      defaultAmount?: number;
    };
  };

  // donate
  presetAmounts: number[];
  allowCustomAmount: boolean;

  // countdown (optional)
  targetSunsetIso?: string;

  // extra CTA button (optional)
  primaryButton?: CampaignPrimaryButton;

  // faq (optional)
  faq?: CampaignFaqItem[];

  isCompact?: boolean; // <-- תוסיפי את השורה הזו
  showCalculator?: boolean;
  calculator?: {
    title: string;
    subtitle: string;
    rate: number;
    rateLabel: string;
  };
  collectBlessingNames?: boolean;
  instructions?: CampaignInstructionSection;
  instructionsBeforeDonation?: boolean;

  // nedarim settings
  nedarim: {
    Mosad: string;
    ApiValid: string;
    Currency: "1" | "2";
    PaymentType:string
    Comment:string
  };
};

export type DonorForm = {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  blessingNames?: string;
};
