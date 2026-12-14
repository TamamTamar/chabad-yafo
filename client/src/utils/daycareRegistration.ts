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

