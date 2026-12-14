export type RequiredHours = "עד 15:30" | "עד 16:00" | "אחר";
export type FridayCare = "כן" | "לא";
export type DaycareInterestStatus =
    | "מתעניין"
    | "שיחה בוצעה"
    | "הגיע לראות"
    | "רוצה להירשם"
    | "נרשם"
    | "לא רלוונטי";
export type DaycareInterestLevel = "גבוה" | "בינוני" | "נמוך";
export type DaycarePriceFit = "כן" | "לא";

export type LegacyDaycareRegistrationFormValues = {
    parentName: string;
    phone: string;
    childAge: string;
    requiredHours: RequiredHours;
    requiredHoursOther?: string;
    notes?: string;
};

export type DaycareRegistrationFormValues = {
    parentName: string;
    phone: string;
    childName: string;
    birthDate: string;
};

export type DaycareRegistrationAdmin = Partial<LegacyDaycareRegistrationFormValues> & {
    parentName: string;
    phone: string;
    openingCycle?: string;
    _id: string;
    createdAt?: string;
    updatedAt?: string;
    email?: string;
    childName?: string;
    birthDate?: string;
    fridayCare?: FridayCare;
    costApproval?: boolean;
    status?: DaycareInterestStatus;
    interestLevel?: DaycareInterestLevel;
    priceFits?: DaycarePriceFit;
    desiredHours?: string;
    parentPriority?: string;
    callNotes?: string;
};
