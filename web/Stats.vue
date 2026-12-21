<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { BarChart3, Clock3, Eye, Heart, MousePointerClick, UsersRound, Waves } from 'lucide-vue-next';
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
  visitors: UsersRound,
  views: Eye,
  views_per_visitor: MousePointerClick,
  bounce_rate: Waves,
  avg_engaged_seconds: Clock3,
  likes: Heart,
};
const metricCards: MetricCard[] = metricDefinitions.map((metric) => ({
  ...metric,
  icon: metricIcons[metric.key],
}));
const routeMetricWasSelected = ref(false);
let lastRouteMetric = route.query.metric;

const likesVisible = computed(() =>
  canShowLikes({
    channel: route.query.channel,
    referrer: route.query.referrer,
  }),
);

const visibleMetrics = computed(() =>
  likesVisible.value ? metricCards : metricCards.filter((metric) => metric.key !== 'likes'),
);

const selectedMetric = computed(() =>
  resolveMetric(props.data, route.query.metric, routeMetricWasSelected.value, likesVisible.value),
);

const coverageSummary = computed(() => {
  if (props.data.summary.views <= 0) {
    return null;
  }

  const notes: string[] = [];
  const visitorCoverage = visitorCoveragePercent(props.data.summary);
  const measuredTimeViews = props.data.engagement?.total ?? 0;
  const timeCoverage = Math.max(0, Math.min(100, Math.round((measuredTimeViews / props.data.summary.views) * 100)));

  if (visitorCoverage < 100) {
    notes.push(`Visitor IDs on ${visitorCoverage}% of views`);
  }

  if (timeCoverage < 100) {
    notes.push(`Time data on ${timeCoverage}% of views`);
  }

  return notes.length > 0 ? notes.join(' · ') : null;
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

  if (values.length === 0) {
    return null;
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values.map((value, index) => ({
    x: values.length === 1 ? 24 : (index / (values.length - 1)) * 48,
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
  <section class="panel stats-panel" aria-labelledby="overview-stats-title">
    <div class="stats-heading">
      <h2 id="overview-stats-title" class="section-title">
        <BarChart3 class="section-title-icon" :size="17" aria-hidden="true" />
        Overview
      </h2>
      <span class="stats-heading-actions">Choose a metric to update the chart</span>
    </div>

    <div class="stats-grid" role="group" aria-label="Overview metrics">
      <button
        v-for="metric in visibleMetrics"
        :key="metric.key"
        class="stat-card"
        type="button"
        :aria-pressed="selectedMetric === metric.key"
        :aria-label="`${metric.label}: ${formatValue(valueFor(data.summary, metric.key), metric.key)}`"
        :title="`Show ${metric.label.toLowerCase()} in the chart`"
        @click="selectMetric(metric.key)"
      >
        <span class="stat-card-top">
          <span class="stat-label">{{ metric.label }}</span>
          <component :is="metric.icon" class="stat-icon" :size="15" aria-hidden="true" />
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
      </button>
    </div>
    <p v-if="coverageSummary" class="coverage-line">{{ coverageSummary }}</p>
  </section>
</template>

<style scoped>
.stat-sparkline {
  display: block;
  height: 16px;
  margin-top: -3px;
}

.stat-sparkline svg {
  display: block;
  width: 48px;
  height: 16px;
  overflow: visible;
}

.stat-sparkline path {
  fill: none;
  stroke: #9aa9c0;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.35;
}

.stat-card[aria-pressed='true'] .stat-sparkline path {
  stroke: #2563eb;
}

.stat-sparkline circle {
  fill: #2563eb;
}

.coverage-line {
  margin: 12px 0 0;
  padding-top: 10px;
  border-top: 1px solid #e3e8f0;
  color: #667085;
  font-size: 11px;
}
</style>
