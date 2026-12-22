<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { FilesIcon, WaypointsIcon } from '@lucide/vue';
import type { Breakdown, PageBreakdown, SourceGroup } from '../src/types';
import { canShowLikes as likesAvailable } from './chart-logic';
import SourceQuality from './components/SourceQuality.vue';
import SourceTools from './components/SourceTools.vue';
import GridDataDialog from './components/GridDataDialog.vue';
import ViewDataButton from './components/ViewDataButton.vue';
import CardHelp from './components/CardHelp.vue';
import AnalyticsGrid from './components/AnalyticsGrid.vue';
import RowActions from './components/RowActions.vue';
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
const expanded = ref<{ report: 'pages' | SourceMode; search: string; sort: GridSort } | null>(null);
const pageMode = ref<PageMode>('all');
const sourceMode = ref<SourceMode>('channels');
const quality = ref(false);
watch(
  () => route.fullPath,
  () => {
    quality.value = false;
  },
);
const tags = ['source', 'medium', 'campaign'] as const;

const filterState = computed<Record<string, string | null>>(() => ({
  page: props.data.page,
  channel: queryValue(route.query.channel),
  referrer: queryValue(route.query.referrer),
  device: queryValue(route.query.device),
  browser: queryValue(route.query.browser),
  os: queryValue(route.query.os),
  country: queryValue(route.query.country),
  city: queryValue(route.query.city),
  excludePage: queryValue(route.query.excludePage),
  excludeChannel: queryValue(route.query.excludeChannel),
  excludeReferrer: queryValue(route.query.excludeReferrer),
  excludeDevice: queryValue(route.query.excludeDevice),
  excludeBrowser: queryValue(route.query.excludeBrowser),
  excludeOs: queryValue(route.query.excludeOs),
  excludeCountry: queryValue(route.query.excludeCountry),
  excludeCity: queryValue(route.query.excludeCity),
}));

const pageRows = computed(() => (pageMode.value === 'all' ? props.data.pages : props.data.entry_pages));
const canCompare = computed(() => props.data.period !== 'all' && props.data.previous.views > 0);
const canShowLikes = computed(() => likesAvailable(route.query));
const pageEmpty = computed(() =>
  pageMode.value === 'entry' ? 'No visits began on a page in this period.' : 'No page views in this period.',
);
const channelEmpty = 'No external visits in this period.';
const referrerEmpty = 'No other website or app sent visitors in this period.';
const campaignEmpty = 'No tagged campaign visits in this period.';

const pageScope = computed(() => {
  if (pageMode.value === 'entry') {
    return props.data.entry_pages.length >= 50
      ? 'Top 50 by visits from direct and external traffic.'
      : 'Pages where a direct or external visit began.';
  }

  if (props.data.page) {
    return 'Only the selected page is included.';
  }

  return props.data.pages.length >= 50 ? 'Top 50 pages by views.' : 'All pages with recorded views.';
});

const channelRows = computed(() => props.data.channels.filter((row) => row.channel !== 'internal'));

const sourceScope = computed(() => {
  if (sourceMode.value === 'channels') {
    return 'Excludes internal navigation. Share is the percentage of direct and external page views.';
  }

  if (sourceMode.value === 'referrers') {
    return props.data.referrers.length >= 20
      ? 'Top 20 referring websites and apps by views.'
      : 'Websites and apps that referred visitors to the site.';
  }

  return props.data.campaigns.length >= 10
    ? 'Top 10 campaigns by views from tagged links.'
    : 'Visits from links with campaign tracking tags.';
});

type ComparedViews = Pick<PageBreakdown, 'views' | 'previous_views'>;
const changeColumn: GridColumn<ComparedViews> = {
  id: 'change',
  label: 'Change',
  value: changeValue,
  format: formatChange,
  changeHint: (row) => {
    if (changeValue(row) === null) {
      return undefined;
    }

    return `${row.previous_views.toLocaleString('en-US')} → ${row.views.toLocaleString('en-US')} views`;
  },
  searchValue: (row) => formatChange(changeValue(row)),
  align: 'end',
  width: '5rem',
};

const pageColumns = computed<GridColumn<PageBreakdown>[]>(() => {
  const columns: GridColumn<PageBreakdown>[] = [
    {
      id: 'path',
      label: 'Page',
      value: (row) => row.path,
      searchValue: (row) => `${row.path} ${row.slug}`,
      width: 'minmax(10rem, 1fr)',
    },
    {
      id: 'visitors',
      label: 'Visitors',
      value: (row) => trackedCount(row.visitors),
      align: 'end',
      width: '4.5rem',
    },
    {
      id: 'views',
      label: 'Views',
      value: (row) => row.views,
      align: 'end',
      width: '4.5rem',
    },
  ];

  columns.push(changeColumn);

  columns.push(
    {
      id: 'time',
      format: formatDuration,
      label: 'Time',
      value: (row) => finiteValue(row.avg_engaged_seconds),
      align: 'end',
      width: '4.6rem',
    },
    {
      id: 'scroll',
      format: formatScroll,
      label: 'Scroll',
      value: (row) => finiteValue(row.avg_scroll_depth),
      align: 'end',
      width: '4.6rem',
    },
  );

  if (pageMode.value === 'all' && canShowLikes.value) {
    columns.push({
      id: 'likes',
      label: 'Likes',
      value: (row) => finiteValue(row.likes),
      align: 'end',
      width: '3.3rem',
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
    width: 'minmax(10rem, 1fr)',
  },
  {
    id: 'views',
    label: 'Views',
    value: (row) => row.views,
    align: 'end',
    width: '4.5rem',
  },
  changeColumn,
  {
    id: 'share',
    format: formatShare,
    label: 'Share',
    value: (row) => shareValue(row.views, props.data.summary.external_views),
    align: 'end',
    width: '4.5rem',
  },
  {
    id: 'visitors',
    label: 'Visitors',
    value: (row) => trackedCount(row.visitors),
    align: 'end',
    width: '4.5rem',
  },
  {
    id: 'time',
    format: formatDuration,
    label: 'Time',
    value: (row) => finiteValue(row.avg_engaged_seconds),
    align: 'end',
    width: '4.6rem',
  },
];

const referrerColumns: GridColumn<ReferrerRow>[] = [
  {
    id: 'name',
    label: 'Website or app',
    value: (row) => row.name,
    searchValue: (row) => `${row.name} ${channelName(row.channel)} ${row.channel}`,
    width: 'minmax(8.5rem, 1.5fr)',
  },
  {
    id: 'channel',
    label: 'Channel',
    value: (row) => channelName(row.channel),
    width: 'minmax(5rem, 0.9fr)',
  },
  {
    id: 'views',
    label: 'Views',
    value: (row) => row.views,
    align: 'end',
    width: 'minmax(3.5rem, 0.6fr)',
  },
  changeColumn,
];

const campaignColumns: GridColumn<CampaignRow>[] = [
  {
    id: 'source',
    label: 'Source',
    value: (row) => row.source,
    searchValue: campaignSearchValue,
    width: 'minmax(6rem, 1fr)',
  },
  {
    id: 'medium',
    label: 'Medium',
    value: (row) => row.medium,
    searchValue: campaignSearchValue,
    width: 'minmax(6rem, 1fr)',
  },
  {
    id: 'campaign',
    label: 'Campaign',
    value: (row) => row.campaign,
    searchValue: campaignSearchValue,
    width: 'minmax(8rem, 1.3fr)',
  },
  {
    id: 'views',
    label: 'Views',
    value: (row) => row.views,
    align: 'end',
    width: 'minmax(3.5rem, 0.6fr)',
  },
  changeColumn,
];

const viewsSort: GridSort[] = [{ id: 'views', desc: true }];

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

function changeValue(row: ComparedViews): number | null {
  if (!canCompare.value || !Number.isFinite(row.previous_views)) {
    return null;
  }

  if (row.previous_views === 0) {
    return row.views > 0 ? Number.POSITIVE_INFINITY : null;
  }

  return ((row.views - row.previous_views) / row.previous_views) * 100;
}

function formatChange(change: unknown): string {
  if (change === Number.POSITIVE_INFINITY) {
    return 'New';
  }

  if (typeof change !== 'number') {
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

function forwardFilter(patch: Record<string, string | null>): void {
  emit('filter', patch);
}

function queryValue(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function rowViews(row: { views: number }): number {
  return row.views;
}
</script>

<template>
  <section class="acquisition-section" aria-label="Acquisition">
    <div class="acquisition-layout">
      <section class="panel acquisition-card" aria-labelledby="pages-heading">
        <div class="acquisition-list-heading">
          <h2 id="pages-heading" class="section-title"><FilesIcon aria-hidden="true" />Pages</h2>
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
            :scope="
              pageMode === 'entry'
                ? 'Direct and external visits'
                : pageRows.length >= 50
                  ? 'Top 50 by views'
                  : undefined
            "
            :key="pageMode"
            :rows="pageRows"
            :columns="pageColumns"
            :initial-sort="viewsSort"
            :row-fill="rowViews"
            label="pages"
            :empty-text="pageEmpty"
          >
            <template #actions="{ search, sort }">
              <CardHelp title="Pages" :text="pageScope" />
              <ViewDataButton @click="expanded = { report: 'pages', search, sort }" />
            </template>
            <template #cell-path="{ row }">
              <span class="acquisition-value">{{ row.path }}</span>
              <RowActions
                kind="page"
                :value="row.slug"
                :label="row.path"
                :filters="filterState"
                @filter="forwardFilter"
              />
            </template>
          </AnalyticsGrid>
        </div>
      </section>

      <section class="panel acquisition-card" aria-labelledby="sources-heading">
        <div class="acquisition-list-heading">
          <h2 id="sources-heading" class="section-title"><WaypointsIcon aria-hidden="true" />Traffic sources</h2>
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
              <span class="referrer-label">Websites &amp; apps</span>
              <span class="referrer-label-short">Referrers</span>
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

        <SourceQuality
          v-if="quality"
          :as-of="data.generated_at"
          :group="sourceMode"
          :offset="data.tz_offset"
          @close="quality = false"
        />
        <div id="source-tabpanel" role="tabpanel" :aria-labelledby="`source-tab-${sourceMode}`">
          <template v-if="sourceMode === 'channels'">
            <AnalyticsGrid
              :rows="channelRows"
              :columns="channelColumns"
              :initial-sort="viewsSort"
              :row-fill="rowViews"
              label="channels"
              :empty-text="channelEmpty"
            >
              <template #leading><SourceTools @filter="forwardFilter" @quality="quality = true" /></template>
              <template #actions="{ search, sort }">
                <CardHelp title="Traffic sources" :text="sourceScope" />
                <ViewDataButton @click="expanded = { report: sourceMode, search, sort }" />
              </template>
              <template #cell-channel="{ row }">
                <span class="acquisition-value">{{ channelName(row.channel) }}</span>
                <RowActions
                  kind="channel"
                  :value="row.channel"
                  :label="channelName(row.channel)"
                  :filters="filterState"
                  @filter="forwardFilter"
                />
              </template>
            </AnalyticsGrid>
          </template>

          <template v-else-if="sourceMode === 'referrers'">
            <AnalyticsGrid
              :rows="data.referrers"
              :columns="referrerColumns"
              :initial-sort="viewsSort"
              :row-fill="rowViews"
              label="referrers"
              :empty-text="referrerEmpty"
            >
              <template #leading><SourceTools @filter="forwardFilter" @quality="quality = true" /></template>
              <template #actions="{ search, sort }">
                <CardHelp title="Traffic sources" :text="sourceScope" />
                <ViewDataButton @click="expanded = { report: sourceMode, search, sort }" />
              </template>
              <template #cell-name="{ row }">
                <span class="acquisition-value">{{ row.name }}</span>
                <RowActions
                  kind="referrer"
                  :value="row.name"
                  :channel="row.channel"
                  :label="row.name"
                  :filters="filterState"
                  @filter="forwardFilter"
                />
              </template>
              <template #cell-channel="{ row }">{{ channelName(row.channel) }}</template>
            </AnalyticsGrid>
          </template>

          <template v-else>
            <AnalyticsGrid
              :rows="data.campaigns"
              :columns="campaignColumns"
              :initial-sort="viewsSort"
              :row-fill="rowViews"
              label="campaigns"
              :empty-text="campaignEmpty"
            >
              <template v-for="tag in tags" :key="tag" #[`cell-${tag}`]="{ row }">
                <button
                  class="tag"
                  v-if="row[tag]"
                  type="button"
                  :aria-label="'Filter UTM ' + tag + ' by ' + row[tag]"
                  @click="forwardFilter({ ['utm_' + tag]: row[tag] })"
                >
                  {{ row[tag] }}
                </button>
                <span v-else>—</span>
              </template>
              <template #empty>
                <p class="campaign-empty">
                  Add tracking tags to links you share, for example
                  <code>?utm_source=newsletter&amp;utm_medium=email&amp;utm_campaign=weekly-update</code>. Visits from
                  those links will appear here.
                </p>
              </template>
              <template #leading><SourceTools campaigns @filter="forwardFilter" @quality="quality = true" /></template>
              <template #actions="{ search, sort }">
                <CardHelp title="Traffic sources" :text="sourceScope" />
                <ViewDataButton @click="expanded = { report: sourceMode, search, sort }" />
              </template>
            </AnalyticsGrid>
          </template>
        </div>
      </section>
    </div>
    <GridDataDialog
      v-if="expanded?.report === 'pages'"
      :title="pageMode === 'entry' ? 'Entry pages' : 'All pages'"
      :file-name="pageMode + '-pages-' + data.period"
      :rows="pageRows"
      :columns="pageColumns"
      :scope="pageScope"
      :empty="pageEmpty"
      :sort="expanded.sort"
      :search="expanded.search"
      @close="expanded = null"
    />
    <GridDataDialog
      v-else-if="expanded?.report === 'channels'"
      title="Traffic sources · Channels"
      :file-name="'channels-' + data.period"
      :rows="channelRows"
      :columns="channelColumns"
      :scope="sourceScope"
      :empty="channelEmpty"
      :sort="expanded.sort"
      :search="expanded.search"
      @close="expanded = null"
    />
    <GridDataDialog
      v-else-if="expanded?.report === 'referrers'"
      title="Traffic sources · Websites &amp; apps"
      :file-name="'referrers-' + data.period"
      :rows="data.referrers"
      :columns="referrerColumns"
      :scope="sourceScope"
      :empty="referrerEmpty"
      :sort="expanded.sort"
      :search="expanded.search"
      @close="expanded = null"
    />
    <GridDataDialog
      v-else-if="expanded?.report === 'campaigns'"
      title="Traffic sources · Campaigns"
      :file-name="'campaigns-' + data.period"
      :rows="data.campaigns"
      :columns="campaignColumns"
      :scope="sourceScope"
      :empty="campaignEmpty"
      :sort="expanded.sort"
      :search="expanded.search"
      @close="expanded = null"
    />
  </section>
</template>

<style scoped>
.acquisition-section {
  display: grid;
  gap: 0.55rem;
  min-width: 0;
}

.acquisition-layout {
  display: grid;
  gap: 12px;
  min-width: 0;
}

.acquisition-card {
  min-width: 0;
  display: grid;
  align-content: start;
  gap: 0.65rem;
}

#source-tabpanel :deep(.analytics-grid-tools) {
  justify-content: flex-start;
}
#source-tabpanel :deep(.analytics-grid-search) {
  flex: 1 0 8rem;
  max-width: 14rem;
}
#source-tabpanel :deep(.quality-tools) {
  margin-right: auto;
}
.tag {
  text-align: left;
  color: var(--accent);
  cursor: pointer;
  overflow-wrap: anywhere;
}
.tag:hover {
  text-decoration: underline;
}
.acquisition-list-heading {
  flex-wrap: wrap;
  container-type: inline-size;
  display: flex;
  align-items: center;
  gap: 6px 12px;
  min-width: 0;
}

.acquisition-list-heading .tabs {
  flex: none;
}

.referrer-label-short {
  display: none;
}

.acquisition-value {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  color: var(--ink);
  font-size: 0.81rem;
  font-weight: 550;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  white-space: normal;
}

.campaign-empty {
  margin: 0;
  padding: 0.75rem;
  border: 1px dashed var(--line-strong);
  border-radius: 5px;
  background: color-mix(in srgb, var(--canvas) 70%, var(--panel));
  color: var(--muted);
  font-size: 0.79rem;
  line-height: 1.5;
}

.campaign-empty code {
  padding: 0.08rem 0.2rem;
  border-radius: 3px;
  background: var(--accent-wash);
  color: var(--ink);
  font-family: var(--mono);
  font-size: 0.7rem;
  overflow-wrap: anywhere;
}

@media (min-width: 1024px) {
  .acquisition-layout {
    grid-template-columns: minmax(0, 2fr) minmax(280px, 1fr);
  }
}

@media (max-width: 640px) {
  .acquisition-card {
    gap: 0.55rem;
  }
}

@media (max-width: 345px) {
  .acquisition-card {
    padding-inline: 8px;
  }

  .acquisition-list-heading {
    column-gap: 6px;
  }

  .acquisition-list-heading .section-title {
    gap: 4px;
  }
}

@container (width < 420px) {
  .tab {
    padding-inline: 4px;
    font-size: 12px;
  }

  .referrer-label {
    display: none;
  }

  .referrer-label-short {
    display: inline;
  }
}

@container (width < 350px) {
  .section-title {
    gap: 4px;
    font-size: 12px;
  }

  .tab {
    padding-inline: 2px;
    font-size: 11px;
  }
}
</style>
