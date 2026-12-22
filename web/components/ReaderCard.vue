<script setup lang="ts" generic="T extends object">
import { computed, ref, watch, type Component } from 'vue';
import { InfoIcon } from '@lucide/vue';
import AnalyticsGrid from './AnalyticsGrid.vue';
import ChartDataDialog from './ChartDataDialog.vue';
import GridPager from './GridPager.vue';
import Tip from './Tip.vue';
import ViewDataButton from './ViewDataButton.vue';
import type { GridColumn } from './data-grid';

const props = defineProps<{
  id: string;
  title: string;
  icon: Component;
  help: string;
  headline: string;
  caption: string;
  rows: T[];
  columns: GridColumn<T>[];
  sort: string;
  empty: string;
  period: string;
}>();

const pageSize = 5;
const page = ref(0);
const expanded = ref(false);
const visible = computed(() => props.rows.slice(page.value * pageSize, (page.value + 1) * pageSize));
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
function formatRate(value: unknown) {
  return typeof value === 'number' ? percent.format(value) : '—';
}

const csvRows = computed(() =>
  props.rows.map((row) =>
    props.columns.map((column) => {
      const value = column.value(row);
      return column.id === 'rate' ? formatRate(value) : (value ?? null);
    }),
  ),
);

watch(
  () => props.rows,
  () => {
    page.value = 0;
  },
);
</script>

<template>
  <section class="panel reader-card" :aria-labelledby="id">
    <header>
      <h2 class="section-title" :id="id"><component :is="icon" aria-hidden="true" />{{ title }}</h2>
      <Tip :text="help">
        <button type="button" class="help" :aria-label="'About ' + title">
          <InfoIcon :size="14" aria-hidden="true" />
        </button>
      </Tip>
      <div class="expand">
        <ViewDataButton @click="expanded = true" />
      </div>
    </header>
    <p class="headline"><strong>{{ headline }}</strong> {{ caption }}</p>
    <template v-if="rows.length">
      <slot name="head" />
      <ol :start="page * pageSize + 1">
        <li v-for="(row, index) in visible" :key="index">
          <slot :row="row" />
        </li>
      </ol>
      <GridPager
        fixed-size
        :total="rows.length"
        :label="title"
        :page-index="page"
        :page-size="pageSize"
        @update:page-index="page = $event"
      />
    </template>
    <p v-else class="empty">{{ empty }}</p>

    <ChartDataDialog
      v-if="expanded"
      open
      :title="title"
      :file-name="id + '-' + period"
      :headers="columns.map((column) => column.label)"
      :rows="csvRows"
      @close="expanded = false"
    >
      <AnalyticsGrid
        :rows="rows"
        :columns="columns"
        :label="title"
        :scope="help"
        :empty-text="empty"
        :initial-sort="[{ id: sort, desc: true }]"
        fixed-page-size
      >
        <template #cell-rate="{ value }"><strong>{{ formatRate(value) }}</strong></template>
      </AnalyticsGrid>
    </ChartDataDialog>
  </section>
</template>

<style scoped>
.reader-card {
  display: flex;
  flex-direction: column;
  container-type: inline-size;
  font-variant-numeric: tabular-nums;
}
header,
.help,
.headline {
  display: flex;
  align-items: center;
}
.help {
  justify-content: center;
  width: 26px;
  height: 26px;
  color: var(--muted);
  cursor: help;
}
.expand {
  margin-left: auto;
}
.headline {
  gap: 8px;
  margin: 5px 0 12px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.35;
}
.headline strong {
  color: var(--ink);
  font-size: 22px;
  font-weight: 620;
  letter-spacing: -0.035em;
}
ol {
  list-style: none;
  margin: 0 0 auto;
  padding: 0;
}
.empty {
  margin: auto;
  padding: 20px;
  max-width: 38ch;
  color: var(--muted);
  font-size: 12px;
  text-align: center;
}
.reader-card > :deep(.grid-pager) {
  margin-top: 10px;
}
@media (max-width: 760px) {
  :deep(.analytics-grid-first-cell::before) {
    flex-shrink: 0;
  }
}
</style>
