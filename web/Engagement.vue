<script setup lang="ts">
import { Activity, Clock3, Grid3X3, MousePointer2 } from 'lucide-vue-next';
import { computed, nextTick, ref } from 'vue';
import { useRoute } from 'vue-router';
import type { Breakdown } from '../src/types';
import ChartDataDialog from './components/ChartDataDialog.vue';
import { buildHeatmapGrid, heatLevel } from './chart-logic';

const props = defineProps<{
  data: Breakdown;
}>();

defineEmits<{
  filter: [patch: Record<string, string | null>];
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
const zone = computed(() => offsetLabel(props.data.tz_offset));
const routeScope = computed(() => {
  const labels = [
    route.query.page ? 'page filtered' : null,
    route.query.channel ? 'channel filtered' : null,
    route.query.referrer ? 'source filtered' : null,
    route.query.device ? 'device filtered' : null,
    route.query.browser ? 'browser filtered' : null,
    route.query.os ? 'operating system filtered' : null,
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

function offsetLabel(minutes: number): string {
  if (minutes === 0) {
    return 'UTC';
  }

  const sign = minutes > 0 ? '+' : '−';
  const absoluteMinutes = Math.abs(minutes);
  const hours = Math.floor(absoluteMinutes / 60);
  const remainder = absoluteMinutes % 60;
  return `UTC${sign}${hours}${remainder ? `:${String(remainder).padStart(2, '0')}` : ''}`;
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
  <section class="panel space-y-6" aria-labelledby="engagement-title">
    <header>
      <div class="section-title">
        <Activity :size="18" aria-hidden="true" />
        <h2 id="engagement-title">Engagement</h2>
      </div>
      <p class="muted mt-1">When readers arrive, how long they stay, and how far they scroll.</p>
      <p
        v-if="routeScope"
        class="mt-2 inline-flex rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700"
      >
        {{ routeScope }}
      </p>
    </header>

    <section class="border-t border-slate-100 pt-5" aria-labelledby="arrival-title">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div class="section-title">
            <Grid3X3 :size="16" aria-hidden="true" />
            <h3 id="arrival-title">When readers arrive</h3>
          </div>
          <p class="muted mt-1 text-sm">Page views by weekday and hour, in your time ({{ zone }}).</p>
        </div>
        <button type="button" class="btn min-h-9 px-3" aria-haspopup="dialog" @click="heatTableOpen = true">
          View data
        </button>
      </div>

      <p
        v-if="heatmap.total === 0"
        class="muted mt-4 rounded-lg border border-dashed border-slate-200 px-4 py-7 text-center text-sm"
      >
        {{ data.period === 'all' ? 'No page views overall.' : `No page views in the ${periodWords[data.period]}.` }}
      </p>
      <div v-else class="mt-4">
        <div class="overflow-x-auto rounded-lg border border-slate-100 bg-white">
          <table
            ref="heatTable"
            class="w-full min-w-[980px] border-separate border-spacing-1.5 p-2 text-center text-xs"
            role="grid"
            :aria-label="`Page views by weekday and hour, ${zone}. Use arrow keys to inspect cells. ${routeScope}`"
          >
            <thead>
              <tr role="row">
                <th
                  scope="col"
                  role="columnheader"
                  class="sticky left-0 z-10 w-16 bg-white px-2 py-2 text-left font-medium text-slate-500"
                >
                  Day
                </th>
                <th
                  v-for="hour in 24"
                  :key="hour"
                  scope="col"
                  role="columnheader"
                  class="px-0.5 py-2 font-medium text-slate-400"
                >
                  {{ String(hour - 1).padStart(2, '0') }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, day) in heatmap.rows" :key="day" role="row">
                <th
                  scope="row"
                  role="rowheader"
                  class="sticky left-0 z-10 bg-white px-2 py-1 text-left font-medium text-slate-600"
                >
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
                  class="h-7 min-w-6 cursor-default rounded-md outline-none transition focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
                  @focus="onHeatFocus(day, hour)"
                  @pointerenter="onHeatPointer(day, hour)"
                  @keydown="onHeatKeydown($event, day, hour)"
                >
                  <span
                    class="block h-6 w-full rounded-[5px]"
                    :class="`heat-level-${heatLevel(views, heatmap.percentileMax)}`"
                    aria-hidden="true"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <p class="font-medium text-slate-700">{{ heatPeak }}</p>
          <div class="flex items-center gap-2" aria-hidden="true">
            <span>Fewer</span>
            <span v-for="level in 5" :key="level" class="size-3 rounded-sm" :class="`heat-level-${level}`" />
            <span>More</span>
          </div>
        </div>
        <p class="sr-only" aria-live="polite">{{ activeHeatLabel }}</p>
      </div>
    </section>

    <div class="grid grid-cols-1 gap-6 border-t border-slate-100 pt-5 lg:grid-cols-2">
      <section aria-labelledby="time-title">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div class="section-title">
              <Clock3 :size="16" aria-hidden="true" />
              <h3 id="time-title">How long they stay</h3>
            </div>
            <p class="muted mt-1 text-sm">Time each page stayed open and visible.</p>
          </div>
          <button type="button" class="btn min-h-9 px-3" aria-haspopup="dialog" @click="timeTableOpen = true">
            View data
          </button>
        </div>

        <p v-if="timeTotal === 0" class="muted mt-4 rounded-lg border border-dashed border-slate-200 px-4 py-7 text-sm">
          {{ emptyTimeText }}
        </p>
        <template v-else>
          <p class="muted mt-3 text-xs">For {{ integer(timeTotal) }} page views with time data.</p>
          <p class="mt-3 rounded-lg bg-blue-50/70 px-3.5 py-3 text-sm leading-6 text-slate-700">
            <strong class="font-semibold text-slate-900">{{ share(longReadViews, timeTotal) }}</strong> of page views
            lasted a minute or more.
            <span class="text-slate-500">{{ share(quickViews, timeTotal) }} ended within 10 seconds.</span>
          </p>
          <ol class="mt-4 space-y-3">
            <li
              v-for="bin in timeBins"
              :key="bin.label"
              class="grid grid-cols-[4.5rem_minmax(0,1fr)_3rem_2.5rem] items-center gap-2 text-xs sm:grid-cols-[5.5rem_minmax(0,1fr)_3.5rem_2.5rem]"
            >
              <span class="text-slate-600">{{ bin.label }}</span>
              <span class="h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                <span
                  class="block h-full rounded-full"
                  :class="bin.min_seconds >= 60 ? 'bg-blue-600' : 'bg-slate-300'"
                  :style="{ width: barWidth(bin.views, timeMaximum) }"
                />
              </span>
              <span class="text-right font-medium tabular-nums text-slate-700">{{ integer(bin.views) }}</span>
              <span class="text-right tabular-nums text-slate-400">{{ share(bin.views, timeTotal) }}</span>
            </li>
          </ol>
        </template>
      </section>

      <section aria-labelledby="scroll-title">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div class="section-title">
              <MousePointer2 :size="16" aria-hidden="true" />
              <h3 id="scroll-title">How far they scroll</h3>
            </div>
            <p class="muted mt-1 text-sm">Farthest point readers reached on the page.</p>
          </div>
          <button type="button" class="btn min-h-9 px-3" aria-haspopup="dialog" @click="scrollTableOpen = true">
            View data
          </button>
        </div>

        <p
          v-if="scrollTotal === 0"
          class="muted mt-4 rounded-lg border border-dashed border-slate-200 px-4 py-7 text-sm"
        >
          {{ emptyScrollText }}
        </p>
        <template v-else>
          <p class="muted mt-3 text-xs">
            For {{ integer(scrollTotal) }} page views with scroll data. Color marks 75% or more.
          </p>
          <p class="mt-3 rounded-lg bg-blue-50/70 px-3.5 py-3 text-sm leading-6 text-slate-700">
            <strong class="font-semibold text-slate-900">{{ share(deepScrollViews, scrollTotal) }}</strong> of page
            views reached 75% or more.
            <span v-if="data.summary.avg_scroll_depth !== null" class="text-slate-500"
              >Average depth: {{ percent(data.summary.avg_scroll_depth) }}.</span
            >
          </p>
          <ol class="mt-4 space-y-3">
            <li
              v-for="bin in scrollBins"
              :key="bin.label"
              class="grid grid-cols-[4.5rem_minmax(0,1fr)_3rem_2.5rem] items-center gap-2 text-xs sm:grid-cols-[5.5rem_minmax(0,1fr)_3.5rem_2.5rem]"
            >
              <span class="text-slate-600">{{ bin.label }}</span>
              <span class="h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                <span
                  class="block h-full rounded-full"
                  :class="bin.min_depth >= 75 ? 'bg-blue-600' : 'bg-slate-300'"
                  :style="{ width: barWidth(bin.views, scrollMaximum) }"
                />
              </span>
              <span class="text-right font-medium tabular-nums text-slate-700">{{ integer(bin.views) }}</span>
              <span class="text-right tabular-nums text-slate-400">{{ share(bin.views, scrollTotal) }}</span>
            </li>
          </ol>
        </template>
      </section>
    </div>

    <ChartDataDialog
      :open="heatTableOpen"
      :title="`When readers arrive · ${zone}`"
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
.heat-level-0 {
  background: #f8fafc;
}

.heat-level-1 {
  background: #dbeafe;
}

.heat-level-2 {
  background: #bfdbfe;
}

.heat-level-3 {
  background: #93c5fd;
}

.heat-level-4 {
  background: #60a5fa;
}

.heat-level-5 {
  background: #2563eb;
}
</style>
