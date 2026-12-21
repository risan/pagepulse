<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { useRoute } from 'vue-router';
import { ChartBarSquareIcon, ClockIcon, CursorArrowRaysIcon, Squares2X2Icon } from '@heroicons/vue/24/outline';
import type { Breakdown } from '../src/types';
import ChartDataDialog from './components/ChartDataDialog.vue';
import { buildHeatmapGrid, heatLevel } from './chart-logic';

const props = defineProps<{
  data: Breakdown;
}>();

const route = useRoute();
const heatTable = ref<HTMLTableElement | null>(null);
const heatTableOpen = ref(false);
const timeTableOpen = ref(false);
const scrollTableOpen = ref(false);
const activeHeatCell = ref({ day: 0, hour: 0 });

const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const dayShort = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const heatmap = computed(() => buildHeatmapGrid(props.data.hours ?? []));
const routeScope = computed(() => {
  const labels = [
    route.query.page ? 'page filtered' : null,
    route.query.channel ? 'channel filtered' : null,
    route.query.referrer ? 'source filtered' : null,
    route.query.device ? 'device filtered' : null,
    route.query.browser ? 'browser filtered' : null,
    route.query.os ? 'operating system filtered' : null,
    route.query.excludePage ? 'page excluded' : null,
    route.query.excludeChannel ? 'channel excluded' : null,
    route.query.excludeReferrer ? 'source excluded' : null,
    route.query.excludeDevice ? 'device excluded' : null,
    route.query.excludeBrowser ? 'browser excluded' : null,
    route.query.excludeOs ? 'operating system excluded' : null,
  ].filter((label): label is string => label !== null);

  return labels.length > 0 ? labels.join(' · ') : '';
});

const heatHeaders = computed(() => [
  'Weekday',
  ...Array.from({ length: 24 }, (_, hour) => `${String(hour).padStart(2, '0')}:00`),
]);
const heatRows = computed(() => heatmap.value.rows.map((row, day) => [days[day], ...row.map((views) => views)]));
const heatPeak = computed(() => {
  const peak = heatmap.value.peak;
  return peak
    ? `Busiest hour: ${dayShort[peak.day]} ${String(peak.hour).padStart(2, '0')}:00, ${integer(peak.views)} ${peak.views === 1 ? 'view' : 'views'}`
    : '';
});
const activeHeatLabel = computed(() => {
  const { day, hour } = activeHeatCell.value;
  const views = heatmap.value.rows[day]?.[hour] ?? 0;
  return `${days[day]}, ${String(hour).padStart(2, '0')}:00–${String((hour + 1) % 24).padStart(2, '0')}:00: ${integer(views)} ${views === 1 ? 'page view' : 'page views'}`;
});

const timeBins = computed(() => props.data.engagement.bins ?? []);
const timeTotal = computed(() => props.data.engagement.total ?? 0);
const timeMaximum = computed(() => timeBins.value.reduce((maximum, bin) => Math.max(maximum, bin.views), 0));
const quickViews = computed(() => timeBins.value[0]?.views ?? 0);
const longReadViews = computed(() =>
  timeBins.value.filter((bin) => bin.min_seconds >= 60).reduce((total, bin) => total + bin.views, 0),
);

const scrollBins = computed(() => props.data.scroll.bins ?? []);
const scrollTotal = computed(() => props.data.scroll.total ?? 0);
const scrollMaximum = computed(() => scrollBins.value.reduce((maximum, bin) => Math.max(maximum, bin.views), 0));
const deepScrollViews = computed(() =>
  scrollBins.value.filter((bin) => bin.min_depth >= 75).reduce((total, bin) => total + bin.views, 0),
);

const timeRows = computed(() =>
  timeBins.value.map((bin) => [bin.label, integer(bin.views), share(bin.views, timeTotal.value)]),
);
const scrollRows = computed(() =>
  scrollBins.value.map((bin) => [bin.label, integer(bin.views), share(bin.views, scrollTotal.value)]),
);

const emptyTimeText = computed(() =>
  props.data.period === 'all'
    ? 'No time on page overall. It is measured when a reader leaves or hides the page.'
    : `No time on page yet in the ${periodWords[props.data.period]}. It is measured when a reader leaves or hides the page.`,
);
const emptyScrollText = computed(() =>
  props.data.period === 'all'
    ? 'No scroll depth overall. It is measured as readers scroll down the page.'
    : `No scroll depth yet in the ${periodWords[props.data.period]}. It is measured as readers scroll down the page.`,
);

function onHeatKeydown(event: KeyboardEvent, day: number, hour: number): void {
  const next = { day, hour };
  if (event.key === 'ArrowRight') {
    next.hour = (hour + 1) % 24;
    if (next.hour === 0) {
      next.day = (day + 1) % 7;
    }
  } else if (event.key === 'ArrowLeft') {
    next.hour = (hour + 23) % 24;
    if (next.hour === 23) {
      next.day = (day + 6) % 7;
    }
  } else if (event.key === 'ArrowDown') {
    next.day = (day + 1) % 7;
  } else if (event.key === 'ArrowUp') {
    next.day = (day + 6) % 7;
  } else if (event.key === 'Home') {
    next.hour = 0;
  } else if (event.key === 'End') {
    next.hour = 23;
  } else {
    return;
  }

  event.preventDefault();
  activeHeatCell.value = next;
  nextTick(() => {
    heatTable.value?.querySelector<HTMLElement>(`[data-heat-cell="${next.day}-${next.hour}"]`)?.focus();
  });
}

function onHeatFocus(day: number, hour: number): void {
  activeHeatCell.value = { day, hour };
}

function onHeatPointer(day: number, hour: number): void {
  activeHeatCell.value = { day, hour };
}

function integer(value: number): string {
  return new Intl.NumberFormat('en-US').format(Math.round(value));
}

function share(part: number, whole: number): string {
  if (whole <= 0) {
    return '0%';
  }

  const percent = (part / whole) * 100;
  if (percent > 0 && percent < 1) {
    return '<1%';
  }

  return `${Math.round(percent)}%`;
}

function percent(value: number): string {
  return `${Math.round(value)}%`;
}

function duration(seconds: number | null): string {
  if (seconds === null) {
    return '—';
  }

  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  const remainder = total % 60;
  if (minutes === 0) {
    return `${remainder}s`;
  }

  return remainder === 0 ? `${minutes}m` : `${minutes}m ${String(remainder).padStart(2, '0')}s`;
}

function barWidth(value: number, maximum: number): string {
  if (maximum <= 0) {
    return '0%';
  }

  return `${Math.max(0, Math.min(100, (value / maximum) * 100)).toFixed(1)}%`;
}

const periodWords: Record<Breakdown['period'], string> = {
  '24h': 'last 24 hours',
  '7d': 'last 7 days',
  '30d': 'last 30 days',
  '90d': 'last 90 days',
  '12mo': 'last 12 months',
  all: 'all time',
};
</script>

<template>
  <section class="engagement-section" aria-labelledby="engagement-title">
    <header class="engagement-heading">
      <div class="section-title">
        <ChartBarSquareIcon class="h-[18px] w-[18px]" aria-hidden="true" />
        <h2 id="engagement-title">Engagement</h2>
      </div>
      <p class="engagement-summary">When readers arrive, how long they stay, and how far they scroll.</p>
      <p v-if="routeScope" class="route-scope">{{ routeScope }}</p>
    </header>

    <div class="engagement-grid">
      <section class="panel engagement-card arrival-card" aria-labelledby="arrival-title">
        <header class="engagement-card-heading">
          <div>
            <div class="section-title">
              <Squares2X2Icon class="h-4 w-4" aria-hidden="true" />
              <h3 id="arrival-title">When readers arrive</h3>
            </div>
            <p class="engagement-description">Page views by weekday and hour, in your local time.</p>
          </div>
          <button type="button" class="btn min-h-9 px-3" aria-haspopup="dialog" @click="heatTableOpen = true">
            View data
          </button>
        </header>

        <p v-if="heatmap.total === 0" class="empty-note">
          {{ data.period === 'all' ? 'No page views overall.' : `No page views in the ${periodWords[data.period]}.` }}
        </p>
        <div v-else class="heatmap-content">
          <div class="heatmap-scroll">
            <table
              ref="heatTable"
              class="heatmap-table"
              role="grid"
              :aria-label="`Page views by weekday and hour in your local time. Use arrow keys to inspect cells. ${routeScope}`"
            >
              <thead>
                <tr role="row">
                  <th scope="col" role="columnheader" class="heatmap-day-heading">Day</th>
                  <th v-for="hour in 24" :key="hour" scope="col" role="columnheader" class="heatmap-hour-heading">
                    {{ String(hour - 1).padStart(2, '0') }}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(row, day) in heatmap.rows" :key="day" role="row">
                  <th scope="row" role="rowheader" class="heatmap-day-heading heatmap-row-heading">
                    {{ dayShort[day] }}
                  </th>
                  <td
                    v-for="(views, hour) in row"
                    :key="`${day}-${hour}`"
                    role="gridcell"
                    :data-heat-cell="`${day}-${hour}`"
                    :tabindex="activeHeatCell.day === day && activeHeatCell.hour === hour ? 0 : -1"
                    :aria-label="`${days[day]}, ${String(hour).padStart(2, '0')}:00 to ${String((hour + 1) % 24).padStart(2, '0')}:00, ${integer(views)} ${views === 1 ? 'page view' : 'page views'}`"
                    :title="`${days[day]}, ${String(hour).padStart(2, '0')}:00–${String((hour + 1) % 24).padStart(2, '0')}:00 · ${integer(views)} ${views === 1 ? 'view' : 'views'}`"
                    class="heatmap-cell"
                    @focus="onHeatFocus(day, hour)"
                    @pointerenter="onHeatPointer(day, hour)"
                    @keydown="onHeatKeydown($event, day, hour)"
                  >
                    <span
                      class="heatmap-cell-fill"
                      :class="`heat-level-${heatLevel(views, heatmap.percentileMax)}`"
                      aria-hidden="true"
                    />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="heatmap-footer">
            <p class="heatmap-peak">{{ heatPeak }}</p>
            <div class="heatmap-legend" aria-hidden="true">
              <span>Fewer</span>
              <span v-for="level in 5" :key="level" class="heatmap-legend-swatch" :class="`heat-level-${level}`" />
              <span>More</span>
            </div>
          </div>
          <p class="sr-only" aria-live="polite">{{ activeHeatLabel }}</p>
        </div>
      </section>

      <section class="panel engagement-card" aria-labelledby="time-title">
        <header class="engagement-card-heading">
          <div>
            <div class="section-title">
              <ClockIcon class="h-4 w-4" aria-hidden="true" />
              <h3 id="time-title">How long they stay</h3>
            </div>
            <p class="engagement-description">Time each page stayed open and visible.</p>
          </div>
          <button type="button" class="btn min-h-9 px-3" aria-haspopup="dialog" @click="timeTableOpen = true">
            View data
          </button>
        </header>

        <p v-if="timeTotal === 0" class="empty-note">{{ emptyTimeText }}</p>
        <template v-else>
          <p class="engagement-caption">For {{ integer(timeTotal) }} page views with time data.</p>
          <p class="engagement-note">
            <strong>{{ share(longReadViews, timeTotal) }}</strong> of page views lasted a minute or more.
            <span>{{ share(quickViews, timeTotal) }} ended within 10 seconds.</span>
          </p>
          <ol class="distribution-list">
            <li v-for="bin in timeBins" :key="bin.label" class="distribution-row">
              <span class="distribution-label">{{ bin.label }}</span>
              <span class="distribution-track" aria-hidden="true">
                <span
                  class="distribution-fill"
                  :class="bin.min_seconds >= 60 ? 'distribution-fill-accent' : 'distribution-fill-neutral'"
                  :style="{ width: barWidth(bin.views, timeMaximum) }"
                />
              </span>
              <span class="distribution-count">{{ integer(bin.views) }}</span>
              <span class="distribution-share">{{ share(bin.views, timeTotal) }}</span>
            </li>
          </ol>
        </template>
      </section>

      <section class="panel engagement-card" aria-labelledby="scroll-title">
        <header class="engagement-card-heading">
          <div>
            <div class="section-title">
              <CursorArrowRaysIcon class="h-4 w-4" aria-hidden="true" />
              <h3 id="scroll-title">How far they scroll</h3>
            </div>
            <p class="engagement-description">Farthest point readers reached on the page.</p>
          </div>
          <button type="button" class="btn min-h-9 px-3" aria-haspopup="dialog" @click="scrollTableOpen = true">
            View data
          </button>
        </header>

        <p v-if="scrollTotal === 0" class="empty-note">{{ emptyScrollText }}</p>
        <template v-else>
          <p class="engagement-caption">
            For {{ integer(scrollTotal) }} page views with scroll data. Color marks 75% or more.
          </p>
          <p class="engagement-note">
            <strong>{{ share(deepScrollViews, scrollTotal) }}</strong> of page views reached 75% or more.
            <span v-if="data.summary.avg_scroll_depth !== null">
              Average depth: {{ percent(data.summary.avg_scroll_depth) }}.
            </span>
          </p>
          <ol class="distribution-list">
            <li v-for="bin in scrollBins" :key="bin.label" class="distribution-row">
              <span class="distribution-label">{{ bin.label }}</span>
              <span class="distribution-track" aria-hidden="true">
                <span
                  class="distribution-fill"
                  :class="bin.min_depth >= 75 ? 'distribution-fill-accent' : 'distribution-fill-neutral'"
                  :style="{ width: barWidth(bin.views, scrollMaximum) }"
                />
              </span>
              <span class="distribution-count">{{ integer(bin.views) }}</span>
              <span class="distribution-share">{{ share(bin.views, scrollTotal) }}</span>
            </li>
          </ol>
        </template>
      </section>
    </div>

    <ChartDataDialog
      :open="heatTableOpen"
      :title="'When readers arrive'"
      :file-name="`arrival-heatmap-${data.period}`"
      :headers="heatHeaders"
      :rows="heatRows"
      @close="heatTableOpen = false"
    />
    <ChartDataDialog
      :open="timeTableOpen"
      :title="'How long readers stay'"
      :file-name="`time-on-page-${data.period}`"
      :headers="['Time on page', 'Page views', 'Share']"
      :rows="timeRows"
      @close="timeTableOpen = false"
    />
    <ChartDataDialog
      :open="scrollTableOpen"
      :title="'How far readers scroll'"
      :file-name="`scroll-depth-${data.period}`"
      :headers="['Scroll depth', 'Page views', 'Share']"
      :rows="scrollRows"
      @close="scrollTableOpen = false"
    />
  </section>
</template>

<style scoped>
.engagement-section {
  display: grid;
  gap: 8px;
}

.engagement-heading {
  display: grid;
  gap: 3px;
}

.engagement-summary,
.engagement-description,
.engagement-caption {
  margin: 0;
  color: var(--muted);
}

.engagement-summary {
  font-size: 13px;
}

.engagement-description,
.engagement-caption {
  font-size: 12px;
}

.route-scope {
  width: fit-content;
  margin: 2px 0 0;
  padding: 3px 8px;
  border-radius: 999px;
  background: var(--blue-wash);
  color: var(--blue-dark);
  font-size: 11px;
  font-weight: 550;
}

.engagement-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  align-items: stretch;
}

.engagement-card {
  display: grid;
  min-width: 0;
  align-content: start;
  gap: 12px;
}

.engagement-card-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.engagement-card-heading .btn {
  margin-left: auto;
}

.engagement-card-heading .section-title {
  font-size: 14px;
}

.empty-note {
  margin: 0;
  padding: 22px 12px;
  border: 1px dashed var(--line-strong);
  border-radius: 6px;
  color: var(--muted);
  font-size: 12px;
  text-align: center;
}

.heatmap-content {
  min-width: 0;
}

.heatmap-scroll {
  max-width: 100%;
  overflow-x: auto;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--panel);
}

.heatmap-table {
  width: 100%;
  min-width: 680px;
  table-layout: fixed;
  border-collapse: separate;
  border-spacing: 2px 4px;
  padding: 6px;
  text-align: center;
  font-size: 11px;
}

.heatmap-day-heading {
  position: sticky;
  left: 0;
  z-index: 1;
  width: 36px;
  padding: 6px;
  background: var(--panel);
  color: var(--muted);
  text-align: left;
  font-weight: 550;
}

.heatmap-row-heading {
  color: var(--ink);
}

.heatmap-hour-heading {
  min-width: 0;
  padding: 6px 1px;
  color: var(--muted);
  font-weight: 500;
}

.heatmap-cell {
  width: 100%;
  height: 26px;
  min-width: 0;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background: transparent;
  cursor: default;
  outline: none;
}

.heatmap-cell:focus-visible {
  outline: 2px solid var(--blue-dark);
  outline-offset: 1px;
}

.heatmap-cell-fill {
  display: block;
  width: 100%;
  height: 24px;
  border-radius: 4px;
}

.heatmap-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 8px;
  color: var(--muted);
  font-size: 11px;
}

.heatmap-peak {
  margin: 0;
  color: var(--ink);
  font-weight: 550;
}

.heatmap-legend {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.heatmap-legend-swatch {
  width: 11px;
  height: 11px;
  border-radius: 2px;
}

.engagement-note {
  width: 100%;
  margin: 0;
  padding: 9px 10px;
  border-radius: 6px;
  background: var(--blue-wash);
  color: var(--ink);
  font-size: 12px;
  line-height: 1.45;
}

.engagement-note strong {
  color: var(--blue-dark);
  font-weight: 650;
}

.engagement-note span {
  color: var(--muted);
}

.distribution-list {
  display: grid;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.distribution-row {
  display: grid;
  grid-template-columns: minmax(3.75rem, 5rem) minmax(1.5rem, 1fr) 2.75rem 2.25rem;
  align-items: center;
  gap: 6px;
  color: var(--muted);
  font-size: 11px;
}

.distribution-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.distribution-track {
  height: 7px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--line);
}

.distribution-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
}

.distribution-fill-accent {
  background: var(--blue);
}

.distribution-fill-neutral {
  background: var(--line-strong);
}

.distribution-count {
  color: var(--ink);
  font-weight: 550;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.distribution-share {
  color: var(--muted);
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.heat-level-0 {
  background: var(--canvas);
}

.heat-level-1 {
  background: color-mix(in srgb, var(--blue) 10%, var(--panel));
}

.heat-level-2 {
  background: color-mix(in srgb, var(--blue) 20%, var(--panel));
}

.heat-level-3 {
  background: color-mix(in srgb, var(--blue) 35%, var(--panel));
}

.heat-level-4 {
  background: color-mix(in srgb, var(--blue) 55%, var(--panel));
}

.heat-level-5 {
  background: var(--blue);
}

@media (min-width: 760px) {
  .engagement-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .arrival-card {
    grid-column: 1 / -1;
  }
}

@media (min-width: 1280px) {
  .engagement-grid {
    grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr);
  }

  .arrival-card {
    grid-column: auto;
  }

  .heatmap-table {
    min-width: 0;
  }
}
</style>
