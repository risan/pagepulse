<script setup lang="ts">
import { computed } from 'vue';
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui';
import { RouteIcon } from '@lucide/vue';
import type { Breakdown } from '../src/types';
import AnalyticsGrid from './components/AnalyticsGrid.vue';
import type { GridColumn } from './components/data-grid';

const props = defineProps<{ data: Breakdown }>();
const tabs = {
  reading: 'Reading completion',
  journeys: 'Journeys',
  exits: 'Exit pages',
  outbound: 'Outbound clicks',
};
const number = new Intl.NumberFormat('en-US');
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
const pages = computed(() => props.data.pages.filter((page) => page.views > 0));
const visitorCoverage = computed(
  () =>
    `Daily visitor counts cover ${number.format(props.data.visitor_views)} of ${number.format(props.data.summary.views)} views.`,
);

const readingColumns: GridColumn<Breakdown['pages'][number]>[] = [
  { id: 'path', label: 'Page', value: (row) => row.path },
  { id: 'views', label: 'Views', value: (row) => row.views, align: 'end', width: '5rem' },
  { id: 'measured', label: 'Measured', value: (row) => row.reading_views, align: 'end', width: '7rem' },
  { id: 'completed', label: 'Completed', value: (row) => row.completed_reads, align: 'end', width: '7rem' },
  {
    id: 'rate',
    label: 'Completion',
    align: 'end',
    width: '7rem',
    value: (row) => (row.reading_views ? row.completed_reads / row.reading_views : null),
  },
];
const journeyColumns: GridColumn<Breakdown['journeys'][number]>[] = [
  { id: 'path', label: 'From page', value: (row) => row.path, width: '1fr' },
  { id: 'next', label: 'Next page', value: (row) => row.next_path, width: '1fr' },
  { id: 'transitions', label: 'Transitions', value: (row) => row.transitions, align: 'end', width: '7rem' },
];
const exitColumns: GridColumn<Breakdown['exits'][number]>[] = [
  { id: 'path', label: 'Last page', value: (row) => row.path },
  { id: 'exits', label: 'Estimated exits', value: (row) => row.exits, align: 'end', width: '10rem' },
];
const outboundColumns: GridColumn<Breakdown['outbound'][number]>[] = [
  { id: 'destination', label: 'Destination', value: (row) => row.destination, width: '1fr' },
  { id: 'slug', label: 'From page (slug)', value: (row) => row.slug, width: '1fr' },
  { id: 'clicks', label: 'Clicks', value: (row) => row.clicks, align: 'end', width: '6rem' },
];
</script>

<template>
  <section class="panel" aria-labelledby="reader-heading">
    <TabsRoot default-value="reading">
      <header class="reader-header">
        <h2 class="section-title" id="reader-heading"><RouteIcon aria-hidden="true" /> Reader behavior</h2>
        <TabsList class="tabs" aria-label="Reader reports">
          <TabsTrigger v-for="(label, key) in tabs" :key="key" class="tab" :value="key">{{ label }}</TabsTrigger>
        </TabsList>
      </header>

      <TabsContent value="reading">
        <AnalyticsGrid
          :rows="pages"
          :columns="readingColumns"
          :initial-sort="[{ id: 'views', desc: true }]"
          label="reading completion"
          scope="Top pages by views. Estimated completion means reaching 90% depth with at least 10 seconds visible. Only views with both measurements count toward the rate."
          empty-text="No page views in this period."
        >
          <template #cell-rate="{ value }">
            <strong v-if="typeof value === 'number'">{{ percent.format(value) }}</strong>
            <span v-else>—</span>
          </template>
        </AnalyticsGrid>
      </TabsContent>
      <TabsContent value="journeys">
        <AnalyticsGrid
          :rows="data.journeys"
          :columns="journeyColumns"
          :initial-sort="[{ id: 'transitions', desc: true }]"
          label="journeys"
          :scope="`Estimated next pages within 30 minutes, excluding reloads. Filters apply to the starting view. ${visitorCoverage}`"
          empty-text="No transitions between different pages were observed in this period."
        />
      </TabsContent>
      <TabsContent value="exits">
        <AnalyticsGrid
          :rows="data.exits"
          :columns="exitColumns"
          :initial-sort="[{ id: 'exits', desc: true }]"
          label="exit pages"
          :scope="`No further page view for 30 minutes. Only full observation windows within a UTC day count. ${visitorCoverage}`"
          empty-text="No estimated exits yet. Recent views need a full 30 minutes of follow-up."
        />
      </TabsContent>
      <TabsContent value="outbound">
        <AnalyticsGrid
          :rows="data.outbound"
          :columns="outboundColumns"
          :initial-sort="[{ id: 'clicks', desc: true }]"
          label="outbound clicks"
          scope="External destinations by page. GitHub links include the repository. Other links show only the hostname."
          empty-text="No outbound clicks recorded. This report starts when the updated script runs."
        />
      </TabsContent>
    </TabsRoot>
  </section>
</template>

<style scoped>
.reader-header {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
}
@media (max-width: 760px) {
  :deep(.analytics-grid-first-cell::before) {
    flex-shrink: 0;
  }
}

@media (max-width: 520px) {
  .tabs {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    width: 100%;
  }
  .tab {
    padding-inline: 2px;
    font-size: 12px;
  }
}
</style>
