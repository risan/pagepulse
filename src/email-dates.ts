import { DAY_MS } from './report-dates';

const HOUR_MS = 60 * 60 * 1000;
const SEND_HOUR = 8;

/** How far the zone's clock is ahead of UTC at that moment. */
function zoneOffset(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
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

/** The moment a local calendar day starts. */
function startOfDay(day: number, timeZone: string): Date {
  const guess = new Date(day - zoneOffset(new Date(day), timeZone));
  // The first guess can use the offset from the other side of a clock change.
  return new Date(day - zoneOffset(guess, timeZone));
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
    previousFrom: startOfDay(monday - 14 * DAY_MS, timeZone),
    from: startOfDay(monday - 7 * DAY_MS, timeZone),
    to: startOfDay(monday, timeZone),
  };
}
