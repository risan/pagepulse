<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { useRoute } from 'vue-router';
import { FileText, Heart, Radio, TrendingUp } from 'lucide-vue-next';
import type { Breakdown, PageBreakdown, SourceGroup } from '../src/types';
import AnalyticsGrid from './components/AnalyticsGrid.vue';
import type { GridColumn, GridSort } from './components/data-grid';

type PageMode = 'all' | 'entry';
type SourceMode = 'channels' | 'referrers' | 'campaigns';
type ChannelRow = Breakdown['channels'][number];
type ReferrerRow = Breakdown['referrers'][number];
type CampaignRow = Breakdown['campaigns'][number];

const props = defineProps<{ data: Breakdown }>();
const emit = defineEmits<{
  filter: [patch: Record<string, string | null>];
}>();

const route = useRoute();
const pageMode = ref<PageMode>('all');
const sourceMode = ref<SourceMode>('channels');

const pageRows = computed(() => (pageMode.value === 'all' ? props.data.pages : props.data.entry_pages));
const canCompare = computed(() => props.data.period !== 'all' && props.data.previous.views > 0);
const canShowLikes = computed(() => !route.query.channel && !route.query.referrer);
const pageScope = computed(() => {
  if (pageMode.value === 'entry') {
    return props.data.entry_pages.length >= 50
      ? 'Entry pages · top 50 by visits · direct and external visits only'
      : 'Entry pages with recorded visits · direct and external visits only';
  }

  if (props.data.page) {
    return 'This page only';
  }

  return props.data.pages.length >= 50 ? 'Top 50 pages by views' : 'Every page with recorded views';
});

const sourceRows = computed(() => {
  if (sourceMode.value === 'channels') {
    return props.data.channels.filter((row) => row.channel !== 'internal');
  }

  if (sourceMode.value === 'referrers') {
    return props.data.referrers;
  }

  return props.data.campaigns;
});

const sourceScope = computed(() => {
  if (sourceMode.value === 'channels') {
    return 'All external channel groups · share of external page views';
  }

  if (sourceMode.value === 'referrers') {
    return props.data.referrers.length >= 20
      ? 'Top 20 referring websites and apps by views'
      : 'Referring websites and apps with recorded views';
  }

  return props.data.campaigns.length >= 10 ? 'Top 10 tagged campaigns by views' : 'Campaign links with tracking tags';
});

const pageColumns = computed<GridColumn<PageBreakdown>[]>(() => {
  const columns: GridColumn<PageBreakdown>[] = [
    {
      id: 'path',
      label: 'Page',
      value: (row) => row.path,
      searchValue: (row) => `${row.path} ${row.slug}`,
      width: 'minmax(12rem, 2fr)',
    },
    {
      id: 'visitors',
      label: 'Visitors',
      value: (row) => trackedCount(row.visitors),
      align: 'end',
      width: 'minmax(5rem, 0.8fr)',
    },
    {
      id: 'views',
      label: 'Views',
      value: (row) => row.views,
      align: 'end',
      width: 'minmax(5rem, 0.8fr)',
    },
  ];

  if (canCompare.value) {
    columns.push({
      id: 'change',
      label: 'Change',
      value: pageChangeValue,
      searchValue: pageChangeText,
      align: 'end',
      width: 'minmax(5rem, 0.8fr)',
    });
  }

  columns.push(
    {
      id: 'time',
      label: 'Avg. time',
      value: (row) => finiteValue(row.avg_engaged_seconds),
      align: 'end',
      width: 'minmax(5.5rem, 0.9fr)',
    },
    {
      id: 'scroll',
      label: 'Avg. scroll',
      value: (row) => finiteValue(row.avg_scroll_depth),
      align: 'end',
      width: 'minmax(5.5rem, 0.9fr)',
    },
  );

  if (pageMode.value === 'all' && canShowLikes.value) {
    columns.push({
      id: 'likes',
      label: 'Likes',
      value: (row) => finiteValue(row.likes),
      align: 'end',
      width: 'minmax(4rem, 0.65fr)',
    });
  }

  return columns;
});

const channelColumns: GridColumn<ChannelRow>[] = [
  {
    id: 'channel',
    label: 'Channel',
    value: (row) => channelName(row.channel),
    searchValue: (row) => `${channelName(row.channel)} ${row.channel}`,
    width: 'minmax(10rem, 1.6fr)',
  },
  {
    id: 'views',
    label: 'Views',
    value: (row) => row.views,
    align: 'end',
    width: 'minmax(5rem, 0.8fr)',
  },
  {
    id: 'share',
    label: 'Share',
    value: (row) => shareValue(row.views, props.data.summary.external_views),
    align: 'end',
    width: 'minmax(5rem, 0.8fr)',
  },
  {
    id: 'visitors',
    label: 'Visitors',
    value: (row) => trackedCount(row.visitors),
    align: 'end',
    width: 'minmax(5rem, 0.8fr)',
  },
  {
    id: 'time',
    label: 'Avg. time',
    value: (row) => finiteValue(row.avg_engaged_seconds),
    align: 'end',
    width: 'minmax(5.5rem, 0.9fr)',
  },
];

const referrerColumns: GridColumn<ReferrerRow>[] = [
  {
    id: 'name',
    label: 'Website or app',
    value: (row) => row.name,
    searchValue: (row) => `${row.name} ${channelName(row.channel)} ${row.channel}`,
    width: 'minmax(12rem, 1.8fr)',
  },
  {
    id: 'channel',
    label: 'Channel',
    value: (row) => channelName(row.channel),
    width: 'minmax(8rem, 1fr)',
  },
  {
    id: 'views',
    label: 'Views',
    value: (row) => row.views,
    align: 'end',
    width: 'minmax(5rem, 0.75fr)',
  },
  {
    id: 'new',
    label: 'Previous views',
    value: (row) => (canCompare.value ? row.previous_views : null),
    searchValue: (row) => (canCompare.value && row.previous_views === 0 ? 'new' : String(row.previous_views)),
    align: 'end',
    width: 'minmax(7rem, 0.9fr)',
    sortable: false,
  },
];

const campaignColumns: GridColumn<CampaignRow>[] = [
  {
    id: 'source',
    label: 'Source',
    value: (row) => row.source,
    searchValue: campaignSearchValue,
    width: 'minmax(8rem, 1.2fr)',
  },
  {
    id: 'medium',
    label: 'Medium',
    value: (row) => row.medium,
    searchValue: campaignSearchValue,
    width: 'minmax(8rem, 1.2fr)',
  },
  {
    id: 'campaign',
    label: 'Campaign',
    value: (row) => row.campaign,
    searchValue: campaignSearchValue,
    width: 'minmax(10rem, 1.5fr)',
  },
  {
    id: 'views',
    label: 'Views',
    value: (row) => row.views,
    align: 'end',
    width: 'minmax(5rem, 0.8fr)',
  },
];

const pageSort: GridSort[] = [{ id: 'views', desc: true }];
const channelSort: GridSort[] = [{ id: 'views', desc: true }];
const referrerSort: GridSort[] = [{ id: 'views', desc: true }];
const campaignSort: GridSort[] = [{ id: 'views', desc: true }];

function trackedCount(value: number | null | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }

  return value;
}

function finiteValue(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function channelName(channel: SourceGroup): string {
  const names: Record<SourceGroup, string> = {
    direct: 'Direct',
    internal: 'Internal',
    search: 'Search',
    social: 'Social',
    ai: 'AI assistants',
    campaign: 'Campaign',
    other: 'Other',
  };

  return names[channel];
}

function shareValue(part: number, whole: number): number {
  return whole > 0 ? (part / whole) * 100 : 0;
}

function formatShare(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '—';
  }

  if (value > 0 && value < 1) {
    return '<1%';
  }

  return `${Math.round(value)}%`;
}

function formatDuration(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '—';
  }

  const total = Math.round(value);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (minutes === 0) {
    return `${seconds}s`;
  }

  return seconds === 0 ? `${minutes}m` : `${minutes}m ${String(seconds).padStart(2, '0')}s`;
}

function formatScroll(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value) ? `${Math.round(value)}%` : '—';
}

function pageChangeValue(row: PageBreakdown): number | null {
  if (!canCompare.value || !Number.isFinite(row.previous_views)) {
    return null;
  }

  if (row.previous_views === 0) {
    return row.views > 0 ? Number.POSITIVE_INFINITY : null;
  }

  return ((row.views - row.previous_views) / row.previous_views) * 100;
}

function pageChangeText(row: PageBreakdown): string {
  const change = pageChangeValue(row);
  if (change === Number.POSITIVE_INFINITY) {
    return 'New';
  }

  if (change === null) {
    return '—';
  }

  return `${change > 0 ? '+' : ''}${Math.round(change)}%`;
}

function campaignSearchValue(row: CampaignRow): string {
  return [row.source, row.medium, row.campaign].filter(Boolean).join(' ');
}

function setPageMode(next: PageMode, moveFocus = false): void {
  pageMode.value = next;
  if (moveFocus) {
    void nextTick(() => document.getElementById(`page-tab-${next}`)?.focus());
  }
}

function setSourceMode(next: SourceMode, moveFocus = false): void {
  sourceMode.value = next;
  if (moveFocus) {
    void nextTick(() => document.getElementById(`source-tab-${next}`)?.focus());
  }
}

function onPageTabKeydown(event: KeyboardEvent): void {
  let next: PageMode | null = null;
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    next = pageMode.value === 'all' ? 'entry' : 'all';
  } else if (event.key === 'Home') {
    next = 'all';
  } else if (event.key === 'End') {
    next = 'entry';
  }

  if (next) {
    event.preventDefault();
    setPageMode(next, true);
  }
}

function onSourceTabKeydown(event: KeyboardEvent): void {
  const modes: SourceMode[] = ['channels', 'referrers', 'campaigns'];
  const current = modes.indexOf(sourceMode.value);
  let next: SourceMode | null = null;
  if (event.key === 'ArrowRight') {
    next = modes[(current + 1) % modes.length];
  } else if (event.key === 'ArrowLeft') {
    next = modes[(current + modes.length - 1) % modes.length];
  } else if (event.key === 'Home') {
    next = modes[0];
  } else if (event.key === 'End') {
    next = modes[modes.length - 1];
  }

  if (next) {
    event.preventDefault();
    setSourceMode(next, true);
  }
}

function filterPage(row: PageBreakdown): void {
  emit('filter', { page: row.slug });
}

function filterChannel(row: ChannelRow): void {
  emit('filter', { channel: row.channel, referrer: null });
}

function filterReferrer(row: ReferrerRow): void {
  emit('filter', { channel: row.channel, referrer: row.name });
}
</script>

<template>
  <section class="panel acquisition-panel" aria-label="Acquisition">
    <h2 class="section-title"><TrendingUp :size="18" aria-hidden="true" /> Acquisition</h2>

    <section class="acquisition-list" aria-labelledby="pages-heading">
      <div class="acquisition-list-heading">
        <div>
          <h3 id="pages-heading" class="section-title"><FileText :size="16" aria-hidden="true" /> Pages</h3>
          <p class="muted acquisition-scope">{{ pageScope }}</p>
        </div>
        <div class="tabs" role="tablist" aria-label="Page list" @keydown="onPageTabKeydown">
          <button
            id="page-tab-all"
            class="tab"
            type="button"
            role="tab"
            aria-controls="page-tabpanel"
            :aria-selected="pageMode === 'all'"
            :tabindex="pageMode === 'all' ? 0 : -1"
            @click="setPageMode('all')"
          >
            All pages
          </button>
          <button
            id="page-tab-entry"
            class="tab"
            type="button"
            role="tab"
            aria-controls="page-tabpanel"
            :aria-selected="pageMode === 'entry'"
            :tabindex="pageMode === 'entry' ? 0 : -1"
            @click="setPageMode('entry')"
          >
            Entry pages
          </button>
        </div>
      </div>

      <div id="page-tabpanel" role="tabpanel" :aria-labelledby="`page-tab-${pageMode}`">
        <AnalyticsGrid
          :rows="pageRows"
          :columns="pageColumns"
          :initial-sort="pageSort"
          label="pages"
          :empty-text="
            pageMode === 'entry' ? 'No visits began on a page in this period.' : 'No page views in this period.'
          "
        >
          <template #cell-path="{ row }">
            <button class="acquisition-link" type="button" :title="`Show only ${row.path}`" @click="filterPage(row)">
              {{ row.path }}
            </button>
          </template>
          <template #cell-visitors="{ value }">{{ value ?? '—' }}</template>
          <template #cell-change="{ row }">
            <span :class="{ 'acquisition-new': pageChangeValue(row) === Number.POSITIVE_INFINITY }">
              {{ pageChangeText(row) }}
            </span>
          </template>
          <template #cell-time="{ value }">{{ formatDuration(value) }}</template>
          <template #cell-scroll="{ value }">{{ formatScroll(value) }}</template>
          <template #cell-likes="{ value }">
            <span class="acquisition-likes"><Heart :size="13" aria-hidden="true" /> {{ value ?? '—' }}</span>
          </template>
        </AnalyticsGrid>
      </div>
    </section>

    <section class="acquisition-list" aria-labelledby="sources-heading">
      <div class="acquisition-list-heading">
        <div>
          <h3 id="sources-heading" class="section-title"><Radio :size="16" aria-hidden="true" /> Sources</h3>
          <p class="muted acquisition-scope">{{ sourceScope }}</p>
        </div>
        <div class="tabs" role="tablist" aria-label="Source list" @keydown="onSourceTabKeydown">
          <button
            id="source-tab-channels"
            class="tab"
            type="button"
            role="tab"
            aria-controls="source-tabpanel"
            :aria-selected="sourceMode === 'channels'"
            :tabindex="sourceMode === 'channels' ? 0 : -1"
            @click="setSourceMode('channels')"
          >
            Channels
          </button>
          <button
            id="source-tab-referrers"
            class="tab"
            type="button"
            role="tab"
            aria-controls="source-tabpanel"
            :aria-selected="sourceMode === 'referrers'"
            :tabindex="sourceMode === 'referrers' ? 0 : -1"
            @click="setSourceMode('referrers')"
          >
            Websites &amp; apps
          </button>
          <button
            id="source-tab-campaigns"
            class="tab"
            type="button"
            role="tab"
            aria-controls="source-tabpanel"
            :aria-selected="sourceMode === 'campaigns'"
            :tabindex="sourceMode === 'campaigns' ? 0 : -1"
            @click="setSourceMode('campaigns')"
          >
            Campaigns
          </button>
        </div>
      </div>

      <div id="source-tabpanel" role="tabpanel" :aria-labelledby="`source-tab-${sourceMode}`">
        <template v-if="sourceMode === 'channels'">
          <AnalyticsGrid
            :rows="sourceRows as ChannelRow[]"
            :columns="channelColumns"
            :initial-sort="channelSort"
            label="channels"
            empty-text="No external visits in this period."
          >
            <template #cell-channel="{ row }">
              <button class="acquisition-link" type="button" @click="filterChannel(row)">
                {{ channelName(row.channel) }}
              </button>
            </template>
            <template #cell-share="{ value }">{{ formatShare(value) }}</template>
            <template #cell-visitors="{ value }">{{ value ?? '—' }}</template>
            <template #cell-time="{ value }">{{ formatDuration(value) }}</template>
          </AnalyticsGrid>
        </template>

        <template v-else-if="sourceMode === 'referrers'">
          <AnalyticsGrid
            :rows="sourceRows as ReferrerRow[]"
            :columns="referrerColumns"
            :initial-sort="referrerSort"
            label="referrers"
            empty-text="No other website or app sent visitors in this period."
          >
            <template #cell-name="{ row }">
              <button class="acquisition-link" type="button" @click="filterReferrer(row)">
                {{ row.name }}
              </button>
            </template>
            <template #cell-channel="{ row }">{{ channelName(row.channel) }}</template>
            <template #cell-new="{ row }">
              <span v-if="canCompare && row.previous_views === 0" class="acquisition-new"> New </span>
              <span v-else>{{ canCompare ? row.previous_views : '—' }}</span>
            </template>
          </AnalyticsGrid>
        </template>

        <template v-else>
          <p v-if="sourceRows.length === 0" class="campaign-empty">
            Add tracking tags to links you share, for example
            <code>?utm_source=newsletter&amp;utm_medium=email&amp;utm_campaign=weekly-update</code>. Visits from those
            links will appear here.
          </p>
          <AnalyticsGrid
            v-else
            :rows="sourceRows as CampaignRow[]"
            :columns="campaignColumns"
            :initial-sort="campaignSort"
            label="campaigns"
            empty-text="No tagged campaign visits in this period."
          />
        </template>
      </div>
    </section>
  </section>
</template>

<style scoped>
.acquisition-panel {
  display: grid;
  gap: 1.4rem;
  min-width: 0;
}

.acquisition-list {
  display: grid;
  gap: 0.7rem;
  min-width: 0;
}

.acquisition-list + .acquisition-list {
  padding-top: 1.25rem;
  border-top: 1px solid #e2e8f0;
}

.acquisition-list-heading {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 1rem;
  min-width: 0;
}

.acquisition-list-heading > div:first-child {
  min-width: 0;
}

.acquisition-list-heading .section-title {
  margin: 0;
}

.acquisition-scope {
  margin: 0.28rem 0 0;
  font-size: 0.76rem;
}

.acquisition-link {
  padding: 0;
  border: 0;
  background: none;
  color: #2563eb;
  text-align: left;
  font: inherit;
  font-weight: 550;
  text-decoration: none;
  cursor: pointer;
}

.acquisition-link:hover {
  color: #1d4ed8;
  text-decoration: underline;
  text-underline-offset: 0.15em;
}

.acquisition-link:focus-visible {
  outline: 2px solid #2563eb;
  outline-offset: 3px;
  border-radius: 2px;
}

.acquisition-new {
  display: inline-flex;
  padding: 0.12rem 0.38rem;
  border-radius: 999px;
  background: #eff6ff;
  color: #1d4ed8;
  font-size: 0.67rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.acquisition-likes {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.25rem;
  color: #64748b;
}

.campaign-empty {
  margin: 0;
  padding: 1rem;
  border: 1px dashed #cbd5e1;
  border-radius: 0.65rem;
  background: #f8fafc;
  color: #475569;
  font-size: 0.84rem;
  line-height: 1.6;
}

.campaign-empty code {
  padding: 0.1rem 0.3rem;
  border-radius: 0.3rem;
  background: #eef2f7;
  color: #0f172a;
  font-family: 'IBM Plex Mono', monospace;
  font-size: 0.76rem;
  overflow-wrap: anywhere;
}

@media (max-width: 800px) {
  .acquisition-list-heading {
    align-items: flex-start;
    flex-direction: column;
  }

  .acquisition-list-heading .tabs {
    max-width: 100%;
    overflow-x: auto;
  }
}
</style>
