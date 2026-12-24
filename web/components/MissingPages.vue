<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { UnlinkIcon } from '@lucide/vue';
import type { Breakdown } from '../../src/types';
import { BREAKDOWN_FILTER_KEYS, queryString } from '../dashboard-data';
import type { GridColumn } from './data-grid';
import ReaderCard from './ReaderCard.vue';
import Tip from './Tip.vue';

type MissingPage = Breakdown['missing'][number];

const props = defineProps<{ data: Breakdown }>();
const number = new Intl.NumberFormat('en-US');
const total = computed(() => props.data.missing_hits);
const route = useRoute();
// The report leaves missing pages out while a filter is on, so zero would be wrong.
const filtered = computed(() => BREAKDOWN_FILTER_KEYS.some((key) => queryString(route.query, key)));

const columns: GridColumn<MissingPage>[] = [
  { id: 'path', label: 'Missing page', value: (row) => row.path, width: '1fr' },
  { id: 'source', label: 'Linked from', value: linkedFrom, width: '1fr' },
  { id: 'hits', label: 'Hits', value: (row) => row.hits, align: 'end', width: '6rem' },
];

function linkedFrom(row: MissingPage): string {
  return row.source ?? 'Unknown';
}
</script>

<template>
  <ReaderCard
    id="missing-pages"
    title="Missing pages"
    :icon="UnlinkIcon"
    :headline="filtered ? '—' : number.format(total)"
    :caption="total === 1 ? 'visit to a page that does not exist' : 'visits to pages that do not exist'"
    help="Addresses that showed your 404 page, with the website or the page of yours that linked there. Unknown means the browser named no page. These visits are not page views, and they are hidden while a filter is on."
    :rows="data.missing"
    :columns="columns"
    sort="hits"
    :period="data.period"
    empty="No missing pages in this period."
  >
    <template #head>
      <div class="line headings"><span>Missing page</span><span>Linked from</span><span>Hits</span></div>
    </template>
    <template #default="{ row }">
      <div class="line">
        <Tip :text="row.path"><span class="path">{{ row.path }}</span></Tip>
        <Tip :text="linkedFrom(row)"><span class="path source">{{ linkedFrom(row) }}</span></Tip>
        <strong>{{ number.format(row.hits) }}</strong>
      </div>
    </template>
    <template #empty>
      <template v-if="filtered">Filters do not work on missing pages. Clear all filters to see them.</template>
      <template v-else>
        No missing pages in this period. Pagepulse counts them only when your 404 page has its own script tag.
        <a href="https://pagepulse.risanb.com/docs/tracking/#missing-pages" target="_blank" rel="noopener noreferrer"
          >How to find missing pages</a
        >
      </template>
    </template>
  </ReaderCard>
</template>

<style scoped>
a {
  color: var(--accent);
  text-decoration: underline;
}
.line {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) 4rem;
  align-items: center;
  gap: 8px;
  min-height: 34px;
  font-size: 12px;
}
.headings {
  min-height: 23px;
  border-bottom: 1px solid var(--line);
  color: var(--muted);
  font-size: 11px;
  font-weight: 550;
}
.path {
  overflow: hidden;
  font-weight: 510;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.source {
  color: var(--muted);
  font-weight: 450;
}
.line > :last-child {
  text-align: right;
}
.line strong {
  font-weight: 630;
}
</style>
