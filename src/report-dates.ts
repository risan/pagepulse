export interface ReportDates {
  from: string;
  to: string;
}

export const DAY_MS = 86_400_000;

export function localDate(now: Date, offsetMinutes: number): string {
  return new Date(now.getTime() + offsetMinutes * 60_000).toISOString().slice(0, 10);
}

function calendarDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1970-01-01') {
    return false;
  }

  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value);
}

export function dateRangeError({ from, to }: ReportDates, today: string): string | null {
  if (!calendarDay(from) || !calendarDay(to)) {
    return 'Choose valid start and end dates.';
  }

  if (from > to) {
    return 'The end date must be on or after the start date.';
  }

  if (to > today) {
    return 'Choose an end date no later than today.';
  }

  if (Date.parse(to) - Date.parse(from) >= 366 * DAY_MS) {
    return 'Choose a range of up to 366 days.';
  }

  return null;
}
