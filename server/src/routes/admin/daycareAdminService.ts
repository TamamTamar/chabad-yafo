import { DAYCARE_OPENING } from "../../config/daycareOpening";
import { DaycareFinanceSettings } from "../../models/DaycareFinanceSettings";
import { DaycareTask } from "../../models/DaycareTask";
import type { IDaycareFinanceSettings } from "../../types/daycareAdmin";
import {
    defaultFinanceSettings,
    openingTargetChildren,
} from "./daycareDefaults";

// Read-only: missing settings are represented by an in-memory default, never saved.
export const getFinanceSettings = async () => {
    const existingSettings = await DaycareFinanceSettings.findOne();
    return existingSettings
        ? { ...existingSettings.toObject(), openingTargetChildren: existingSettings.openingTargetChildren ?? openingTargetChildren }
        : structuredClone(defaultFinanceSettings);
};

export const getOpeningCycleLabel = () => DAYCARE_OPENING.label;

export const getGeneralStatus = (
    actualRegistrations: number,
    openTasks: number,
    urgentOpenTasks: number,
    target = openingTargetChildren
) => {
    if (actualRegistrations >= target && openTasks === 0) {
        return "מוכן לפתיחה";
    }

    if (urgentOpenTasks > 0 || actualRegistrations < target) {
        return "דורש טיפול";
    }

    return "בהכנה";
};

export const getDocumentReady = (
    documents: Array<{ name: string; status: string }>,
    patterns: string[]
) => {
    return documents.some((document) => {
        const matchesName = patterns.some((pattern) =>
            document.name.includes(pattern)
        );

        return matchesName && document.status === "קיים";
    });
};

export const getTaskReady = (
    tasks: Array<{ title: string; category: string; status: string }>,
    patterns: string[],
    categories: string[] = []
) => {
    return tasks.some((task) => {
        const matchesTitle = patterns.some((pattern) =>
            task.title.includes(pattern)
        );
        const matchesCategory =
            categories.length === 0 || categories.includes(task.category);

        return matchesCategory && matchesTitle && task.status === "הושלם";
    });
};

const getMonthlyCashflowPayload = (
    cashflows: IDaycareFinanceSettings["monthlyCashflows"] = []
) =>
    cashflows.map((cashflow) => ({
        month: cashflow.month,
        children: Number(cashflow.children) || 0,
        pricePerChild: Number(cashflow.pricePerChild) || 0,
        income: Number(cashflow.income) || 0,
        extraIncome: Number(cashflow.extraIncome) || 0,
        rent: Number(cashflow.rent) || 0,
        directorSalary: Number(cashflow.directorSalary) || 0,
        staffSalaries: Number(cashflow.staffSalaries) || 0,
        food: Number(cashflow.food) || 0,
        supplies: Number(cashflow.supplies) || 0,
        insuranceAndPermits: Number(cashflow.insuranceAndPermits) || 0,
        extraExpenses: Number(cashflow.extraExpenses) || 0,
        renovationKitchen: Number(cashflow.renovationKitchen) || 0,
        renovationYard: Number(cashflow.renovationYard) || 0,
        renovationConstruction: Number(cashflow.renovationConstruction) || 0,
        renovationSafety: Number(cashflow.renovationSafety) || 0,
        renovationEquipment: Number(cashflow.renovationEquipment) || 0,
        renovationLabor: Number(cashflow.renovationLabor) || 0,
        renovationOther: Number(cashflow.renovationOther) || 0,
        renovationRepayment: Number(cashflow.renovationRepayment) || 0,
    }));

export const getFinanceUpdatePayload = (body: Partial<IDaycareFinanceSettings>) => ({
    ...(body.openingTargetChildren === undefined ? {} : { openingTargetChildren: body.openingTargetChildren }),
    pricePerChild: body.pricePerChild ?? 0,
    currentChildren: body.currentChildren ?? 0,
    targetChildren: body.targetChildren ?? 0,
    rent: body.rent ?? 0,
    directorSalary: body.directorSalary ?? 0,
    staffSalaries: body.staffSalaries ?? 0,
    food: body.food ?? 0,
    supplies: body.supplies ?? 0,
    insuranceAndPermits: body.insuranceAndPermits ?? 0,
    extraExpenses: body.extraExpenses ?? 0,
    renovationKitchen: body.renovationKitchen ?? 0,
    renovationYard: body.renovationYard ?? 0,
    renovationConstruction: body.renovationConstruction ?? 0,
    renovationSafety: body.renovationSafety ?? 0,
    renovationEquipment: body.renovationEquipment ?? 0,
    renovationLabor: body.renovationLabor ?? 0,
    renovationOther: body.renovationOther ?? 0,
    monthlyCashflows: getMonthlyCashflowPayload(body.monthlyCashflows),
});

export const getDaycareTaskActualCosts = async () => {
    const tasks = await DaycareTask.find().select("subtasks");

    return tasks.reduce((taskTotal, task) => {
        const subtaskTotal = (task.subtasks || []).reduce(
            (total, subtask) => total + (Number(subtask.actualCost) || 0),
            0
        );

        return taskTotal + subtaskTotal;
    }, 0);
};
