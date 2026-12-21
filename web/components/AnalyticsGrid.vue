<script setup lang="ts" generic="TData extends RowData">
import {
  columnFilteringFeature,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  globalFilteringFeature,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
} from '@tanstack/vue-table';
import type { ColumnDef, FilterFn, RowData } from '@tanstack/vue-table';
import { computed, ref, watch } from 'vue';
import {
  ChevronDownIcon,
  ChevronUpDownIcon,
  ChevronUpIcon,
  MagnifyingGlassIcon,
  XMarkIcon,
} from '@heroicons/vue/24/outline';
import { displayCellValue, fuzzyMatches, type GridColumn, type GridSort } from './data-grid';
import GridPager from './GridPager.vue';

const props = withDefaults(
  defineProps<{
    rows: TData[];
    columns: GridColumn<TData>[];
    label: string;
    emptyText: string;
    initialSort?: GridSort[];
    pageSize?: number;
    rowFill?: (row: TData) => number;
  }>(),
  {
    initialSort: () => [],
    pageSize: 10,
  },
);

interface GridColumnMeta {
  align?: 'start' | 'end';
  width?: string;
  label?: string;
}

const tableFeaturesConfig = tableFeatures({
  columnMeta: {} as GridColumnMeta,
  columnFilteringFeature,
  globalFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
});

const columns = computed<ColumnDef<typeof tableFeaturesConfig, TData>[]>(() =>
  props.columns.map((column) => ({
    id: column.id,
    header: column.label,
    accessorFn: (row) => column.value(row) ?? undefined,
    enableSorting: column.sortable !== false,
    sortDescFirst: true,
    sortUndefined: 'last',
    meta: { align: column.align, width: column.width, label: column.label },
  })),
);

const gridColumns = computed(() =>
  props.columns
    .map((column, index) => column.width ?? (index === 0 ? 'minmax(12rem, 1.8fr)' : 'minmax(5rem, 0.8fr)'))
    .join(' '),
);

const fuzzyFilter: FilterFn<typeof tableFeaturesConfig, TData> = (row, _columnId, rawQuery) => {
  const searchableValues = props.columns
    .filter((column) => column.sortable !== false || column.searchValue)
    .map((column) => column.searchValue?.(row.original) ?? column.value(row.original));

  return fuzzyMatches(searchableValues, String(rawQuery ?? ''));
};

const table = useTable({
  features: tableFeaturesConfig,
  columns,
  data: computed(() => props.rows),
  globalFilterFn: fuzzyFilter,
  initialState: {
    globalFilter: '',
    sorting: props.initialSort,
    pagination: { pageIndex: 0, pageSize: props.pageSize },
  },
});

const search = ref('');
const pageIndex = computed(() => table.atoms.pagination.get().pageIndex);
const currentPageSize = computed(() => table.atoms.pagination.get().pageSize);
const filteredCount = computed(() => table.getPrePaginatedRowModel().rows.length);
const visibleRows = computed(() => table.getRowModel().rows);
const visibleColumns = computed(() => table.getAllLeafColumns());
const sortableColumns = computed(() => props.columns.filter((column) => column.sortable !== false));
const firstColumnId = computed(() => props.columns[0]?.id ?? '');
const maxRowFill = computed(() => {
  if (!props.rowFill) {
    return 0;
  }

  return props.rows.reduce((maximum, row) => {
    const value = props.rowFill?.(row) ?? 0;
    return Number.isFinite(value) ? Math.max(maximum, value) : maximum;
  }, 0);
});
const activeSort = computed(() => table.atoms.sorting.get()[0]);
const activeSortId = computed(() => activeSort.value?.id ?? sortableColumns.value[0]?.id ?? '');
const activeSortDesc = computed(() => activeSort.value?.desc ?? true);

watch(
  () => props.rows,
  () => table.firstPage(),
);

function updateSearch(value: string): void {
  search.value = value;
  table.setGlobalFilter(value);
  table.firstPage();
}

function rowFillPercent(row: TData): number {
  if (!props.rowFill || maxRowFill.value <= 0) {
    return 0;
  }

  const value = props.rowFill(row);
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }

  return Math.min(100, (value / maxRowFill.value) * 100);
}

function sortIcon(columnId: string): typeof ChevronUpIcon | typeof ChevronDownIcon | typeof ChevronUpDownIcon {
  const column = table.getColumn(columnId);
  const direction = column?.getIsSorted();
  if (direction === 'asc') {
    return ChevronUpIcon;
  }

  if (direction === 'desc') {
    return ChevronDownIcon;
  }

  return ChevronUpDownIcon;
}

function setPageIndex(nextPageIndex: number): void {
  table.setPageIndex(nextPageIndex);
}

function setPageSize(nextPageSize: number): void {
  table.setPageSize(nextPageSize);
}

function toggleSort(columnId: string): void {
  const column = table.getColumn(columnId);
  if (!column) {
    return;
  }

  const direction = column.getIsSorted();
  column.toggleSorting(direction === 'asc' ? true : direction === 'desc' ? false : undefined);
}

function updateMobileSort(event: Event): void {
  const target = event.currentTarget;
  if (!(target instanceof HTMLSelectElement) || !target.value) {
    return;
  }

  const current = activeSort.value;
  table.setSorting([{ id: target.value, desc: current?.id === target.value ? current.desc : true }]);
}

function toggleMobileSortDirection(): void {
  if (!activeSortId.value) {
    return;
  }

  const direction = activeSort.value?.id === activeSortId.value ? activeSort.value.desc : true;
  table.setSorting([{ id: activeSortId.value, desc: !direction }]);
}
</script>

<template>
  <div class="analytics-grid">
    <div class="analytics-grid-tools">
      <label class="analytics-grid-search">
        <MagnifyingGlassIcon class="size-4 shrink-0" aria-hidden="true" />
        <span class="sr-only">Search {{ label }}</span>
        <input
          :value="search"
          type="search"
          autocomplete="off"
          :placeholder="`Search ${label.toLowerCase()}`"
          @input="updateSearch(($event.currentTarget as HTMLInputElement).value)"
        />
        <button
          v-if="search"
          type="button"
          class="analytics-grid-clear"
          :aria-label="`Clear ${label.toLowerCase()} search`"
          @click="updateSearch('')"
        >
          <XMarkIcon class="size-3.5" aria-hidden="true" />
        </button>
      </label>
      <div class="analytics-grid-mobile-sort">
        <label class="analytics-grid-mobile-sort-select">
          <span>Sort by</span>
          <select :value="activeSortId" :aria-label="`Sort ${label} by`" @change="updateMobileSort">
            <option v-for="column in sortableColumns" :key="column.id" :value="column.id">
              {{ column.label }}
            </option>
          </select>
        </label>
        <button
          class="analytics-grid-page-button"
          type="button"
          :aria-label="`Sort ${label} ${activeSortDesc ? 'ascending' : 'descending'}`"
          @click="toggleMobileSortDirection"
        >
          <component :is="activeSortDesc ? ChevronDownIcon : ChevronUpIcon" class="size-3.5" aria-hidden="true" />
          {{ activeSortDesc ? 'Descending' : 'Ascending' }}
        </button>
      </div>
    </div>

    <div class="analytics-grid-table" role="table" :aria-label="label">
      <div class="analytics-grid-head" role="rowgroup">
        <div class="analytics-grid-row analytics-grid-header" role="row" :style="{ '--grid-columns': gridColumns }">
          <div
            v-for="column in visibleColumns"
            :key="column.id"
            class="analytics-grid-cell"
            :class="{ 'is-numeric': column.columnDef.meta?.align === 'end' }"
            role="columnheader"
            :aria-sort="
              column.getIsSorted() === 'asc' ? 'ascending' : column.getIsSorted() === 'desc' ? 'descending' : 'none'
            "
          >
            <button
              v-if="column.getCanSort()"
              type="button"
              class="analytics-grid-sort"
              :aria-label="`Sort by ${column.columnDef.meta?.label}`"
              @click="toggleSort(column.id)"
            >
              <span>{{ column.columnDef.meta?.label }}</span>
              <component :is="sortIcon(column.id)" class="size-3.5" aria-hidden="true" />
            </button>
            <span v-else>{{ column.columnDef.meta?.label }}</span>
          </div>
        </div>
      </div>

      <div class="analytics-grid-body" role="rowgroup">
        <div
          v-for="row in visibleRows"
          :key="row.id"
          class="analytics-grid-row"
          role="row"
          :style="{ '--grid-columns': gridColumns }"
        >
          <div
            v-for="cell in row.getAllCells()"
            :key="cell.id"
            class="analytics-grid-cell"
            :class="{
              'is-numeric': cell.column.columnDef.meta?.align === 'end',
              'analytics-grid-first-cell': cell.column.id === firstColumnId,
              'has-row-fill': cell.column.id === firstColumnId && rowFill,
            }"
            role="cell"
            :data-label="cell.column.columnDef.meta?.label"
            :style="
              cell.column.id === firstColumnId && rowFill
                ? { '--row-fill': `${rowFillPercent(row.original)}%` }
                : undefined
            "
          >
            <slot :name="`cell-${cell.column.id}`" :row="row.original" :value="cell.getValue()">
              {{ displayCellValue(cell.getValue()) }}
            </slot>
          </div>
        </div>
        <div v-if="visibleRows.length === 0" class="analytics-grid-row analytics-grid-empty-row" role="row">
          <div class="analytics-grid-empty" role="cell" :aria-colspan="visibleColumns.length" aria-live="polite">
            {{ search ? `No ${label.toLowerCase()} match “${search}”.` : emptyText }}
          </div>
        </div>
      </div>
    </div>

    <GridPager
      :total="filteredCount"
      :page-index="pageIndex"
      :page-size="currentPageSize"
      :label="label"
      @update:page-index="setPageIndex"
      @update:page-size="setPageSize"
    />
  </div>
</template>

<style scoped>
.analytics-grid {
  display: grid;
  gap: 0.55rem;
  min-width: 0;
}

.analytics-grid-tools {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  color: var(--muted);
  font-size: 0.75rem;
}

.analytics-grid-mobile-sort {
  display: none;
}

.analytics-grid-search {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  width: min(100%, 14rem);
  min-height: 1.9rem;
  padding: 0 0.45rem;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--panel);
  color: var(--muted);
}

.analytics-grid-search:focus-within {
  border-color: var(--blue);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--blue) 12%, transparent);
}

.analytics-grid-search input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  color: var(--ink);
  background: transparent;
  font: inherit;
  font-size: 0.8rem;
}

.analytics-grid-clear,
.analytics-grid-page-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  padding: 0.2rem 0.35rem;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  cursor: pointer;
}

.analytics-grid-clear:hover,
.analytics-grid-page-button:hover:not(:disabled) {
  background: var(--blue-wash);
  color: var(--ink);
}

.analytics-grid-table {
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: 6px;
  overflow: hidden;
}

.analytics-grid-head {
  background: color-mix(in srgb, var(--canvas) 64%, var(--panel));
  border-bottom: 1px solid var(--line);
}

.analytics-grid-row {
  display: grid;
  grid-template-columns: var(--grid-columns, repeat(var(--grid-column-count, 1), minmax(0, 1fr)));
  gap: 0.45rem;
  align-items: center;
  padding: 0.48rem 0.6rem;
  border-bottom: 1px solid color-mix(in srgb, var(--line) 70%, transparent);
}

.analytics-grid-row:last-child {
  border-bottom: 0;
}

.analytics-grid-header {
  padding-block: 0.4rem;
  border-bottom: 0;
}

.analytics-grid-cell {
  min-width: 0;
  color: var(--ink);
  font-size: 0.82rem;
  overflow-wrap: anywhere;
}

.analytics-grid-first-cell {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 1.8rem;
  border-radius: 4px;
}

.analytics-grid-first-cell.has-row-fill {
  background: linear-gradient(
    90deg,
    var(--blue-wash) 0,
    var(--blue-wash) var(--row-fill),
    transparent var(--row-fill),
    transparent 100%
  );
}

.analytics-grid-first-cell :deep(.row-actions) {
  position: absolute;
  top: 50%;
  right: 0.15rem;
  z-index: 1;
  padding: 1px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--panel);
  box-shadow: 0 1px 2px color-mix(in srgb, var(--ink) 10%, transparent);
  transform: translateY(-50%);
}

.analytics-grid-first-cell:has(:deep(.row-actions[data-active='true'])) :deep(.acquisition-value) {
  padding-right: 4rem;
}

.analytics-grid-header .analytics-grid-cell {
  color: var(--muted);
  font-size: 0.69rem;
  font-weight: 650;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.analytics-grid-cell.is-numeric {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.analytics-grid-sort {
  display: inline-flex;
  align-items: center;
  justify-content: flex-start;
  gap: 0.2rem;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: inherit;
  font: inherit;
  cursor: pointer;
}

.analytics-grid-header .analytics-grid-cell.is-numeric .analytics-grid-sort {
  flex-direction: row-reverse;
  justify-content: flex-start;
  text-align: right;
}

.analytics-grid-sort:focus-visible,
.analytics-grid-page-button:focus-visible,
.analytics-grid-clear:focus-visible {
  outline: 2px solid var(--blue);
  outline-offset: 2px;
}

.analytics-grid-empty {
  padding: 1.25rem 0.75rem;
  color: var(--muted);
  font-size: 0.85rem;
  text-align: center;
}

.analytics-grid-empty-row {
  display: block;
  padding: 0;
  border-bottom: 0;
}

@media (max-width: 760px) {
  .analytics-grid-head {
    display: none;
  }

  .analytics-grid-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem 0.8rem;
    padding: 0.65rem;
  }

  .analytics-grid-cell {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.15rem;
    text-align: left;
  }

  .analytics-grid-cell::before {
    content: attr(data-label);
    color: var(--muted);
    font-size: 0.69rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    text-transform: uppercase;
  }

  .analytics-grid-body .analytics-grid-first-cell {
    grid-column: 1 / -1;
    flex-direction: row;
    align-items: center;
    gap: 0.4rem;
  }

  .analytics-grid-row .analytics-grid-cell.is-numeric {
    text-align: left;
  }

  .analytics-grid-tools {
    align-items: flex-start;
    flex-direction: column;
  }

  .analytics-grid-mobile-sort {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }

  .analytics-grid-mobile-sort-select {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }

  .analytics-grid-mobile-sort select {
    max-width: 10rem;
    padding: 0.25rem 0.35rem;
    border: 1px solid var(--line);
    border-radius: 4px;
    background: var(--panel);
    color: var(--ink);
    font: inherit;
    font-size: 0.73rem;
  }
}

@media (max-width: 480px) {
  .analytics-grid-tools {
    flex-wrap: wrap;
  }

  .analytics-grid-search {
    width: min(100%, 13rem);
  }
}

@media (hover: hover) and (pointer: fine) {
  .analytics-grid-row:hover :deep(.row-actions),
  .analytics-grid-row:focus-within :deep(.row-actions) {
    opacity: 1;
  }

  .analytics-grid-row:hover :deep(.acquisition-value),
  .analytics-grid-row:focus-within :deep(.acquisition-value) {
    padding-right: 4rem;
  }
}

@media (hover: none), (pointer: coarse) {
  .analytics-grid-first-cell :deep(.acquisition-value) {
    padding-right: 4rem;
  }
}
</style>
