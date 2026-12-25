import { DAY_MS, HOUR_MS } from './report-dates';

const SEND_HOUR = 8;

const formats = new Map<string, Intl.DateTimeFormat>();

/** Building a format takes far longer than using it, and one run needs hundreds of times. */
function dateFormat(timeZone: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = timeZone + Object.keys(options).join();
  let format = formats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', ...options });
    formats.set(key, format);
  }

  return format;
}

/** How far the zone's clock is ahead of UTC at that moment. */
export function zoneOffset(at: Date, timeZone: string): number {
  const parts = dateFormat(timeZone, {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(at);
  const part = (type: string) => Number(parts.find((entry) => entry.type === type)?.value);
  const local = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'));
  return local - Math.floor(at.getTime() / 1000) * 1000;
}

/**
 * The first moment the clock in the zone shows this time, given as if it were UTC.
 * When the clock skips midnight, it is the moment of the change.
 */
function fromLocal(local: number, timeZone: string): Date {
  const before = new Date(local - zoneOffset(new Date(local - DAY_MS), timeZone));
  const after = new Date(local - zoneOffset(new Date(local + DAY_MS), timeZone));
  const shows = (at: Date) => at.getTime() + zoneOffset(at, timeZone) === local;
  return shows(before) || !shows(after) ? before : after;
}

/** The starts of the days before `end`, newest first. Each day starts at the local time of `end`. */
export function daysBefore(end: Date, count: number, timeZone: string): Date[] {
  const local = end.getTime() + zoneOffset(end, timeZone);
  return Array.from({ length: count }, (_, index) => fromLocal(local - (index + 1) * DAY_MS, timeZone));
}

const CLOCK = { hour: '2-digit', minute: '2-digit' } as const;

export function localTimeLabel(at: Date, timeZone: string): string {
  return dateFormat(timeZone, { month: 'short', day: 'numeric', ...CLOCK }).format(at);
}

export function localClock(at: Date, timeZone: string): string {
  return dateFormat(timeZone, CLOCK).format(at);
}

export interface ReportWeek {
  /** The Monday and the Sunday of the week, as YYYY-MM-DD in the owner's time zone. */
  first: string;
  last: string;
  previousFrom: Date;
  from: Date;
  to: Date;
}

/** The last full week whose email is due: a week is due from the next Monday, 08:00 local time. */
export function dueWeek(now: Date, timeZone: string): ReportWeek {
  const local = new Date(now.getTime() + zoneOffset(now, timeZone) - SEND_HOUR * HOUR_MS);
  const today = Math.floor(local.getTime() / DAY_MS) * DAY_MS;
  const monday = today - ((local.getUTCDay() + 6) % 7) * DAY_MS;
  const day = (offset: number) => new Date(monday + offset * DAY_MS).toISOString().slice(0, 10);
  return {
    first: day(-7),
    last: day(-1),
    previousFrom: fromLocal(monday - 14 * DAY_MS, timeZone),
    from: fromLocal(monday - 7 * DAY_MS, timeZone),
    to: fromLocal(monday, timeZone),
  };
}
