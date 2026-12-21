<script setup lang="ts">
import { Activity, ArrowUpRight, Circle, Lightbulb, TableProperties, TrendingDown, TrendingUp } from 'lucide-vue-next';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import type { Breakdown, Granularity, Insight, SeriesPoint } from '../src/types';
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
}>();

const emit = defineEmits<{
  filter: [patch: Record<string, string | null>];
}>();

const route = useRoute();
const integerFormat = new Intl.NumberFormat('en-US');
const chartHost = ref<HTMLElement | null>(null);
const chartSvg = ref<SVGSVGElement | null>(null);
const chartWidth = ref(680);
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

const likesVisible = computed(() =>
  canShowLikes({
    channel: route.query.channel,
    referrer: route.query.referrer,
  }),
);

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
const periodPhrase = computed(() => periodWords[props.data.period].now);
const currentMetricValue = (point: SeriesPoint): number | null => point[metric.value];

const chartHeight = computed(() => (chartWidth.value < 500 ? 220 : 272));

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
  const solidEnd = count > 1 ? lastIndex - 1 : lastIndex;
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

  const dots = currentValues.flatMap((value, index) => (value === null ? [] : [{ x: x(index), y: y(value), index }]));
  const previousDots = previousVisible.value
    ? previousValues.flatMap((value, index) => (value === null ? [] : [{ x: x(index), y: y(value), index }]))
    : [];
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
    partialPath: count > 1 ? pathFor(currentValues, x, y, lastIndex - 1, lastIndex) : '',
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

const chartDialogTitle = computed(() => `${metricDefinition.value.label} per ${granularity.value}`);
const chartFileName = computed(() => `overview-${metric.value}-${props.data.period}`);
const chartAccessibleLabel = computed(() => {
  const comparison = previousVisible.value ? `, compared with the ${periodWords[props.data.period].before}` : '';
  return `${metricDefinition.value.label} per ${granularity.value}, ${periodPhrase.value}${comparison}. Use the left and right arrow keys to read each value, or open the data table.`;
});

const activeSummary = computed(() => {
  const active = activePoint.value;
  if (!active) {
    return '';
  }

  const date = bucketLong(active.point.bucket, granularity.value);
  const value = formatMetric(metricDefinition.value, currentMetricValue(active.point));
  const current = `${date}: ${value} ${metricDefinition.value.unit}`;
  if (!previousVisible.value || !active.previousPoint) {
    return current;
  }

  const before = formatMetric(metricDefinition.value, active.previousPoint[metric.value]);
  return `${current}. Previous period: ${before} on ${bucketLong(active.previousPoint.bucket, granularity.value)}.`;
});

const activeDelta = computed(() => {
  const active = activePoint.value;
  if (!active || !active.previousPoint || active.index === currentSeries.value.length - 1) {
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
    : `Nothing stands out in the ${periodWords[props.data.period].now}. Notes appear here when a day, a page or a source is unusual.`,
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
  [() => route.query.metric, () => route.query.channel, () => route.query.referrer, () => props.data],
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

watch([metric, () => props.data, previousVisible], () => {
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

function onPointerMove(event: PointerEvent): void {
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
    emit('filter', { page: insight.page });
  }
}

function insightIcon(tone: Insight['tone']) {
  if (tone === 'good') {
    return TrendingUp;
  }

  if (tone === 'bad') {
    return TrendingDown;
  }

  return Circle;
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
  all: { now: 'all time', before: 'previous period' },
};
</script>

<template>
  <section class="panel space-y-6" aria-labelledby="overview-title">
    <header class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <div class="section-title">
          <Activity :size="18" aria-hidden="true" />
          <h2 id="overview-title">Activity over time</h2>
        </div>
        <p class="muted mt-1">
          {{ metricDefinition.label }} · {{ capitalize(periodPhrase) }}. {{ metricDefinition.help }}
        </p>
      </div>
      <button
        type="button"
        class="btn inline-flex min-h-9 items-center gap-2"
        aria-haspopup="dialog"
        @click="tableOpen = true"
      >
        <TableProperties :size="15" aria-hidden="true" />
        <span>View data</span>
      </button>
    </header>

    <div v-if="metricHasPrevious" class="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
      <span class="inline-flex items-center gap-2">
        <span class="h-0.5 w-4 rounded bg-blue-600" aria-hidden="true" />
        This period
      </span>
      <button
        type="button"
        class="inline-flex min-h-7 items-center gap-2 rounded-md px-1.5 text-xs transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        :aria-pressed="previousVisible"
        :aria-label="`${previousVisible ? 'Hide' : 'Show'} ${periodWords[data.period].before}`"
        @click="showPrevious = !showPrevious"
      >
        <span class="h-0.5 w-4 border-t border-dashed border-slate-400" aria-hidden="true" />
        {{ capitalize(periodWords[data.period].before) }}
      </button>
    </div>

    <div ref="chartHost" class="relative min-w-0">
      <svg
        v-if="currentSeries.length > 0"
        ref="chartSvg"
        class="block h-auto w-full overflow-visible outline-none focus-visible:rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        :viewBox="`0 0 ${chartModel.width} ${chartModel.height}`"
        role="group"
        tabindex="0"
        :aria-label="chartAccessibleLabel"
        @pointermove="onPointerMove"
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
            :stroke="tick.value === 0 ? '#cbd5e1' : '#e2e8f0'"
            stroke-width="1"
          />
          <text :x="chartModel.margin.left - 10" :y="tick.y + 4" text-anchor="end" fill="#64748b" font-size="11">
            {{ tick.label }}
          </text>
        </g>
        <path :d="chartModel.areaPath" fill="rgba(37, 99, 235, 0.08)" />
        <path
          v-if="previousVisible && chartModel.previousPath"
          :d="chartModel.previousPath"
          fill="none"
          stroke="#94a3b8"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <path
          v-if="chartModel.currentPath"
          :d="chartModel.currentPath"
          fill="none"
          stroke="#2563eb"
          stroke-width="2.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <path
          v-if="chartModel.partialPath && currentSeries.length > 1"
          :d="chartModel.partialPath"
          fill="none"
          stroke="#2563eb"
          stroke-width="2.5"
          stroke-dasharray="5 4"
          stroke-linecap="round"
        />
        <circle
          v-for="dot in chartModel.previousDots"
          :key="`previous-${dot.index}`"
          :cx="dot.x"
          :cy="dot.y"
          r="2.5"
          fill="#fff"
          stroke="#94a3b8"
          stroke-width="1.5"
        />
        <circle
          v-for="dot in chartModel.dots"
          :key="`current-${dot.index}`"
          :cx="dot.x"
          :cy="dot.y"
          r="2.4"
          fill="#fff"
          stroke="#2563eb"
          stroke-width="1.5"
        />
        <g v-if="chartModel.peak" aria-hidden="true">
          <circle :cx="chartModel.peak.x" :cy="chartModel.peak.y" r="4" fill="#2563eb" stroke="#fff" stroke-width="2" />
          <text
            :x="chartModel.peak.x > chartModel.width / 2 ? chartModel.peak.x - 8 : chartModel.peak.x + 8"
            :y="Math.max(chartModel.margin.top + 10, chartModel.peak.y - 10)"
            :text-anchor="chartModel.peak.x > chartModel.width / 2 ? 'end' : 'start'"
            fill="#1e293b"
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
            stroke="#cbd5e1"
            stroke-width="1"
            stroke-dasharray="3 3"
          />
          <circle
            v-if="chartModel.currentValues[activePoint.index] !== null"
            :cx="chartModel.x(activePoint.index)"
            :cy="chartModel.y(chartModel.currentValues[activePoint.index] ?? 0)"
            r="4.5"
            fill="#2563eb"
            stroke="#fff"
            stroke-width="2"
          />
          <circle
            v-if="previousVisible && chartModel.previousValues[activePoint.index] !== null"
            :cx="chartModel.x(activePoint.index)"
            :cy="chartModel.y(chartModel.previousValues[activePoint.index] ?? 0)"
            r="4"
            fill="#94a3b8"
            stroke="#fff"
            stroke-width="2"
          />
        </g>
        <text
          v-for="(label, index) in chartModel.labels"
          :key="`${label.label}-${index}`"
          :x="label.x"
          :y="chartModel.height - 8"
          :text-anchor="label.anchor"
          fill="#64748b"
          font-size="11"
        >
          {{ label.label }}
        </text>
      </svg>
      <p v-else class="rounded-lg border border-dashed border-slate-200 px-4 py-12 text-center text-sm text-slate-500">
        No time series is available for this period.
      </p>

      <div
        v-if="activePoint"
        class="pointer-events-none absolute top-3 z-10 w-56 rounded-lg border border-slate-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur"
        :style="{ left: `${Math.max(4, Math.min(chartModel.x(activePoint.index) + 14, chartModel.width - 240))}px` }"
        role="tooltip"
      >
        <p class="font-medium text-slate-500">
          {{ bucketLong(activePoint.point.bucket, granularity)
          }}{{ activePoint.index === currentSeries.length - 1 ? ' · so far' : '' }}
        </p>
        <div class="mt-2 flex items-center justify-between gap-3">
          <span class="text-slate-600">{{ metricDefinition.label }}</span>
          <strong class="font-semibold tabular-nums text-slate-900">{{
            formatMetric(metricDefinition, currentMetricValue(activePoint.point))
          }}</strong>
        </div>
        <div
          v-if="previousVisible && activePoint.previousPoint"
          class="mt-1.5 flex items-center justify-between gap-3 border-t border-slate-100 pt-1.5"
        >
          <span class="text-slate-500">{{ capitalize(periodWords[data.period].before) }}</span>
          <span class="font-medium tabular-nums text-slate-700">
            {{ formatMetric(metricDefinition, activePoint.previousPoint[metric]) }}
            <span v-if="activeDelta" class="ml-1 text-slate-500">({{ activeDelta }})</span>
          </span>
        </div>
        <div v-if="metric !== 'visitors'" class="mt-1.5 flex items-center justify-between gap-3">
          <span class="text-slate-500">Visitors</span>
          <span class="font-medium tabular-nums text-slate-700">{{
            integerFormat.format(activePoint.point.visitors)
          }}</span>
        </div>
        <div
          v-if="metric !== 'avg_engaged_seconds' && activePoint.point.avg_engaged_seconds !== null"
          class="mt-1.5 flex items-center justify-between gap-3"
        >
          <span class="text-slate-500">Avg. time</span>
          <span class="font-medium tabular-nums text-slate-700">{{
            duration(activePoint.point.avg_engaged_seconds)
          }}</span>
        </div>
        <div v-if="likesVisible && metric !== 'likes'" class="mt-1.5 flex items-center justify-between gap-3">
          <span class="text-slate-500">Likes</span>
          <span class="font-medium tabular-nums text-slate-700">{{
            integerFormat.format(activePoint.point.likes)
          }}</span>
        </div>
        <p
          v-if="metricDefinition.kind === 'count' && activePoint.point.top_source && activePoint.point.views > 0"
          class="mt-2 border-t border-slate-100 pt-2 text-slate-600"
        >
          Top source: {{ activePoint.point.top_source.name }} ·
          {{ Math.round((activePoint.point.top_source.views / activePoint.point.views) * 100) }}% of views
        </p>
      </div>
      <span class="sr-only" aria-live="polite">{{ activeSummary }}</span>
    </div>

    <p class="muted text-xs">
      The dashed end is the current {{ granularity }}, still in progress. Use the chart arrows to inspect each bucket.
    </p>

    <section class="border-t border-slate-100 pt-5" aria-labelledby="insights-title">
      <div class="section-title">
        <Lightbulb :size="17" aria-hidden="true" />
        <h3 id="insights-title">Worth knowing</h3>
      </div>
      <p v-if="data.insights.length === 0" class="muted mt-3 text-sm">{{ insightEmpty }}</p>
      <ol v-else class="mt-3 divide-y divide-slate-100">
        <li
          v-for="(insight, index) in data.insights"
          :key="`${insight.kind}-${index}`"
          class="flex items-start gap-3 py-3 first:pt-1 last:pb-0"
        >
          <span
            class="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full"
            :class="
              insight.tone === 'good'
                ? 'bg-emerald-50 text-emerald-700'
                : insight.tone === 'bad'
                  ? 'bg-rose-50 text-rose-700'
                  : 'bg-slate-100 text-slate-600'
            "
            aria-hidden="true"
          >
            <component :is="insightIcon(insight.tone)" :size="14" />
          </span>
          <div class="min-w-0 flex-1 text-sm leading-6 text-slate-600">
            <p><strong class="font-semibold text-slate-900">{{ insight.lead }}</strong> {{ insight.text }}</p>
            <button
              v-if="insight.page && !data.page"
              type="button"
              class="mt-1 inline-flex items-center gap-1 font-medium text-blue-700 hover:text-blue-800 focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              @click="onInsightPage(insight)"
            >
              Open page
              <ArrowUpRight :size="14" aria-hidden="true" />
            </button>
          </div>
        </li>
      </ol>
    </section>

    <ChartDataDialog
      :open="tableOpen"
      :title="chartDialogTitle"
      :file-name="chartFileName"
      :headers="tableHeaders"
      :rows="tableRows"
      @close="tableOpen = false"
    />
  </section>
</template>
