import { DAY_MS, HOUR_MS } from './report-dates';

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

/** The moment the clock in the zone shows this time, given as if it were UTC. */
function fromLocal(local: number, timeZone: string): Date {
  const guess = new Date(local - zoneOffset(new Date(local), timeZone));
  // The first guess can use the offset from the other side of a clock change.
  return new Date(local - zoneOffset(guess, timeZone));
}

/** The starts of the days before `end`, newest first. Each day starts at the local time of `end`. */
export function daysBefore(end: Date, count: number, timeZone: string): Date[] {
  const local = end.getTime() + zoneOffset(end, timeZone);
  return Array.from({ length: count }, (_, index) => fromLocal(local - (index + 1) * DAY_MS, timeZone));
}

export function localTimeLabel(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);
}

export function localClock(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);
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
