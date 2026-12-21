<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { InformationCircleIcon } from '@heroicons/vue/24/outline';
import type { Breakdown, Totals } from '../src/types';
import {
  canCompare as canCompareBreakdown,
  canShowLikes,
  metricDelta,
  metricDefinitions,
  resolveMetric,
  visitorCoveragePercent,
  type MetricDefinition,
  type MetricDelta,
  type MetricKey,
} from './chart-logic';

const props = defineProps<{
  data: Breakdown;
}>();

const emit = defineEmits<{
  filter: [patch: Record<string, string | null>];
}>();

const route = useRoute();
const numberFormatter = new Intl.NumberFormat('en-US');
const routeMetricWasSelected = ref(false);
let lastRouteMetric = route.query.metric;

const likesVisible = computed(() => canShowLikes(route.query));

const visibleMetrics = computed(() =>
  likesVisible.value ? metricDefinitions : metricDefinitions.filter((metric) => metric.key !== 'likes'),
);

const selectedMetric = computed(() =>
  resolveMetric(props.data, route.query.metric, routeMetricWasSelected.value, likesVisible.value),
);

const coverageDetails = computed<Partial<Record<MetricKey, string>>>(() => {
  const views = props.data.summary.views;
  if (views <= 0) {
    return {};
  }

  const details: Partial<Record<MetricKey, string>> = {};
  const visitorCoverage = visitorCoveragePercent(props.data.summary);
  const measuredTimeViews = props.data.engagement?.total ?? 0;
  const timeCoverage = Math.max(0, Math.min(100, Math.round((measuredTimeViews / props.data.summary.views) * 100)));

  if (visitorCoverage < 100) {
    details.visitors = `Visitor IDs are available for ${visitorCoverage}% of page views.`;
  }

  if (timeCoverage < 100) {
    details.avg_engaged_seconds = `Time on page is available for ${numberFormatter.format(measuredTimeViews)} of ${numberFormatter.format(views)} page views (${timeCoverage}%).`;
  }

  return details;
});

watch(
  () => route.query.metric,
  (nextMetric) => {
    if (nextMetric === lastRouteMetric) {
      return;
    }

    lastRouteMetric = nextMetric;
    routeMetricWasSelected.value = typeof nextMetric === 'string' && nextMetric.length > 0;
  },
);

function valueFor(totals: Totals, metric: MetricKey): number | null {
  const value = totals[metric];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function formatValue(value: number | null, metric: MetricKey): string {
  if (value === null) {
    return '—';
  }

  if (metric === 'bounce_rate') {
    return `${Math.round(value * 100)}%`;
  }

  if (metric === 'avg_engaged_seconds') {
    const totalSeconds = Math.round(value);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;

    if (minutes === 0) {
      return `${seconds}s`;
    }

    return seconds === 0 ? `${minutes}m` : `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  }

  if (metric === 'views_per_visitor') {
    return value.toFixed(1);
  }

  return numberFormatter.format(Math.round(value));
}

function sparkline(metric: MetricKey): string | null {
  const values = props.data.series.points
    .map((point) => point[metric])
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));

  if (values.length < 3) {
    return null;
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values.map((value, index) => ({
    x: (index / (values.length - 1)) * 200,
    y: 47 - ((value - min) / span) * 43,
  }));

  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
    .join(' ');
}

const cards = computed(() =>
  visibleMetrics.value.map((metric) => ({
    ...metric,
    path: sparkline(metric.key),
    delta: comparison(metric),
  })),
);

function comparison(metric: MetricDefinition): (MetricDelta & { previous: string }) | null {
  if (!canCompareBreakdown(props.data, metric.key)) {
    return null;
  }

  const current = valueFor(props.data.summary, metric.key);
  const previous = valueFor(props.data.previous, metric.key);
  if (current === null || previous === null) {
    return null;
  }

  return {
    ...metricDelta(metric.key, current, previous),
    previous: formatValue(previous, metric.key),
  };
}

function selectMetric(metric: MetricKey) {
  emit('filter', { metric });
}
</script>

<template>
  <section class="stats-section" aria-label="Key metrics">
    <div class="stats-grid" role="group" aria-label="Overview metrics">
      <button
        v-for="metric in cards"
        :key="metric.key"
        class="stat-card"
        type="button"
        :aria-pressed="selectedMetric === metric.key"
        :aria-label="`${metric.label}: ${formatValue(valueFor(data.summary, metric.key), metric.key)}`"
        :aria-describedby="coverageDetails[metric.key] ? `metric-coverage-${metric.key}` : undefined"
        @click="selectMetric(metric.key)"
      >
        <span class="stat-card-top">
          <span class="stat-label-group">
            <span class="stat-label">{{ metric.label }}</span>
            <InformationCircleIcon
              v-if="coverageDetails[metric.key]"
              class="stat-help-icon h-3.5 w-3.5"
              aria-hidden="true"
            />
          </span>
        </span>
        <span class="stat-summary">
          <span class="stat-value">{{ formatValue(valueFor(data.summary, metric.key), metric.key) }}</span>
          <span
            v-if="metric.delta"
            class="stat-change"
            :data-tone="metric.delta.tone"
            :title="`Previously ${metric.delta.previous}`"
          >
            {{ metric.delta.direction === 1 ? '↗' : metric.delta.direction === -1 ? '↘' : ''
            }}{{ metric.delta.text.replace(/^[+-]/, '') }}
          </span></span
        >
        <svg
          v-if="metric.path"
          class="stat-sparkline"
          viewBox="0 0 200 50"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path :d="`${metric.path} L200 50 H0 Z`" fill="var(--chart-wash)" />
          <path
            :d="metric.path"
            fill="none"
            stroke="var(--chart)"
            stroke-opacity="0.58"
            stroke-width="1.4"
            vector-effect="non-scaling-stroke"
            stroke-linejoin="round"
          />
        </svg>
        <span v-if="coverageDetails[metric.key]" class="stat-tooltip" role="tooltip" aria-hidden="true">
          {{ coverageDetails[metric.key] }}
        </span>
        <span v-if="coverageDetails[metric.key]" :id="`metric-coverage-${metric.key}`" class="sr-only">
          {{ coverageDetails[metric.key] }}
        </span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.stat-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  padding: 12px 13px 0;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: white;
  cursor: pointer;
  box-shadow: var(--shadow);
}
.stat-card:hover,
.stat-card:focus-visible {
  z-index: 2;
  border-color: var(--line-strong);
}
.stat-card[aria-pressed='true'] {
  border-color: color-mix(in srgb, var(--accent) 60%, transparent);
  box-shadow: 0 0 0 2px var(--accent-wash);
}
.stat-label-group,
.stat-summary {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.stat-label-group {
  color: var(--muted);
  font-size: 13px;
}
.stat-summary {
  align-items: baseline;
  line-height: 1.15;
  margin-bottom: 6px;
}
.stat-value {
  font-size: clamp(21px, 1.8vw, 29px);
  font-weight: 600;
  letter-spacing: -0.03em;
}
.stat-change {
  font-size: 12px;
  font-weight: 500;
  color: var(--muted);
}
.stat-change[data-tone='good'] {
  color: var(--green);
}
.stat-change[data-tone='bad'] {
  color: var(--red);
}
.stat-sparkline {
  width: calc(100% + 26px);
  margin: auto -13px 0;
  height: 40px;
  border-radius: 0 0 9px 9px;
}
.stat-tooltip {
  position: absolute;
  z-index: 3;
  top: calc(100% + 6px);
  left: 0;
  display: none;
  width: max-content;
  max-width: min(240px, calc(100vw - 32px));
  padding: 8px 10px;
  border: 1px solid var(--line-strong);
  border-radius: 6px;
  background: var(--panel);
  box-shadow: var(--shadow);
  color: var(--ink);
  font-size: 12px;
  font-weight: 400;
  line-height: 1.4;
  white-space: normal;
}

.stat-card:hover .stat-tooltip,
.stat-card:focus .stat-tooltip {
  display: block;
}

@media (max-width: 600px) {
  .stat-card:nth-child(even) .stat-tooltip {
    right: 0;
    left: auto;
  }
}
</style>
