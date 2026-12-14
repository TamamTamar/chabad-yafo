import type { DaycareRegistrationAdmin } from "../../../types/daycareRegistration";
import type { AdminDaycareOnboardingListItem } from "../../../types/daycareOnboarding";

export type DaycareTaskCategory =
    | "תכנון"
    | "שיפוץ"
    | "בטיחות"
    | "אישורים"
    | "כוח אדם"
    | "ציוד"
    | "שיווק"
    | "הרשמות";

export type DaycareTaskStatus = "לא התחיל" | "בטיפול" | "הושלם";
export type DaycarePriority = "נמוכה" | "רגילה" | "דחופה";
export type DaycareTaskStage =
    | "עכשיו"
    | "השבוע"
    | "לפני פתיחה"
    | "אחרי פתיחה"
    | "התרחבות";

export type DaycareTask = {
    _id: string;
    title: string;
    category: DaycareTaskCategory;
    status: DaycareTaskStatus;
    priority: DaycarePriority;
    stage?: DaycareTaskStage;
    subtasks?: Array<{
        title: string;
        completed: boolean;
        exists?: boolean;
        donated?: boolean;
        ordered?: boolean;
        installed?: boolean;
        actualCost?: number;
    }>;
    dueDate?: string;
    notes?: string;
    resourceLabel?: string;
    resourceUrl?: string;
};

export type DaycareInterestLevel = "גבוה" | "בינוני" | "נמוך";
export type DaycarePriceFit = "כן" | "לא";

export type DaycareDocumentStatus = "חסר" | "בטיפול" | "קיים";

export type DaycareDocument = {
    _id: string;
    name: string;
    status: DaycareDocumentStatus;
    dueDate?: string;
    notes?: string;
    fileUrl?: string;
};

export type DaycareFinanceSettings = {
    openingTargetChildren?: number;
    _id?: string;
    pricePerChild: number;
    currentChildren: number;
    targetChildren: number;
    rent: number;
    directorSalary: number;
    staffSalaries: number;
    food: number;
    supplies: number;
    insuranceAndPermits: number;
    extraExpenses: number;
    renovationKitchen: number;
    renovationYard: number;
    renovationConstruction: number;
    renovationSafety: number;
    renovationEquipment: number;
    renovationLabor: number;
    renovationOther: number;
    monthlyCashflows?: Array<{
        month: string;
        children: number;
        pricePerChild: number;
        income: number;
        extraIncome: number;
        rent: number;
        directorSalary: number;
        staffSalaries: number;
        food: number;
        supplies: number;
        insuranceAndPermits: number;
        extraExpenses: number;
        renovationKitchen: number;
        renovationYard: number;
        renovationConstruction: number;
        renovationSafety: number;
        renovationEquipment: number;
        renovationLabor: number;
        renovationOther: number;
        renovationRepayment: number;
    }>;
    taskActualCosts?: number;
};

export type DaycareOverview = {
    openingTargetChildren: number;
    actualRegistrations: number;
    interestedCount: number;
    newInquiriesCount?: number;
    readyToRegisterFamiliesCount?: number;
    openTasks: number;
    completedTasks: number;
    generalStatus: "בהכנה" | "מוכן לפתיחה" | "דורש טיפול";
    targetOpeningDate: string;
    linkedPublicRegistrations: number;
    expansion: {
        thresholdChildren: number;
        trackedChildren: number;
        alertActive: boolean;
        status: "במעקב" | "מוכן להתרחבות" | "דורש טיפול לפני הרחבה";
        readyItems: number;
        totalItems: number;
        items: Array<{
            key: string;
            label: string;
            ready: boolean;
        }>;
    };
};

export type DaycareRegistrationsResponse = {
    registrations: Array<
        DaycareRegistrationAdmin & {
            onboardingSummary?: AdminDaycareOnboardingListItem | null;
        }
    >;
};

export type EditableDaycareTask = Omit<DaycareTask, "_id"> & {
    _id?: string;
};

export type EditableDaycareDocument = Omit<DaycareDocument, "_id"> & {
    _id?: string;
};
