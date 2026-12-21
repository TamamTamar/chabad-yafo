// Round once to the payment currency's minor unit; never round the daily rate.
export function daycareMonthTuitionCents(monthlyPrice: number, billableDays: number, calendarDays: number): number {
    return Math.round(monthlyPrice * 100 * billableDays / calendarDays);
}
