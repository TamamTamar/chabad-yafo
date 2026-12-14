import { createHash } from "node:crypto";

export const israelToday = (now = new Date()) => {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
    return ["year", "month", "day"].map((type) => parts.find((part) => part.type === type)!.value).join("-");
};

export const validBirthDate = (value: unknown, now = new Date()): value is string => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value && value >= "0001-01-01" && value <= israelToday(now);
};

export const daycareAgeLabel = (birthDate: string | Date | undefined, now = new Date()) => {
    if (!birthDate) return "לא נמסר";
    const birth = birthDate instanceof Date ? birthDate.toISOString().slice(0, 10) : birthDate.slice(0, 10);
    if (!validBirthDate(birth, now)) return "לא נמסר";
    const [year, month, day] = birth.split("-").map(Number);
    const [todayYear, todayMonth, todayDay] = israelToday(now).split("-").map(Number);
    const months = Math.max(0, (todayYear - year) * 12 + todayMonth - month - Number(todayDay < day));
    if (months < 12) return months === 0 ? "פחות מחודש" : `${months} חודשים`;
    const years = Math.floor(months / 12);
    return `${years === 1 ? "שנה" : years === 2 ? "שנתיים" : `${years} שנים`}${months % 12 ? ` ו־${months % 12} חודשים` : ""}`;
};

export const registrationFields = ["parentName", "phone", "childName", "birthDate"] as const;
export type InitialDaycareRegistration = Record<(typeof registrationFields)[number], string>;

export const parseInitialRegistration = (body: unknown): InitialDaycareRegistration => {
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("INVALID_REGISTRATION");
    const input = body as Record<string, unknown>;
    const text = (key: string, min: number, max: number) => {
        const value = input[key];
        if (typeof value !== "string" || value.trim().length < min || value.trim().length > max || /[\u0000-\u001f\u007f]/.test(value)) throw new Error("INVALID_REGISTRATION");
        return value.trim();
    };
    const parentName = text("parentName", 2, 120);
    const childName = text("childName", 1, 120);
    const phoneInput = text("phone", 10, 30);
    if (!/^[\d\s()+-]+$/.test(phoneInput)) throw new Error("INVALID_REGISTRATION");
    const phone = phoneInput.replace(/\D/g, "");
    if (!/^05\d{8}$/.test(phone) || !validBirthDate(input.birthDate)) throw new Error("INVALID_REGISTRATION");
    return { parentName, phone, childName, birthDate: input.birthDate };
};

// The built-in unique _id handles concurrent retries across API instances without
// a migration or new index. A child's name distinguishes twins sharing a birthday.
export const registrationId = (data: InitialDaycareRegistration, cycle: string) => createHash("sha256")
    .update(JSON.stringify(["daycare-initial-v1", cycle, data.phone, data.childName.normalize("NFKC").replace(/\s+/g, " ").toLocaleLowerCase("he"), data.birthDate]))
    .digest("hex").slice(0, 24);
