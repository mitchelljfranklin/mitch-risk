export function utcDayStartOf(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

export function addUtcDays(dayStart: Date, days: number): Date {
  const shifted = new Date(dayStart.getTime());
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted;
}

export function endOfUtcDay(dayStart: Date): Date {
  return new Date(addUtcDays(dayStart, 1).getTime() - 1);
}

export function addUtcMonthsClamped(date: Date, months: number): Date {
  const anchor = utcDayStartOf(date);
  const targetMonthIndex = anchor.getUTCMonth() + months;
  const targetYear =
    anchor.getUTCFullYear() + Math.floor(targetMonthIndex / 12);
  const targetMonth = ((targetMonthIndex % 12) + 12) % 12;
  const daysInTargetMonth = new Date(
    Date.UTC(targetYear, targetMonth + 1, 0),
  ).getUTCDate();
  const targetDay = Math.min(anchor.getUTCDate(), daysInTargetMonth);
  return new Date(Date.UTC(targetYear, targetMonth, targetDay));
}

export function formatUtcDateInput(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function defaultDueDateInput(
  anchor: Date,
  defaultDueInDays: number,
): string {
  return formatUtcDateInput(
    addUtcDays(utcDayStartOf(anchor), defaultDueInDays),
  );
}
