<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  ChartSplineIcon,
  LightbulbIcon,
  TrendingDownIcon,
  TrendingUpIcon,
  ArrowUpRightIcon,
  ClockIcon,
  InfoIcon,
} from '@lucide/vue';
import type { Breakdown, Granularity, Insight, SeriesPoint } from '../src/types';
import { useLocalList, validNote, type Note } from './local-reports';
import { localDate } from '../src/report-dates';
import ChartNotes from './components/ChartNotes.vue';
import BucketDetails from './components/BucketDetails.vue';
import CardHelp from './components/CardHelp.vue';
import ViewDataButton from './components/ViewDataButton.vue';
import ChartDataDialog from './components/ChartDataDialog.vue';
import {
  canCompare,
  canShowLikes,
  metricDelta,
  metricDefinitions,
  resolveMetric,
  visitorsCounted,
  type MetricKey,
} from './chart-logic';

const props = defineProps<{
  data: Breakdown;
  loading: boolean;
  account: string | null;
}>();

const emit = defineEmits<{
  filter: [patch: Record<string, string | null>];
}>();

const route = useRoute();
const integerFormat = new Intl.NumberFormat('en-US');
const chartHost = ref<HTMLElement | null>(null);
const chartSvg = ref<SVGSVGElement | null>(null);
const chartWidth = ref(680);
const ongoing = computed(() => props.data.ongoing);
const selectedIndex = ref<number | null>(null);
const activeIndex = ref<number | null>(null);
const showPrevious = ref(true);
const tableOpen = ref(false);
const routeMetricWasSelected = ref(false);

let lastRouteMetric = route.query.metric;
let resizeObserver: ResizeObserver | null = null;
let invalidMetricCleared: unknown = undefined;

const routeMetric = computed(() => {
  const value = route.query.metric;
  return typeof value === 'string' ? value : null;
});

const likesVisible = computed(() => canShowLikes(route.query));

const metric = computed(() =>
  resolveMetric(props.data, routeMetric.value, routeMetricWasSelected.value, likesVisible.value),
);

const metricDefinition = computed(() => {
  return metricDefinitions.find((definition) => definition.key === metric.value) ?? metricDefinitions[1];
});

const metricHasPrevious = computed(() => canCompare(props.data, metric.value));
const previousVisible = computed(() => metricHasPrevious.value && showPrevious.value);
const currentSeries = computed(() => props.data.series.points);
const previousSeries = computed(() => props.data.series.previous ?? []);
const granularity = computed(() => props.data.series.granularity);
const periodPhrase = computed(() =>
  !ongoing.value && props.data.period !== 'custom' ? 'selected period' : periodWords[props.data.period].now,
);
const {
  items: notes,
  error: noteError,
  save: saveNotes,
} = useLocalList('notes', props.data.site, props.account, validNote);
const lastDay = computed(() =>
  localDate(new Date(Date.parse(props.data.range.to) - (ongoing.value ? 0 : 1)), props.data.tz_offset),
);
const markers = computed(() => {
  const grouped = new Map<number, Note[]>();
  const firstDay = localDate(new Date(props.data.range.from), props.data.tz_offset);
  for (const note of notes.value) {
    if (note.date < firstDay || note.date > lastDay.value) {
      continue;
    }

    const index = currentSeries.value.findIndex(
      ({ bucket }) => bucket.startsWith(note.date) || note.date.startsWith(bucket),
    );
    if (index >= 0) {
      const group = grouped.get(index) ?? [];
      group.push(note);
      grouped.set(index, group);
    }
  }

  return grouped;
});
const currentMetricValue = (point: SeriesPoint): number | null => point[metric.value];

const chartHeight = computed(() => {
  if (chartWidth.value < 500) {
    return 220;
  }

  if (chartWidth.value < 760) {
    return 248;
  }

  return 272;
});

const chartModel = computed(() => {
  const points = currentSeries.value;
  const count = points.length;
  const height = chartHeight.value;
  const width = chartWidth.value;
  const margin = { top: 14, right: 12, bottom: 30, left: 52 };
  const plotWidth = Math.max(1, width - margin.left - margin.right);
  const plotHeight = Math.max(1, height - margin.top - margin.bottom);
  const lastIndex = count - 1;
  const currentValues = points.map((point) => currentMetricValue(point));
  const previousValues = points.map((_, index) => {
    return previousVisible.value ? (previousSeries.value[index]?.[metric.value] ?? null) : null;
  });
  const maxValue = [...currentValues, ...previousValues].reduce<number>((largest, value) => {
    return value !== null && value > largest ? value : largest;
  }, 0);
  const scale = chartScale(maxValue, metricDefinition.value.kind);
  const stepX = count > 1 ? plotWidth / (count - 1) : 0;
  const x = (index: number): number => (count > 1 ? margin.left + stepX * index : margin.left + plotWidth / 2);
  const y = (value: number): number => margin.top + plotHeight - (value / scale.max) * plotHeight;
  const solidEnd = ongoing.value && count > 1 ? lastIndex - 1 : lastIndex;
  const labelEvery = Math.max(1, Math.ceil(count / Math.max(2, Math.floor(plotWidth / 74))));

  const labels: Array<{ x: number; label: string; anchor: 'start' | 'middle' | 'end' }> = [];
  if (count > 0) {
    const firstLabel = bucketTick(points[0].bucket, granularity.value, count, props.data.period);
    const firstX = x(0);
    const firstRight = firstX + tickLabelWidth(firstLabel);
    labels.push({ x: firstX, label: firstLabel, anchor: 'start' });

    if (lastIndex > 0) {
      const finalLabel = bucketTick(points[lastIndex].bucket, granularity.value, count, props.data.period);
      const finalX = x(lastIndex);
      const finalLeft = finalX - tickLabelWidth(finalLabel);
      let previousRight = firstRight;

      for (let index = labelEvery; index < lastIndex; index += labelEvery) {
        const label = bucketTick(points[index].bucket, granularity.value, count, props.data.period);
        const position = x(index);
        const halfWidth = tickLabelWidth(label) / 2;
        const left = position - halfWidth;
        const right = position + halfWidth;
        if (left >= previousRight + 8 && right <= finalLeft - 8) {
          labels.push({ x: position, label, anchor: 'middle' });
          previousRight = right;
        }
      }

      if (finalLeft >= previousRight + 8) {
        labels.push({ x: finalX, label: finalLabel, anchor: 'end' });
      }
    }
  }

  // A single reading between gaps has no line segment to draw.
  function isolatedPoints(values: Array<number | null>) {
    return values.flatMap((value, index) =>
      value === null || values[index - 1] != null || values[index + 1] != null
        ? []
        : [{ x: x(index), y: y(value), index }],
    );
  }

  const dots = isolatedPoints(currentValues);
  const previousDots = previousVisible.value ? isolatedPoints(previousValues) : [];
  const peakIndex =
    metricDefinition.value.kind === 'count'
      ? currentValues.reduce<number>((best, value, index) => {
          if (value === null) {
            return best;
          }

          const bestValue = currentValues[best];
          return bestValue === null || bestValue === undefined || value > bestValue ? index : best;
        }, -1)
      : -1;
  const peakValue = peakIndex >= 0 ? (currentValues[peakIndex] ?? null) : null;
  const peakPoint = peakIndex >= 0 ? points[peakIndex] : undefined;
  const sourceName = peakPoint?.top_source?.name;
  const cappedSourceName = sourceName && sourceName.length > 18 ? `${sourceName.slice(0, 17)}…` : sourceName;
  const sourceLabel =
    width >= 500 &&
    peakPoint?.top_source &&
    peakPoint.views > 0 &&
    peakPoint.top_source.name !== 'Direct' &&
    peakPoint.top_source.views / peakPoint.views >= 0.3
      ? ` · ${cappedSourceName}`
      : '';
  const peak =
    peakValue !== null && peakValue > 0
      ? {
          x: x(peakIndex),
          y: y(peakValue),
          label: formatMetric(metricDefinition.value, peakValue),
          date: `${bucketTick(peakPoint!.bucket, granularity.value, count, props.data.period)}${sourceLabel}`,
        }
      : null;

  return {
    width,
    height,
    margin,
    plotWidth,
    plotHeight,
    lastIndex,
    x,
    y,
    ticks: scale.ticks.map((value) => ({ value, y: y(value), label: tickText(value, metricDefinition.value.kind) })),
    labels,
    currentPath: pathFor(currentValues, x, y, 0, solidEnd),
    previousPath: previousVisible.value ? pathFor(previousValues, x, y, 0, lastIndex) : '',
    partialPath: ongoing.value && count > 1 ? pathFor(currentValues, x, y, lastIndex - 1, lastIndex) : '',
    areaPath: areaFor(currentValues, x, y, margin.top + plotHeight),
    dots,
    previousDots,
    peak,
    currentValues,
    previousValues,
    hitX: margin.left - (count > 1 ? stepX / 2 : 0),
    hitWidth: plotWidth + (count > 1 ? stepX : 0),
  };
});

const activePoint = computed(() => {
  if (activeIndex.value === null) {
    return null;
  }

  const point = currentSeries.value[activeIndex.value];
  if (!point) {
    return null;
  }

  const previousPoint = previousSeries.value[activeIndex.value];
  return { point, previousPoint, index: activeIndex.value };
});

const tableHeaders = computed(() => [
  capitalize(granularity.value),
  'This period',
  ...(previousVisible.value ? [capitalize(periodWords[props.data.period].before)] : []),
]);

const tableRows = computed(() =>
  currentSeries.value
    .map((point, index) => {
      const row: Array<string | number | null> = [
        bucketLong(point.bucket, granularity.value),
        formatMetric(metricDefinition.value, currentMetricValue(point)),
      ];

      if (previousVisible.value) {
        const previousPoint = previousSeries.value[index];
        row.push(
          previousPoint
            ? `${formatMetric(metricDefinition.value, previousPoint[metric.value])} (${bucketLong(previousPoint.bucket, granularity.value)})`
            : '—',
        );
      }

      return row;
    })
    .reverse(),
);

const chartTitle = computed(() => `${metricDefinition.value.label} over time`);
const chartDialogTitle = computed(() => `${metricDefinition.value.label} per ${granularity.value}`);
const chartFileName = computed(() => `overview-${metric.value}-${props.data.period}`);
const chartAccessibleLabel = computed(() => {
  const comparison = previousVisible.value ? `, compared with the ${periodWords[props.data.period].before}` : '';
  return `${metricDefinition.value.label} per ${granularity.value}, ${periodPhrase.value}${comparison}. Use the arrow keys to read each value. Press Enter for top pages and sources.`;
});

const comparisonNote = computed(() => {
  const { ongoing, previous_range: previous, tz_offset: offset, range } = props.data;
  if (!ongoing || !previous) {
    return '';
  }

  const shifted = (time: string) => new Date(Date.parse(time) + offset * 60_000).toISOString();
  const end = shifted(previous.to);
  if (end.slice(11, 16) !== shifted(range.to).slice(11, 16)) {
    return 'Comparison capped at the end of February.';
  }

  return 'Compared through ' + end.slice(11, 16) + ' local time.';
});
const activeSummary = computed(() => {
  const active = activePoint.value;
  if (!active) {
    return '';
  }

  const date = bucketLong(active.point.bucket, granularity.value);
  const value = formatMetric(metricDefinition.value, currentMetricValue(active.point));
  const notesHere = markers.value
    .get(active.index)
    ?.map((note) => note.text)
    .join('. ');
  const current = `${date}: ${value} ${metricDefinition.value.unit}` + (notesHere ? '. ' + notesHere : '');
  if (!previousVisible.value || !active.previousPoint) {
    return current;
  }

  const before = formatMetric(metricDefinition.value, active.previousPoint[metric.value]);
  return `${current}. Previous period: ${before} on ${bucketLong(active.previousPoint.bucket, granularity.value)}.`;
});

const activeDelta = computed(() => {
  const active = activePoint.value;
  if (!active || !active.previousPoint) {
    return null;
  }

  const change = metricDelta(metric.value, currentMetricValue(active.point), active.previousPoint[metric.value]);
  if (['no data before', 'none before', 'new', 'no change'].includes(change.text)) {
    return null;
  }

  return change.text;
});

const insightEmpty = computed(() =>
  props.data.period === 'all'
    ? 'Nothing stands out overall. Notes appear here when a day, a page or a source is unusual.'
    : `Nothing stands out in the ${periodPhrase.value}. Notes appear here when a day, a page or a source is unusual.`,
);

watch(
  () => route.query.metric,
  (nextValue) => {
    if (nextValue === lastRouteMetric) {
      return;
    }

    lastRouteMetric = nextValue;
    routeMetricWasSelected.value = typeof nextValue === 'string' && nextValue.length > 0;
    invalidMetricCleared = undefined;
    activeIndex.value = null;
  },
);

watch(
  [() => route.query.metric, likesVisible, () => props.data],
  () => {
    const requested = routeMetric.value;
    const staleVisitorMetric =
      requested === 'visitors' && !routeMetricWasSelected.value && !visitorsCounted(props.data.summary);
    const hiddenLikeMetric = requested === 'likes' && !likesVisible.value;

    if ((staleVisitorMetric || hiddenLikeMetric) && invalidMetricCleared !== route.query.metric) {
      invalidMetricCleared = route.query.metric;
      emit('filter', { metric: null });
    }
  },
  { immediate: true },
);

watch([metric, () => props.data, () => props.loading, previousVisible], () => {
  selectedIndex.value = null;
  activeIndex.value = null;
});

function resizeChart(): void {
  if (chartHost.value) {
    chartWidth.value = Math.max(280, Math.floor(chartHost.value.clientWidth));
  }
}

onMounted(() => {
  resizeChart();
  if (chartHost.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(resizeChart);
    resizeObserver.observe(chartHost.value);
  }
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
});

function selectFromPointer(event: MouseEvent): void {
  if (props.loading) {
    return;
  }

  onPointerMove(event);
  selectedIndex.value = activeIndex.value;
}

const detail = computed(() => {
  if (selectedIndex.value === null || props.loading) {
    return null;
  }

  const point = currentSeries.value[selectedIndex.value];
  const previous = previousSeries.value[selectedIndex.value];
  return point
    ? {
        bucket: point.bucket,
        title: bucketLong(point.bucket, granularity.value),
        previous: previous
          ? { label: bucketLong(previous.bucket, granularity.value), views: previous.views }
          : undefined,
      }
    : null;
});

function onPointerMove(event: MouseEvent): void {
  const element = chartSvg.value;
  if (!element || currentSeries.value.length === 0) {
    return;
  }

  const bounds = element.getBoundingClientRect();
  const scale = chartWidth.value / Math.max(1, bounds.width);
  const x = (event.clientX - bounds.left) * scale;
  const model = chartModel.value;
  const plotX = x - model.margin.left;
  const stepX = currentSeries.value.length > 1 ? model.plotWidth / (currentSeries.value.length - 1) : 0;
  const index = stepX === 0 ? 0 : Math.round(plotX / stepX);
  activeIndex.value = Math.max(0, Math.min(currentSeries.value.length - 1, index));
}

function onChartKeydown(event: KeyboardEvent): void {
  if (currentSeries.value.length === 0) {
    return;
  }

  if (event.key === 'Enter' && !props.loading) {
    event.preventDefault();
    selectedIndex.value = activeIndex.value ?? 0;
    return;
  }

  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault();
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const start = activeIndex.value ?? 0;
    activeIndex.value = Math.max(0, Math.min(currentSeries.value.length - 1, start + delta));
  }
}

function clearActivePoint(): void {
  if (document.activeElement !== chartSvg.value) {
    activeIndex.value = null;
  }
}

function onInsightPage(insight: Insight): void {
  if (insight.page) {
    emit('filter', { page: insight.page, excludePage: null });
  }
}

function insightIcon({ tone, kind }: Insight) {
  if (kind === 'best_time') {
    return ClockIcon;
  }

  if (tone === 'good') {
    return TrendingUpIcon;
  }

  if (tone === 'bad' || kind === 'channel_shift') {
    return TrendingDownIcon;
  }

  return InfoIcon;
}

function chartScale(maximum: number, kind: string): { max: number; ticks: number[] } {
  let step: number;
  if (kind === 'duration') {
    const durationSteps = [5, 10, 15, 30, 60, 120, 180, 300, 600, 900, 1200, 1800];
    step = durationSteps.find((candidate) => candidate * 4 >= maximum) ?? 1800;
  } else if (kind === 'percent') {
    step = maximum <= 0 ? 0.25 : Math.max(0.05, niceStep(maximum / 4));
  } else if (kind === 'decimal') {
    step = maximum <= 0 ? 0.5 : niceStep(maximum / 4);
  } else {
    step = maximum <= 0 ? 1 : Math.max(1, niceStep(maximum / 4));
  }

  const max = Math.max(step, Math.ceil(maximum / step - 1e-9) * step);
  const top = kind === 'percent' ? Math.min(1, max) : max;
  const ticks: number[] = [];
  for (let value = 0; value <= top + 1e-9; value += step) {
    ticks.push(value);
  }

  return { max: top, ticks };
}

function niceStep(raw: number): number {
  const power = 10 ** Math.floor(Math.log10(raw));
  const multiplier = [1, 2, 5, 10].find((value) => value * power >= raw);
  return (multiplier ?? 10) * power;
}

function pathFor(
  values: Array<number | null>,
  x: (index: number) => number,
  y: (value: number) => number,
  from: number,
  to: number,
): string {
  let path = '';
  let penDown = false;
  for (let index = from; index <= to; index += 1) {
    const value = values[index];
    if (value === null || value === undefined) {
      penDown = false;
      continue;
    }

    path += `${penDown ? 'L' : 'M'}${x(index).toFixed(1)} ${y(value).toFixed(1)}`;
    penDown = true;
  }

  return path;
}

function areaFor(
  values: Array<number | null>,
  x: (index: number) => number,
  y: (value: number) => number,
  base: number,
): string {
  let path = '';
  let run: number[] = [];
  const flush = (): void => {
    if (run.length > 1) {
      path += `M${x(run[0]).toFixed(1)} ${base.toFixed(1)}`;
      for (const index of run) {
        path += `L${x(index).toFixed(1)} ${y(values[index]!).toFixed(1)}`;
      }
      path += `L${x(run[run.length - 1]).toFixed(1)} ${base.toFixed(1)}Z`;
    }

    run = [];
  };

  values.forEach((value, index) => {
    if (value === null || value === undefined) {
      flush();
    } else {
      run.push(index);
    }
  });
  flush();
  return path;
}

function bucketDate(bucket: string): Date {
  if (bucket.length === 7) {
    return new Date(`${bucket}-01T00:00:00Z`);
  }

  if (bucket.length === 10) {
    return new Date(`${bucket}T00:00:00Z`);
  }

  return new Date(`${bucket.replace(' ', 'T')}:00Z`);
}

function bucketTick(bucket: string, unit: Granularity, count: number, period: Breakdown['period']): string {
  const date = bucketDate(bucket);
  if (unit === 'hour') {
    return bucket.slice(11, 16);
  }

  if (unit === 'month') {
    if (period === 'all') {
      return dateText(date, { month: 'short', year: '2-digit' });
    }

    const month = dateText(date, { month: 'short' });
    return date.getUTCMonth() === 0 ? `${month} ${date.getUTCFullYear()}` : month;
  }

  if (count <= 8) {
    return `${dateText(date, { weekday: 'short' })} ${date.getUTCDate()}`;
  }

  return dateText(date, { month: 'short', day: 'numeric' });
}

function bucketLong(bucket: string, unit: Granularity): string {
  const date = bucketDate(bucket);
  if (unit === 'hour') {
    return `${dateText(date, { weekday: 'short', month: 'short', day: 'numeric' })}, ${bucket.slice(11, 16)}`;
  }

  if (unit === 'month') {
    return dateText(date, { month: 'long', year: 'numeric' });
  }

  return dateText(date, { weekday: 'short', month: 'short', day: 'numeric' });
}

function dateText(date: Date, options: Intl.DateTimeFormatOptions): string {
  return date.toLocaleDateString('en-US', { timeZone: 'UTC', ...options });
}

function tickLabelWidth(label: string): number {
  return Math.max(28, label.length * 6.2);
}

function formatMetric(definition: (typeof metricDefinitions)[number], value: number | null | undefined): string {
  if (value === null || value === undefined) {
    return '—';
  }

  if (definition.kind === 'percent') {
    return `${Math.round(value * 100)}%`;
  }

  if (definition.kind === 'duration') {
    return duration(value);
  }

  if (definition.kind === 'decimal') {
    return value.toFixed(1);
  }

  return integerFormat.format(Math.round(value));
}

function tickText(value: number, kind: string): string {
  if (kind === 'percent') {
    return `${Math.round(value * 100)}%`;
  }

  if (kind === 'duration') {
    return duration(value);
  }

  if (kind === 'decimal') {
    return Number.isInteger(value) ? String(value) : value.toFixed(1);
  }

  return integerFormat.format(Math.round(value));
}

function duration(seconds: number): string {
  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  if (minutes === 0) {
    return `${rest}s`;
  }

  return rest === 0 ? `${minutes}m` : `${minutes}m ${String(rest).padStart(2, '0')}s`;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

const periodWords: Record<Breakdown['period'], { now: string; before: string }> = {
  '24h': { now: 'last 24 hours', before: 'previous 24 hours' },
  '7d': { now: 'last 7 days', before: 'previous 7 days' },
  '30d': { now: 'last 30 days', before: 'previous 30 days' },
  '90d': { now: 'last 90 days', before: 'previous 90 days' },
  '12mo': { now: 'last 12 months', before: 'previous 12 months' },
  custom: { now: 'selected range', before: 'previous period' },
  all: { now: 'all time', before: 'previous period' },
};
</script>

<template>
  <div class="overview-component">
    <div class="overview-grid">
      <section class="overview-column" aria-label="Traffic trends">
        <div class="panel activity-panel">
          <header class="chart-heading">
            <div class="card-heading">
              <h2 class="section-title" id="activity-title"><ChartSplineIcon aria-hidden="true" />{{ chartTitle }}</h2>
              <CardHelp :title="chartTitle" :text="metricDefinition.help" />
            </div>
            <div class="flex gap-1">
              <ChartNotes :items="notes" :error="noteError" :save="saveNotes" :day="lastDay" />
              <ViewDataButton @click="tableOpen = true" />
            </div>
          </header>

          <div class="chart-legend">
            <span class="legend-current">
              <span class="legend-current-line" aria-hidden="true" />
              {{ capitalize(periodPhrase) }}
            </span>
            <button
              v-if="metricHasPrevious"
              type="button"
              class="previous-toggle"
              :aria-pressed="previousVisible"
              :aria-label="`${previousVisible ? 'Hide' : 'Show'} ${periodWords[data.period].before}`"
              @click="showPrevious = !showPrevious"
            >
              <span class="legend-previous-line" aria-hidden="true" />
              {{ capitalize(periodWords[data.period].before) }}
            </button>
          </div>

          <div ref="chartHost" class="chart-host">
            <svg
              v-if="currentSeries.length > 0"
              ref="chartSvg"
              class="chart-canvas"
              :viewBox="`0 0 ${chartModel.width} ${chartModel.height}`"
              role="group"
              tabindex="0"
              :aria-label="chartAccessibleLabel"
              @pointermove="onPointerMove"
              @click="selectFromPointer"
              aria-haspopup="dialog"
              @pointerleave="clearActivePoint"
              @focus="activeIndex ??= 0"
              @keydown="onChartKeydown"
              @blur="activeIndex = null"
            >
              <g v-for="tick in chartModel.ticks" :key="tick.value">
                <line
                  :x1="chartModel.margin.left"
                  :x2="chartModel.width - chartModel.margin.right"
                  :y1="tick.y"
                  :y2="tick.y"
                  :stroke="tick.value === 0 ? 'var(--line-strong)' : 'var(--line)'"
                  stroke-width="1"
                />
                <text
                  :x="chartModel.margin.left - 10"
                  :y="tick.y + 4"
                  text-anchor="end"
                  fill="var(--muted)"
                  font-size="11"
                >
                  {{ tick.label }}
                </text>
              </g>
              <path :d="chartModel.areaPath" fill="var(--chart-wash)" />
              <path
                v-if="previousVisible && chartModel.previousPath"
                :d="chartModel.previousPath"
                fill="none"
                stroke="var(--line-strong)"
                stroke-dasharray="4 4"
                stroke-width="1.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
              <path
                v-if="chartModel.currentPath"
                :d="chartModel.currentPath"
                fill="none"
                stroke="var(--chart)"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
              <path
                v-if="chartModel.partialPath && currentSeries.length > 1"
                :d="chartModel.partialPath"
                fill="none"
                stroke="var(--chart)"
                stroke-width="2"
                stroke-dasharray="5 4"
                stroke-linecap="round"
              />
              <circle
                v-for="dot in chartModel.previousDots"
                :key="`previous-${dot.index}`"
                :cx="dot.x"
                :cy="dot.y"
                r="2.5"
                fill="var(--panel)"
                stroke="var(--line-strong)"
                stroke-width="1.5"
              />
              <circle
                v-for="dot in chartModel.dots"
                :key="`current-${dot.index}`"
                :cx="dot.x"
                :cy="dot.y"
                r="2.4"
                fill="var(--panel)"
                stroke="var(--chart)"
                stroke-width="1.5"
              />
              <g v-if="chartModel.peak" aria-hidden="true">
                <circle
                  :cx="chartModel.peak.x"
                  :cy="chartModel.peak.y"
                  r="4"
                  fill="var(--chart)"
                  stroke="var(--panel)"
                  stroke-width="2"
                />
                <text
                  :x="chartModel.peak.x > chartModel.width / 2 ? chartModel.peak.x - 8 : chartModel.peak.x + 8"
                  :y="Math.max(chartModel.margin.top + 10, chartModel.peak.y - 10)"
                  :text-anchor="chartModel.peak.x > chartModel.width / 2 ? 'end' : 'start'"
                  fill="var(--ink)"
                  font-size="11"
                  font-weight="600"
                >
                  {{ chartModel.peak.label }} · {{ chartModel.peak.date }}
                </text>
              </g>
              <g v-if="activePoint">
                <line
                  :x1="chartModel.x(activePoint.index)"
                  :x2="chartModel.x(activePoint.index)"
                  :y1="chartModel.margin.top"
                  :y2="chartModel.margin.top + chartModel.plotHeight"
                  stroke="var(--line-strong)"
                  stroke-width="1"
                  stroke-dasharray="3 3"
                />
                <circle
                  v-if="chartModel.currentValues[activePoint.index] !== null"
                  :cx="chartModel.x(activePoint.index)"
                  :cy="chartModel.y(chartModel.currentValues[activePoint.index] ?? 0)"
                  r="4.5"
                  fill="var(--chart)"
                  stroke="var(--panel)"
                  stroke-width="2"
                />
                <circle
                  v-if="previousVisible && chartModel.previousValues[activePoint.index] !== null"
                  :cx="chartModel.x(activePoint.index)"
                  :cy="chartModel.y(chartModel.previousValues[activePoint.index] ?? 0)"
                  r="4"
                  fill="var(--subtle)"
                  stroke="var(--panel)"
                  stroke-width="2"
                />
              </g>
              <text
                v-for="(label, index) in chartModel.labels"
                :key="`${label.label}-${index}`"
                :x="label.x"
                :y="chartModel.height - 8"
                :text-anchor="label.anchor"
                fill="var(--muted)"
                font-size="11"
              >
                {{ label.label }}
              </text>
              <g
                v-for="[index] in markers"
                :key="'note-' + index"
                :transform="'translate(' + chartModel.x(index) + ',0)'"
                pointer-events="none"
                aria-hidden="true"
              >
                <line
                  :y1="chartModel.margin.top"
                  :y2="chartModel.height - chartModel.margin.bottom"
                  stroke="var(--accent)"
                  stroke-opacity=".48"
                  stroke-dasharray="3 3"
                />
                <circle :cy="chartModel.margin.top - 8" r="4" fill="var(--accent)" stroke="var(--panel)" />
              </g>
            </svg>
            <p v-else class="chart-empty">No time series is available for this period.</p>

            <div
              v-if="activePoint"
              class="chart-tooltip pointer-events-none absolute top-3 z-10 w-56 rounded-lg p-3 text-xs shadow-lg backdrop-blur"
              :style="{
                left: `${Math.max(4, Math.min(chartModel.x(activePoint.index) + 14, chartModel.width - 240))}px`,
              }"
              role="tooltip"
            >
              <p class="chart-tooltip-date">
                {{ bucketLong(activePoint.point.bucket, granularity)
                }}{{ ongoing && activePoint.index === currentSeries.length - 1 ? ' · so far' : '' }}
              </p>
              <p v-for="(note, i) in markers.get(activePoint.index)?.slice(0, 2)" :key="i" class="chart-note">
                {{ note.date }} · {{ note.text }}
              </p>
              <div class="mt-2 flex items-center justify-between gap-3">
                <span>{{ metricDefinition.label }}</span>
                <strong class="font-semibold tabular-nums">{{
                  formatMetric(metricDefinition, currentMetricValue(activePoint.point))
                }}</strong>
              </div>
              <div
                v-if="previousVisible && activePoint.previousPoint"
                class="mt-1.5 flex items-center justify-between gap-3 border-t pt-1.5"
              >
                <span class="chart-tooltip-muted">{{ capitalize(periodWords[data.period].before) }}</span>
                <span class="font-medium tabular-nums">
                  {{ formatMetric(metricDefinition, activePoint.previousPoint[metric]) }}
                  <span v-if="activeDelta" class="chart-tooltip-muted ml-1">({{ activeDelta }})</span>
                </span>
              </div>
              <div v-if="metric !== 'visitors'" class="mt-1.5 flex items-center justify-between gap-3">
                <span class="chart-tooltip-muted">Visitors</span>
                <span class="font-medium tabular-nums">{{ integerFormat.format(activePoint.point.visitors) }}</span>
              </div>
              <div
                v-if="metric !== 'avg_engaged_seconds' && activePoint.point.avg_engaged_seconds !== null"
                class="mt-1.5 flex items-center justify-between gap-3"
              >
                <span class="chart-tooltip-muted">Avg. time</span>
                <span class="font-medium tabular-nums">{{ duration(activePoint.point.avg_engaged_seconds) }}</span>
              </div>
              <div v-if="likesVisible && metric !== 'likes'" class="mt-1.5 flex items-center justify-between gap-3">
                <span class="chart-tooltip-muted">Likes</span>
                <span class="font-medium tabular-nums">{{ integerFormat.format(activePoint.point.likes) }}</span>
              </div>
              <p
                v-if="metricDefinition.kind === 'count' && activePoint.point.top_source && activePoint.point.views > 0"
                class="chart-tooltip-source mt-2 border-t pt-2"
              >
                Top source: {{ activePoint.point.top_source.name }} ·
                {{ Math.round((activePoint.point.top_source.views / activePoint.point.views) * 100) }}% of views
              </p>
            </div>
            <span class="sr-only" aria-live="polite">{{ activeSummary }}</span>
          </div>

          <details v-if="markers.size" class="note-list">
            <summary>Notes in this period ({{ Array.from(markers.values()).flat().length }})</summary>
            <p v-for="(note, i) in Array.from(markers.values()).flat()" :key="i">{{ note.date }} · {{ note.text }}</p>
          </details>
          <p class="chart-caption">
            <span v-if="chartModel.partialPath">The dashed end is the current {{ granularity }} in progress. </span>
            <span v-if="comparisonNote">{{ comparisonNote }} </span>
            Select a point or use the arrow keys and Enter to see top pages and sources.
          </p>
          <BucketDetails
            v-if="detail"
            v-bind="detail"
            :offset="data.tz_offset"
            @close="selectedIndex = null"
            @page="
              selectedIndex = null;
              emit('filter', { page: $event, excludePage: null });
            "
          />
        </div>
      </section>

      <section class="overview-column" aria-labelledby="insights-title">
        <div class="panel insights-panel">
          <h2 class="section-title" id="insights-title"><LightbulbIcon aria-hidden="true" />Insights</h2>
          <p v-if="data.insights.length === 0" class="muted text-sm">{{ insightEmpty }}</p>
          <ol v-else class="insight-list">
            <li v-for="(insight, index) in data.insights" :key="`${insight.kind}-${index}`" class="insight-row">
              <span
                class="insight-badge"
                :data-tone="
                  insight.tone === 'neutral' && ['channel_shift', 'device_gap', 'channel_gap'].includes(insight.kind)
                    ? 'bad'
                    : insight.tone
                "
                aria-hidden="true"
              >
                <component :is="insightIcon(insight)" class="size-6" />
              </span>
              <div class="insight-copy">
                <p><strong>{{ insight.lead }}</strong> {{ insight.text }}</p>
                <button
                  v-if="insight.page && !data.page"
                  type="button"
                  class="insight-link"
                  @click="onInsightPage(insight)"
                >
                  Open page
                  <ArrowUpRightIcon class="size-3.5" aria-hidden="true" />
                </button>
              </div>
            </li>
          </ol>
        </div>
      </section>
    </div>

    <ChartDataDialog
      :open="tableOpen"
      :title="chartDialogTitle"
      :file-name="chartFileName"
      :headers="tableHeaders"
      :rows="tableRows"
      @close="tableOpen = false"
    />
  </div>
</template>

<style scoped>
.overview-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  align-items: stretch;
}

.overview-column {
  display: grid;
  min-width: 0;
  gap: 8px;
}

.activity-panel,
.insights-panel {
  min-width: 0;
}

.insights-panel .section-title {
  margin-bottom: 12px;
}
.activity-panel {
  display: grid;
  gap: 12px;
}

.chart-caption {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
}

.chart-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  color: var(--muted);
  font-size: 12px;
}

.legend-current,
.previous-toggle {
  display: inline-flex;
  min-height: 28px;
  align-items: center;
  gap: 7px;
}

.legend-current-line {
  width: 16px;
  height: 3px;
  border-radius: 999px;
  background: var(--chart);
}

.previous-toggle {
  padding: 0 6px;
  border-radius: 4px;
  color: var(--muted);
  font-size: 12px;
  cursor: pointer;
}

.previous-toggle:hover {
  background: var(--accent-wash);
  color: var(--ink);
}

.previous-toggle:focus-visible,
.chart-canvas:focus-visible,
.insight-link:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.legend-previous-line {
  width: 16px;
  border-top: 1px dashed var(--muted);
}

.chart-host {
  position: relative;
  min-width: 0;
}

.note-list,
.chart-note {
  color: var(--accent);
  font-size: 12px;
  overflow-wrap: anywhere;
  margin-top: 5px;
}
.note-list summary {
  cursor: pointer;
}
.note-list p {
  margin-top: 5px;
  color: var(--muted);
}
.chart-canvas {
  cursor: pointer;
  display: block;
  width: 100%;
  height: auto;
  overflow: visible;
  outline: none;
}

.chart-tooltip {
  border: 1px solid var(--line);
  background: var(--panel);
  color: var(--ink);
}

.chart-tooltip .border-t {
  border-color: var(--line);
}

.chart-tooltip-date,
.chart-tooltip-muted {
  color: var(--muted);
}

.chart-tooltip-date {
  margin: 0;
  font-weight: 550;
}

.chart-tooltip-source {
  border-color: var(--line);
  color: var(--muted);
}

.chart-empty {
  padding: 48px 16px;
  border: 1px dashed var(--line-strong);
  border-radius: 6px;
  color: var(--muted);
  font-size: 13px;
  text-align: center;
}

.insights-panel {
  min-height: 100%;
}

.insight-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.insight-list li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 0;
  border-top: 1px solid var(--line);
}

.insight-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.insight-list li:first-child {
  padding-top: 0;
  border-top: 0;
}

.insight-list li:last-child {
  padding-bottom: 0;
}

.insight-badge {
  color: var(--muted);
  margin-top: 1px;
  flex: none;
}
.insight-badge[data-tone='good'] {
  color: var(--green);
}
.insight-badge[data-tone='bad'] {
  color: #b5640a;
}
.insight-copy {
  min-width: 0;
  flex: 1;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.5;
}

.insight-copy p {
  margin: 0;
}

.insight-copy strong {
  color: var(--ink);
  font-weight: 600;
}

.insight-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 4px;
  color: var(--accent-dark);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.insight-link:hover {
  color: var(--accent);
}

@media (min-width: 1024px) {
  .overview-grid {
    grid-template-columns: minmax(0, 2fr) minmax(280px, 1fr);
  }
}
</style>
