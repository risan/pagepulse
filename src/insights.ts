import type { Breakdown, Granularity, Insight, Period, SourceGroup, TopSource } from './types';

export type InsightData = Omit<Breakdown, 'insights'>;

export interface PreviousPage {
  slug: string;
  path: string;
  views: number;
}

type Rule = (data: InsightData, previousPages: PreviousPage[]) => Insight | null;

const MAX_INSIGHTS = 5;

/** The most rows the breakdown's pages list holds. */
export const PAGE_LIST_LIMIT = 50;

// Ratios and shares are floats, so "at least" gets a tiny margin: 0.45 - 0.35 must pass 0.10.
const EPSILON = 1e-9;

const PREVIOUS_PERIOD: Record<Exclude<Period, 'all'>, string> = {
  custom: 'previous period',
  '24h': 'previous 24 hours',
  '7d': 'previous 7 days',
  '30d': 'previous 30 days',
  '90d': 'previous 90 days',
  '12mo': 'previous 12 months',
};

const CHANNEL_NAMES: Record<SourceGroup, string> = {
  direct: 'direct visits',
  internal: 'internal visits',
  search: 'search',
  social: 'social',
  ai: 'AI assistants',
  campaign: 'campaigns',
  other: 'other websites',
};

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_PLURAL = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function atLeast(value: number, threshold: number): boolean {
  return value >= threshold - EPSILON;
}

function count(value: number): string {
  return value.toLocaleString('en-US');
}

function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}

function times(ratio: number): string {
  return `${ratio.toFixed(1)}×`;
}

function duration(totalSeconds: number): string {
  const rounded = Math.round(totalSeconds);
  const minutes = Math.floor(rounded / 60);
  const seconds = rounded % 60;
  if (minutes === 0) {
    return `${seconds}s`;
  }

  return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function channelName(channel: SourceGroup): string {
  return CHANNEL_NAMES[channel] ?? channel;
}

export function median(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }

  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function bucketName(label: string, granularity: Granularity, includeYear: boolean = false): string {
  if (granularity === 'hour') {
    return label.slice(11);
  }

  if (granularity === 'month') {
    const month = MONTHS_LONG[Number(label.slice(5, 7)) - 1];
    return includeYear ? `${month} ${label.slice(0, 4)}` : month;
  }

  const [year, month, day] = label.split('-').map(Number);
  const weekday = WEEKDAYS_SHORT[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return `${weekday}, ${MONTHS_SHORT[month - 1]} ${day}`;
}

function offsetName(minutes: number): string {
  if (minutes === 0) {
    return 'UTC';
  }

  const sign = minutes > 0 ? '+' : '−';
  const hours = Math.floor(Math.abs(minutes) / 60);
  const rest = Math.abs(minutes) % 60;
  const fraction = rest === 0 ? '' : `:${String(rest).padStart(2, '0')}`;
  return `UTC${sign}${hours}${fraction}`;
}

function hourLabel(hour: number): string {
  return `${String(hour % 24).padStart(2, '0')}:00`;
}

function peak(data: InsightData): Insight | null {
  const useVisitors = data.summary.visitors > 0;
  const points = data.series.points;
  const values = points.map((p) => (useVisitors ? p.visitors : p.views));
  if (values.length < 2) {
    return null;
  }

  let peakIndex = 0;
  values.forEach((value, index) => {
    if (value > values[peakIndex]) {
      peakIndex = index;
    }
  });

  const value = values[peakIndex];
  const typical = median(values.filter((_, index) => index !== peakIndex));
  const base = Math.max(typical, 1);
  if (value < 10 || value < 2 * base) {
    return null;
  }

  const unit = { hour: 'hour', day: 'day', month: 'month' }[data.series.granularity];
  const noun = useVisitors ? 'visitors' : 'views';
  const text =
    typical === 0
      ? `${count(value)} ${noun}. A typical ${unit} had none.`
      : `${count(value)} ${noun}, ${times(value / base)} a typical ${unit}.`;

  const bucket = points[peakIndex];

  return {
    kind: 'peak',
    tone: 'good',
    lead: `Busiest ${unit}: ${bucketName(bucket.bucket, data.series.granularity, data.period === 'all')}.`,
    text: peakText(text, bucket.top_source, bucket.top_page, bucket.views),
    ...(bucket.top_page && bucket.top_page.views > 0 ? { page: bucket.top_page.slug } : {}),
  };
}

function peakText(
  text: string,
  source: TopSource | null,
  topPage: InsightData['series']['points'][number]['top_page'],
  views: number
): string {
  const prominentSource =
    source && source.channel !== 'direct' && views > 0 && atLeast(source.views / views, 0.3) ? source : null;
  const page = topPage && topPage.views > 0 ? topPage : null;

  if (prominentSource && page) {
    return `${text} ${page.path} led with ${count(page.views)} views. ${prominentSource.name} sent ${percent(prominentSource.views / views)} of all views.`;
  }

  if (prominentSource) {
    return `${text} ${prominentSource.name} sent ${percent(prominentSource.views / views)} of the views.`;
  }

  if (page) {
    return `${text} ${page.path} led with ${count(page.views)} views.`;
  }

  return text;
}

function newSource(data: InsightData): Insight | null {
  if (data.period === 'all' || data.previous.views <= 0) {
    return null;
  }

  const candidates = data.referrers.filter((r) => r.previous_views === 0 && r.views >= 5);
  const [best] = [...candidates].sort((a, b) => b.views - a.views);
  if (!best) {
    return null;
  }

  return {
    kind: 'new_source',
    tone: 'good',
    lead: `New source: ${best.name}.`,
    text: `It sent ${count(best.views)} views. It sent none in the ${PREVIOUS_PERIOD[data.period]}.`,
  };
}

function risingPage(data: InsightData): Insight | null {
  if (data.period === 'all' || data.page !== null || data.previous.views <= 0) {
    return null;
  }

  const candidates = data.pages.filter(
    (p) => p.views >= 10 && p.views >= 2 * p.previous_views && p.views - p.previous_views >= 10
  );
  const [best] = [...candidates].sort((a, b) => b.views - b.previous_views - (a.views - a.previous_views));
  if (!best) {
    return null;
  }

  const text =
    best.previous_views === 0
      ? `It had no views in the ${PREVIOUS_PERIOD[data.period]}. It has ${count(best.views)} now.`
      : `Views went from ${count(best.previous_views)} to ${count(best.views)}.`;

  return { kind: 'rising_page', tone: 'good', lead: `Rising: ${best.path}.`, text, page: best.slug };
}

function aiAssistants(data: InsightData): Insight | null {
  const channel = data.channels.find((c) => c.channel === 'ai');
  if (!channel || channel.views < 3) {
    return null;
  }

  const [topAssistant] = data.referrers.filter((r) => r.channel === 'ai').sort((a, b) => b.views - a.views);
  const external = Math.max(data.summary.external_views, channel.views);
  let text = `${count(channel.views)} views (${percent(channel.views / external)}) came from AI assistants`;
  text += topAssistant ? `, most from ${topAssistant.name}.` : '.';
  if (data.period !== 'all' && channel.previous_views > 0 && channel.previous_views < channel.views) {
    text += ` Up from ${count(channel.previous_views)}.`;
  }

  return { kind: 'ai_assistants', tone: 'good', lead: 'AI assistants send readers.', text };
}

function deepRead(data: InsightData): Insight | null {
  const siteAverage = data.summary.avg_engaged_seconds;
  if (data.page !== null || siteAverage === null) {
    return null;
  }

  const threshold = Math.max(60, 1.5 * siteAverage);
  const candidates = data.pages.filter(
    (p) => p.timed_views >= 10 && p.avg_engaged_seconds !== null && atLeast(p.avg_engaged_seconds, threshold)
  );
  const [best] = [...candidates].sort((a, b) => (b.avg_engaged_seconds ?? 0) - (a.avg_engaged_seconds ?? 0));
  if (!best || best.avg_engaged_seconds === null) {
    return null;
  }

  let text = `Readers stay ${duration(best.avg_engaged_seconds)} on it, ${times(best.avg_engaged_seconds / siteAverage)} your average.`;
  const rank = data.pages.indexOf(best) + 1;
  if (rank >= 4) {
    text += ` It is only #${rank} by views.`;
  }

  return { kind: 'deep_read', tone: 'good', lead: `Read closely: ${best.path}.`, text, page: best.slug };
}

function readToEnd(data: InsightData): Insight | null {
  const candidates = data.pages.filter(
    (page) => page.scroll_views >= 10 && page.avg_scroll_depth !== null && atLeast(page.avg_scroll_depth, 75)
  );
  const [best] = [...candidates].sort((a, b) => (b.avg_scroll_depth ?? 0) - (a.avg_scroll_depth ?? 0));
  if (!best || best.avg_scroll_depth === null) {
    return null;
  }

  return {
    kind: 'read_to_end',
    tone: 'good',
    lead: `Deep scrolling on ${best.path}.`,
    text: `Average depth was ${percent(best.avg_scroll_depth / 100)} across ${count(best.scroll_views)} measured page views.`,
    page: best.slug,
  };
}

function channelShift(data: InsightData): Insight | null {
  // Shares use views from outside the site, the same base as the Sources list and the summary.
  if (data.period === 'all' || data.previous.external_views < 20 || data.summary.external_views < 20) {
    return null;
  }

  let best: { channel: SourceGroup; now: number; before: number; change: number } | null = null;
  for (const row of data.channels) {
    if (row.channel === 'internal' || (row.views < 10 && row.previous_views < 10)) {
      continue;
    }

    const now = row.views / data.summary.external_views;
    const before = row.previous_views / data.previous.external_views;
    const change = now - before;
    if (best === null || Math.abs(change) > Math.abs(best.change)) {
      best = { channel: row.channel, now, before, change };
    }
  }

  if (best === null || !atLeast(Math.abs(best.change), 0.1)) {
    return null;
  }

  const up = best.change > 0;
  const name = channelName(best.channel);
  let lead: string;
  if (best.channel === 'direct') {
    lead = up ? 'More direct visits.' : 'Fewer direct visits.';
  } else {
    lead = `${up ? 'More' : 'Fewer'} visits from ${name}.`;
  }

  return {
    kind: 'channel_shift',
    tone: up ? 'good' : 'neutral',
    lead,
    text: `${capitalize(name)} brought ${percent(best.now)} of views, ${up ? 'up' : 'down'} from ${percent(best.before)}.`,
  };
}

function fadingPage(data: InsightData, previousPages: PreviousPage[]): Insight | null {
  if (data.period === 'all' || data.page !== null) {
    return null;
  }

  const currentViews = new Map(data.pages.map((p) => [p.slug, p.views]));
  const listIsComplete = data.pages.length < PAGE_LIST_LIMIT;
  let best: { page: PreviousPage; now: number } | null = null;
  for (const page of previousPages) {
    const listed = currentViews.get(page.slug);
    // A page missing from a full list may still have views, so its count is unknown.
    if (listed === undefined && !listIsComplete) {
      continue;
    }

    const now = listed ?? 0;
    if (page.views < 20 || now > 0.5 * page.views) {
      continue;
    }

    if (best === null || page.views - now > best.page.views - best.now) {
      best = { page, now };
    }
  }

  if (best === null) {
    return null;
  }

  return {
    kind: 'fading_page',
    tone: 'bad',
    lead: `Fading: ${best.page.path}.`,
    text: `Views fell from ${count(best.page.views)} to ${count(best.now)}.`,
    page: best.page.slug,
  };
}

function deviceGap(data: InsightData): Insight | null {
  const desktop = data.devices.find((d) => d.name === 'desktop');
  const mobile = data.devices.find((d) => d.name === 'mobile');
  if (!desktop || !mobile) {
    return null;
  }

  const desktopAverage = desktop.avg_engaged_seconds;
  const mobileAverage = mobile.avg_engaged_seconds;
  if (desktopAverage === null || mobileAverage === null || desktop.timed_views < 10 || mobile.timed_views < 10) {
    return null;
  }

  const ratio = Math.max(desktopAverage, mobileAverage) / Math.min(desktopAverage, mobileAverage);
  if (!atLeast(ratio, 1.5)) {
    return null;
  }

  const mobileLeavesSooner = mobileAverage < desktopAverage;
  const shorter = mobileLeavesSooner ? 'Mobile' : 'Desktop';
  const longer = mobileLeavesSooner ? 'Desktop' : 'Mobile';
  const shorterAverage = Math.min(desktopAverage, mobileAverage);
  const longerAverage = Math.max(desktopAverage, mobileAverage);

  return {
    kind: 'device_gap',
    tone: 'neutral',
    lead: `${shorter} readers leave sooner.`,
    text: `They stay ${duration(shorterAverage)} on average. ${longer} readers stay ${duration(longerAverage)}.`,
  };
}

function channelGap(data: InsightData): Insight | null {
  const timed = data.channels.filter(
    (c) => c.channel !== 'internal' && c.channel !== 'direct' && c.timed_views >= 10 && c.avg_engaged_seconds !== null
  );
  if (timed.length < 2) {
    return null;
  }

  const byAverage = [...timed].sort((a, b) => (b.avg_engaged_seconds ?? 0) - (a.avg_engaged_seconds ?? 0));
  const longest = byAverage[0];
  const shortest = byAverage[byAverage.length - 1];
  const longestAverage = longest.avg_engaged_seconds ?? 0;
  const shortestAverage = shortest.avg_engaged_seconds ?? 0;
  if (shortestAverage <= 0 || !atLeast(longestAverage / shortestAverage, 2)) {
    return null;
  }

  return {
    kind: 'channel_gap',
    tone: 'neutral',
    lead: `Visitors from ${channelName(longest.channel)} read longest.`,
    text: `They stay ${duration(longestAverage)}, ${times(longestAverage / shortestAverage)} longer than visitors from ${channelName(shortest.channel)} (${duration(shortestAverage)}).`,
  };
}

function earlyDropoff(data: InsightData): Insight | null {
  const candidates = data.pages.filter(
    (page) => page.scroll_views >= 10 && page.avg_scroll_depth !== null && page.avg_scroll_depth < 35
  );
  const [worst] = [...candidates].sort((a, b) => (a.avg_scroll_depth ?? 0) - (b.avg_scroll_depth ?? 0));
  if (!worst || worst.avg_scroll_depth === null) {
    return null;
  }

  return {
    kind: 'early_dropoff',
    tone: 'bad',
    lead: `Short scrolls on ${worst.path}.`,
    text: `Average depth was ${percent(worst.avg_scroll_depth / 100)} across ${count(worst.scroll_views)} measured page views.`,
    page: worst.slug,
  };
}

function topPageShare(data: InsightData): Insight | null {
  if (data.page !== null || data.pages.length < 3 || data.summary.views <= 0) {
    return null;
  }

  const [top] = data.pages;
  const share = top.views / data.summary.views;
  if (!atLeast(share, 0.4)) {
    return null;
  }

  return {
    kind: 'top_page_share',
    tone: 'neutral',
    lead: 'One page brings a large share of views.',
    text: `${top.path} brought ${percent(share)} of all views.`,
    page: top.slug,
  };
}

function quickExits(data: InsightData): Insight | null {
  const { bins, total } = data.engagement;
  if (total < 20 || bins.length === 0) {
    return null;
  }

  const share = bins[0].views / total;
  if (!atLeast(share, 0.4)) {
    return null;
  }

  return {
    kind: 'quick_exits',
    tone: 'bad',
    lead: 'Quick exits.',
    text: `${percent(share)} of page views ended within 10 seconds.`,
  };
}

const WINDOW_HOURS = 3;

function bestTime(data: InsightData): Insight | null {
  if (data.period === '24h' || data.series.granularity === 'hour') {
    return null;
  }

  const total = data.hours.reduce((sum, cell) => sum + cell.views, 0);
  if (total < 50) {
    return null;
  }

  const byDay = new Array<number>(7).fill(0);
  const byHour = new Array<number>(24).fill(0);
  for (const cell of data.hours) {
    byDay[cell.day] += cell.views;
    byHour[cell.hour] += cell.views;
  }

  let bestDay = 0;
  for (let day = 1; day < byDay.length; day++) {
    if (byDay[day] > byDay[bestDay]) {
      bestDay = day;
    }
  }

  let bestStart = 0;
  let bestSum = -1;
  for (let start = 0; start < 24; start++) {
    let sum = 0;
    for (let offset = 0; offset < WINDOW_HOURS; offset++) {
      sum += byHour[(start + offset) % 24];
    }

    if (sum > bestSum) {
      bestSum = sum;
      bestStart = start;
    }
  }

  return {
    kind: 'best_time',
    tone: 'neutral',
    lead: 'Best time to publish.',
    text: `Most views come on ${WEEKDAYS_PLURAL[bestDay]}, between ${hourLabel(bestStart)} and ${hourLabel(bestStart + WINDOW_HOURS)} (${offsetName(data.tz_offset)}).`,
  };
}

// The order here is the priority order of the insights.
const RULES: Rule[] = [
  peak,
  newSource,
  risingPage,
  aiAssistants,
  deepRead,
  readToEnd,
  channelShift,
  fadingPage,
  deviceGap,
  channelGap,
  topPageShare,
  quickExits,
  earlyDropoff,
  bestTime,
];

export function buildInsights(data: InsightData, previousPages: PreviousPage[]): Insight[] {
  const insights: Insight[] = [];
  for (const rule of RULES) {
    const insight = rule(data, previousPages);
    if (insight) {
      insights.push(insight);
    }
  }

  return insights.slice(0, MAX_INSIGHTS);
}
