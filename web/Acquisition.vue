<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { FilesIcon, WaypointsIcon } from '@lucide/vue';
import type { Breakdown, PageBreakdown } from '../src/types';
import { CHANNEL_LABELS } from '../src/utils';
import { canShowLikes as likesAvailable } from './chart-logic';
import { formatDuration, formatPercent } from './format';
import { pickFilters } from './saved-filters';
import SourceQuality from './components/SourceQuality.vue';
import SourceTools from './components/SourceTools.vue';
import GridDataDialog from './components/GridDataDialog.vue';
import ViewDataButton from './components/ViewDataButton.vue';
import CardHelp from './components/CardHelp.vue';
import AnalyticsGrid from './components/AnalyticsGrid.vue';
import RowActions from './components/RowActions.vue';
import TabList from './components/TabList.vue';
import type { GridColumn, GridSort } from './components/data-grid';
import { viewsChangeColumn } from './components/views-change';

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

const pageTabs: { key: PageMode; label: string }[] = [
  { key: 'all', label: 'All pages' },
  { key: 'entry', label: 'Entry pages' },
];
const sourceTabs: { key: SourceMode; label: string; short?: string }[] = [
  { key: 'channels', label: 'Channels' },
  { key: 'referrers', label: 'Websites & apps', short: 'Referrers' },
  { key: 'campaigns', label: 'Campaigns' },
];

const filterState = computed(() => ({ ...pickFilters(route.query), page: props.data.page }));

const pageRows = computed(() => (pageMode.value === 'all' ? props.data.pages : props.data.entry_pages));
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

const changeColumn = viewsChangeColumn(() => props.data);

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
      value: (row) => row.visitors,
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
      value: (row) => row.avg_engaged_seconds,
      align: 'end',
      width: '4.6rem',
    },
    {
      id: 'scroll',
      format: formatPercent,
      label: 'Scroll',
      value: (row) => row.avg_scroll_depth,
      align: 'end',
      width: '4.6rem',
    },
  );

  if (pageMode.value === 'all' && canShowLikes.value) {
    columns.push({
      id: 'likes',
      label: 'Likes',
      value: (row) => row.likes,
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
    value: (row) => CHANNEL_LABELS[row.channel],
    searchValue: (row) => `${CHANNEL_LABELS[row.channel]} ${row.channel}`,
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
    format: formatPercent,
    label: 'Share',
    value: (row) => shareValue(row.views, props.data.summary.external_views),
    align: 'end',
    width: '4.5rem',
  },
  {
    id: 'visitors',
    label: 'Visitors',
    value: (row) => row.visitors,
    align: 'end',
    width: '4.5rem',
  },
  {
    id: 'time',
    format: formatDuration,
    label: 'Time',
    value: (row) => row.avg_engaged_seconds,
    align: 'end',
    width: '4.6rem',
  },
];

const referrerColumns: GridColumn<ReferrerRow>[] = [
  {
    id: 'name',
    label: 'Website or app',
    value: (row) => row.name,
    searchValue: (row) => `${row.name} ${CHANNEL_LABELS[row.channel]} ${row.channel}`,
    width: 'minmax(8.5rem, 1.5fr)',
  },
  {
    id: 'channel',
    label: 'Channel',
    value: (row) => CHANNEL_LABELS[row.channel],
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
    labelOnPhone: true,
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

function shareValue(part: number, whole: number): number {
  return whole > 0 ? (part / whole) * 100 : 0;
}

function campaignSearchValue(row: CampaignRow): string {
  return [row.source, row.medium, row.campaign].filter(Boolean).join(' ');
}

function forwardFilter(patch: Record<string, string | null>): void {
  emit('filter', patch);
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
          <TabList id="page-tab" v-model="pageMode" panel="page-tabpanel" label="Page list" :tabs="pageTabs" />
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
          <TabList
            id="source-tab"
            v-model="sourceMode"
            panel="source-tabpanel"
            label="Source list"
            :tabs="sourceTabs"
          />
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
                <span class="acquisition-value">{{ CHANNEL_LABELS[row.channel] }}</span>
                <RowActions
                  kind="channel"
                  :value="row.channel"
                  :label="CHANNEL_LABELS[row.channel]"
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
              <template #cell-channel="{ row }">{{ CHANNEL_LABELS[row.channel] }}</template>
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

@container (width < 350px) {
  .section-title {
    gap: 4px;
    font-size: 12px;
  }
}
</style>
