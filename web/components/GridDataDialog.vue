<script setup lang="ts" generic="T extends object">
import { computed, shallowRef } from 'vue';
import AnalyticsGrid from './AnalyticsGrid.vue';
import ChartDataDialog from './ChartDataDialog.vue';
import { gridCsvRows, type GridColumn, type GridSort } from './data-grid';

const props = defineProps<{
  title: string;
  fileName: string;
  rows: T[];
  columns: GridColumn<T>[];
  sort: GridSort;
  search?: string;
  scope: string;
  empty: string;
}>();
defineEmits<{ close: [] }>();

const grid = shallowRef<{ resultRows: T[] }>();
const csvRows = computed(() => gridCsvRows(grid.value?.resultRows ?? props.rows, props.columns));
</script>

<template>
  <ChartDataDialog
    open
    :title="title"
    :file-name="fileName"
    :headers="columns.map((column) => column.label)"
    :rows="csvRows"
    @close="$emit('close')"
  >
    <AnalyticsGrid
      ref="grid"
      :rows="rows"
      :columns="columns"
      :label="title"
      :scope="scope"
      :empty-text="empty"
      :initial-sort="[sort]"
      :initial-search="search"
      fixed-page-size
    />
  </ChartDataDialog>
</template>
