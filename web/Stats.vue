<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  ArrowUturnLeftIcon,
  ClockIcon,
  CursorArrowRaysIcon,
  EyeIcon,
  HeartIcon,
  InformationCircleIcon,
  UsersIcon,
} from '@heroicons/vue/24/outline';
import type { Component } from 'vue';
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

interface MetricCard extends MetricDefinition {
  icon: Component;
}

const props = defineProps<{
  data: Breakdown;
}>();

const emit = defineEmits<{
  filter: [patch: Record<string, string | null>];
}>();

const route = useRoute();
const numberFormatter = new Intl.NumberFormat('en-US');
const metricIcons: Record<MetricKey, Component> = {
  visitors: UsersIcon,
  views: EyeIcon,
  views_per_visitor: CursorArrowRaysIcon,
  bounce_rate: ArrowUturnLeftIcon,
  avg_engaged_seconds: ClockIcon,
  likes: HeartIcon,
};
const metricCards: MetricCard[] = metricDefinitions.map((metric) => ({
  ...metric,
  icon: metricIcons[metric.key],
}));
const routeMetricWasSelected = ref(false);
let lastRouteMetric = route.query.metric;

const likesVisible = computed(() => canShowLikes(route.query));

const visibleMetrics = computed(() =>
  likesVisible.value ? metricCards : metricCards.filter((metric) => metric.key !== 'likes'),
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

function sparkline(metric: MetricKey): { path: string; x: number; y: number } | null {
  const values = props.data.series.points
    .map((point) => point[metric])
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));

  if (values.length < 2) {
    return null;
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values.map((value, index) => ({
    x: (index / (values.length - 1)) * 48,
    y: 14 - ((value - min) / span) * 12,
  }));

  return {
    path: points
      .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
      .join(' '),
    x: points[points.length - 1].x,
    y: points[points.length - 1].y,
  };
}

function comparison(metric: MetricCard): (MetricDelta & { previous: string }) | null {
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
        v-for="metric in visibleMetrics"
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
            <component :is="metric.icon" class="stat-icon h-4 w-4" aria-hidden="true" />
            <span class="stat-label">{{ metric.label }}</span>
            <InformationCircleIcon
              v-if="coverageDetails[metric.key]"
              class="stat-help-icon h-3.5 w-3.5"
              aria-hidden="true"
            />
          </span>
        </span>
        <span class="stat-value">{{ formatValue(valueFor(data.summary, metric.key), metric.key) }}</span>
        <span v-if="sparkline(metric.key)" class="stat-sparkline" aria-hidden="true">
          <svg viewBox="0 0 48 16" focusable="false">
            <path :d="sparkline(metric.key)?.path" />
            <circle :cx="sparkline(metric.key)?.x" :cy="sparkline(metric.key)?.y" r="1.8" />
          </svg>
        </span>
        <span v-if="comparison(metric)" class="stat-comparison">
          <span class="stat-change" :data-tone="comparison(metric)?.tone">
            {{ comparison(metric)?.text }}
          </span>
          <span>from {{ comparison(metric)?.previous }}</span>
        </span>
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
  min-height: 84px;
  gap: 5px;
  padding: 9px 10px;
  border-color: var(--line);
  border-radius: 6px;
  background: var(--panel);
  color: var(--ink);
}

.stat-card:hover {
  z-index: 1;
  border-color: var(--line-strong);
  background: var(--panel);
}

.stat-card[aria-pressed='true'] {
  border-color: var(--blue);
  background: var(--blue-wash);
  box-shadow: none;
}

.stat-card[aria-pressed='true']:hover {
  background: var(--blue-wash);
}

.stat-card:focus-visible {
  z-index: 2;
}

.stat-card-top {
  justify-content: flex-start;
}

.stat-label-group {
  display: inline-flex;
  min-width: 0;
  align-items: center;
  gap: 5px;
}

.stat-label {
  min-width: 0;
}

.stat-icon,
.stat-help-icon {
  flex: 0 0 auto;
  color: var(--muted);
}

.stat-card[aria-pressed='true'] .stat-icon {
  color: var(--blue-dark);
}

.stat-help-icon {
  color: var(--subtle);
}

.stat-value {
  font-size: clamp(18px, 1.45vw, 22px);
}

.stat-sparkline {
  display: block;
  height: 12px;
  margin-top: -2px;
}

.stat-sparkline svg {
  display: block;
  width: 48px;
  height: 12px;
  overflow: visible;
}

.stat-sparkline path {
  fill: none;
  stroke: var(--line-strong);
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.35;
}

.stat-card[aria-pressed='true'] .stat-sparkline path {
  stroke: var(--blue);
}

.stat-sparkline circle {
  fill: var(--blue);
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
