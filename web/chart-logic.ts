import type { Breakdown, Totals } from '../src/types';

export type MetricKey = 'visitors' | 'views' | 'views_per_visitor' | 'bounce_rate' | 'avg_engaged_seconds' | 'likes';

export type MetricKind = 'count' | 'decimal' | 'percent' | 'duration';

export interface MetricDefinition {
  key: MetricKey;
  label: string;
  kind: MetricKind;
  unit: string;
  help: string;
  lowerIsBetter?: boolean;
}

export interface MetricDelta {
  text: string;
  direction: -1 | 0 | 1;
  tone: 'good' | 'bad' | 'flat';
}

export const metricDefinitions: MetricDefinition[] = [
  {
    key: 'visitors',
    label: 'Visitors',
    kind: 'count',
    unit: 'visitors',
    help: 'Different people, counted without cookies.',
  },
  {
    key: 'views',
    label: 'Page views',
    kind: 'count',
    unit: 'page views',
    help: 'Every time a page was opened.',
  },
  {
    key: 'views_per_visitor',
    label: 'Views per visitor',
    kind: 'decimal',
    unit: 'pages per visitor',
    help: 'Pages one visitor opened, on average.',
  },
  {
    key: 'bounce_rate',
    label: 'Bounce rate',
    kind: 'percent',
    unit: 'bounced',
    help: 'Visitors who left after one page.',
    lowerIsBetter: true,
  },
  {
    key: 'avg_engaged_seconds',
    label: 'Time on page',
    kind: 'duration',
    unit: 'on average',
    help: 'How long a page stayed open and visible, on average.',
  },
  {
    key: 'likes',
    label: 'Likes',
    kind: 'count',
    unit: 'likes',
    help: 'Hearts readers gave your pages.',
  },
];

const metricKeys = new Set<MetricKey>(metricDefinitions.map((metric) => metric.key));
const idBasedMetrics = new Set<MetricKey>(['visitors', 'views_per_visitor', 'bounce_rate']);

export function visitorsCounted(totals: Totals): boolean {
  if (totals.views === 0) {
    return true;
  }

  const identifiedViews = Math.round((totals.views_per_visitor ?? 0) * totals.visitors);
  return identifiedViews >= totals.views / 2;
}

export function visitorCoveragePercent(totals: Totals): number {
  if (totals.views <= 0) {
    return 100;
  }

  const identifiedViews = Math.round((totals.views_per_visitor ?? 0) * totals.visitors);
  return Math.max(0, Math.min(100, Math.round((identifiedViews / totals.views) * 100)));
}

export function defaultMetric(data: Breakdown): MetricKey {
  return visitorsCounted(data.summary) && data.summary.visitors > 0 ? 'visitors' : 'views';
}

export function resolveMetric(
  data: Breakdown,
  requested: unknown,
  manuallySelected: boolean,
  likesVisible = true,
): MetricKey {
  if (typeof requested !== 'string' || !metricKeys.has(requested as MetricKey)) {
    return defaultMetric(data);
  }

  const metric = requested as MetricKey;
  if (metric === 'likes' && !likesVisible) {
    return defaultMetric(data);
  }

  if (metric === 'visitors' && !manuallySelected && !visitorsCounted(data.summary)) {
    return defaultMetric(data);
  }

  return metric;
}

export function canCompare(data: Breakdown, metric: MetricKey): boolean {
  const previous = data.previous;
  if (data.period === 'all' || previous.views <= 0 || previous[metric] === null) {
    return false;
  }

  return !idBasedMetrics.has(metric) || visitorsCounted(previous);
}

export function metricDelta(
  metric: MetricKey,
  current: number | null | undefined,
  previous: number | null | undefined,
): MetricDelta {
  if (current === null || current === undefined || previous === null || previous === undefined) {
    return { text: 'no data before', direction: 0, tone: 'flat' };
  }

  const definition = metricDefinitions.find((candidate) => candidate.key === metric);
  const lowerIsBetter = definition?.lowerIsBetter ?? false;
  if (metric === 'bounce_rate') {
    const points = Math.round((current - previous) * 100);
    if (points === 0) {
      return { text: 'no change', direction: 0, tone: 'flat' };
    }

    const direction = Math.sign(points) as -1 | 1;
    return {
      text: `${points > 0 ? '+' : ''}${points} pts`,
      direction,
      tone: lowerIsBetter ? (direction < 0 ? 'good' : 'bad') : direction > 0 ? 'good' : 'bad',
    };
  }

  if (previous === 0) {
    return current > 0
      ? { text: 'new', direction: 1, tone: lowerIsBetter ? 'bad' : 'good' }
      : { text: 'none before', direction: 0, tone: 'flat' };
  }

  const change = Math.round(((current - previous) / previous) * 100);
  if (change === 0) {
    return { text: 'no change', direction: 0, tone: 'flat' };
  }

  const direction = Math.sign(change) as -1 | 1;
  return {
    text: `${change > 0 ? '+' : ''}${Math.abs(change) > 999 ? '>999' : change}%`,
    direction,
    tone: lowerIsBetter ? (direction < 0 ? 'good' : 'bad') : direction > 0 ? 'good' : 'bad',
  };
}

export type FilterQuery = Partial<
  Record<
    | 'page'
    | 'utm_source'
    | 'utm_medium'
    | 'utm_campaign'
    | 'channel'
    | 'referrer'
    | 'device'
    | 'browser'
    | 'os'
    | 'country'
    | 'city'
    | 'excludePage'
    | 'excludeChannel'
    | 'excludeReferrer'
    | 'excludeDevice'
    | 'excludeBrowser'
    | 'excludeOs'
    | 'excludeCountry'
    | 'excludeCity',
    unknown
  >
>;

export function canShowLikes(filters: FilterQuery): boolean {
  return ![
    filters.utm_source,
    filters.utm_medium,
    filters.utm_campaign,
    filters.channel,
    filters.referrer,
    filters.excludeChannel,
    filters.excludeReferrer,
  ].some((value) => {
    if (Array.isArray(value)) {
      return value.some((part) => String(part).length > 0);
    }

    return value !== undefined && value !== null && String(value).length > 0;
  });
}

export interface HeatmapPeak {
  day: number;
  hour: number;
  views: number;
}

export interface HeatmapGrid {
  rows: number[][];
  total: number;
  percentileMax: number;
  peak: HeatmapPeak | null;
}

export function buildHeatmapGrid(points: Array<{ day: number; hour: number; views: number }>): HeatmapGrid {
  const rows = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  let total = 0;

  for (const point of points) {
    if (
      !Number.isInteger(point.day) ||
      !Number.isInteger(point.hour) ||
      point.day < 0 ||
      point.day >= 7 ||
      point.hour < 0 ||
      point.hour >= 24 ||
      !Number.isFinite(point.views) ||
      point.views < 0
    ) {
      continue;
    }

    rows[point.day][point.hour] += point.views;
    total += point.views;
  }

  const positive = rows
    .flat()
    .filter((views) => views > 0)
    .sort((left, right) => left - right);
  const percentileMax =
    positive.length > 0 ? positive[Math.min(positive.length - 1, Math.floor(positive.length * 0.95))] : 0;

  let peak: HeatmapPeak | null = null;
  for (let day = 0; day < rows.length; day += 1) {
    for (let hour = 0; hour < rows[day].length; hour += 1) {
      const views = rows[day][hour];
      if (views > 0 && (!peak || views > peak.views)) {
        peak = { day, hour, views };
      }
    }
  }

  return { rows, total, percentileMax, peak };
}

export function heatLevel(views: number, percentileMax: number): number {
  if (views <= 0 || percentileMax <= 0) {
    return 0;
  }

  return Math.max(1, Math.min(5, Math.ceil((Math.min(views, percentileMax) / percentileMax) * 5)));
}

export function csvText(rows: Array<Array<string | number | null>>): string {
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}

function csvCell(value: string | number | null): string {
  if (value === null) {
    return '""';
  }

  let text = String(value);
  const firstVisibleCharacter = text.trimStart().charAt(0);
  if (typeof value === 'string' && ['=', '+', '-', '@'].includes(firstVisibleCharacter)) {
    text = `'${text}`;
  }

  return `"${text.replaceAll('"', '""')}"`;
}
