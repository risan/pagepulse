import type { Period } from './types';

export interface ReportDates {
  from: string;
  to: string;
}

export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;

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

// Count complete, navigable preset windows since the local calendar epoch.
export function maxBack(period: Period, now: Date, offset: number) {
  const local = new Date(now.getTime() + offset * 60_000);
  if (period === 'all' || period === 'custom') {
    return 0;
  }

  if (period === '12mo') {
    const months = (local.getUTCFullYear() - 1970) * 12 + local.getUTCMonth() + 1;
    return Math.max(0, Math.floor(months / 12) - 1);
  }

  const units = period === '24h' ? HOUR_MS : DAY_MS;
  const size = parseInt(period, 10);
  return Math.max(0, Math.floor((Math.floor(local.getTime() / units) + 1) / size) - 1);
}
