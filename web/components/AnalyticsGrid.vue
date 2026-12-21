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
import { ChevronDown, ChevronUp, ChevronsUpDown, Search, X } from 'lucide-vue-next';
import { displayCellValue, fuzzyMatches, type GridColumn, type GridSort } from './data-grid';

const props = withDefaults(
  defineProps<{
    rows: TData[];
    columns: GridColumn<TData>[];
    label: string;
    emptyText: string;
    initialSort?: GridSort[];
    pageSize?: number;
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

function updatePageSize(event: Event): void {
  const target = event.currentTarget;
  if (target instanceof HTMLSelectElement) {
    table.setPageSize(Number(target.value));
  }
}

function sortIcon(columnId: string): typeof ChevronUp | typeof ChevronDown | typeof ChevronsUpDown {
  const column = table.getColumn(columnId);
  const direction = column?.getIsSorted();
  if (direction === 'asc') {
    return ChevronUp;
  }

  if (direction === 'desc') {
    return ChevronDown;
  }

  return ChevronsUpDown;
}

function rangeStart(): number {
  return filteredCount.value === 0 ? 0 : pageIndex.value * currentPageSize.value + 1;
}

function rangeEnd(): number {
  return Math.min((pageIndex.value + 1) * currentPageSize.value, filteredCount.value);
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
        <Search :size="16" aria-hidden="true" />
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
          <X :size="14" aria-hidden="true" />
        </button>
      </label>
      <span class="analytics-grid-total" aria-live="polite">
        {{ filteredCount }} {{ filteredCount === 1 ? label.replace(/s$/, '') : label }}
      </span>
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
          <component :is="activeSortDesc ? ChevronDown : ChevronUp" :size="14" aria-hidden="true" />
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
              <component :is="sortIcon(column.id)" :size="14" aria-hidden="true" />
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
            :class="{ 'is-numeric': cell.column.columnDef.meta?.align === 'end' }"
            role="cell"
            :data-label="cell.column.columnDef.meta?.label"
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

    <div class="analytics-grid-pagination">
      <span class="analytics-grid-range">{{ rangeStart() }}–{{ rangeEnd() }} of {{ filteredCount }}</span>
      <label class="analytics-grid-page-size">
        <span>Rows</span>
        <select :value="currentPageSize" @change="updatePageSize">
          <option :value="10">10</option>
          <option :value="25">25</option>
          <option :value="50">50</option>
        </select>
      </label>
      <div class="analytics-grid-page-controls">
        <button
          type="button"
          class="analytics-grid-page-button"
          :disabled="!table.getCanPreviousPage()"
          :aria-label="`Previous ${label} page`"
          @click="table.previousPage()"
        >
          Previous
        </button>
        <span aria-live="polite">{{ pageIndex + 1 }} / {{ Math.max(1, table.getPageCount()) }}</span>
        <button
          type="button"
          class="analytics-grid-page-button"
          :disabled="!table.getCanNextPage()"
          :aria-label="`Next ${label} page`"
          @click="table.nextPage()"
        >
          Next
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.analytics-grid {
  display: grid;
  gap: 0.75rem;
  min-width: 0;
}

.analytics-grid-tools,
.analytics-grid-pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  color: #64748b;
  font-size: 0.82rem;
}

.analytics-grid-mobile-sort {
  display: none;
}

.analytics-grid-search {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  width: min(100%, 22rem);
  min-height: 2.25rem;
  padding: 0 0.55rem;
  border: 1px solid #dbe3ec;
  border-radius: 0.55rem;
  background: #fff;
  color: #64748b;
}

.analytics-grid-search:focus-within {
  border-color: #2563eb;
  box-shadow: 0 0 0 3px rgb(37 99 235 / 12%);
}

.analytics-grid-search input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  color: #0f172a;
  background: transparent;
  font: inherit;
  font-size: 0.86rem;
}

.analytics-grid-clear,
.analytics-grid-page-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  padding: 0.25rem 0.45rem;
  border: 0;
  border-radius: 0.4rem;
  background: transparent;
  color: #475569;
  font: inherit;
  cursor: pointer;
}

.analytics-grid-clear:hover,
.analytics-grid-page-button:hover:not(:disabled) {
  background: #f1f5f9;
  color: #1e293b;
}

.analytics-grid-table {
  min-width: 0;
  border: 1px solid #e2e8f0;
  border-radius: 0.65rem;
  overflow: hidden;
}

.analytics-grid-head {
  background: #f8fafc;
  border-bottom: 1px solid #e2e8f0;
}

.analytics-grid-row {
  display: grid;
  grid-template-columns: var(--grid-columns, repeat(var(--grid-column-count, 1), minmax(0, 1fr)));
  gap: 0.55rem;
  align-items: center;
  padding: 0.7rem 0.85rem;
  border-bottom: 1px solid #edf1f5;
}

.analytics-grid-row:last-child {
  border-bottom: 0;
}

.analytics-grid-header {
  padding-block: 0.55rem;
  border-bottom: 0;
}

.analytics-grid-cell {
  min-width: 0;
  color: #334155;
  font-size: 0.94rem;
  overflow-wrap: anywhere;
}

.analytics-grid-header .analytics-grid-cell {
  color: #64748b;
  font-size: 0.86rem;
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
  gap: 0.35rem;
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
  outline: 2px solid #2563eb;
  outline-offset: 2px;
}

.analytics-grid-empty {
  padding: 1.5rem 1rem;
  color: #64748b;
  font-size: 0.85rem;
  text-align: center;
}

.analytics-grid-empty-row {
  display: block;
  padding: 0;
  border-bottom: 0;
}

.analytics-grid-page-size {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.analytics-grid-page-size select {
  padding: 0.3rem 0.4rem;
  border: 1px solid #dbe3ec;
  border-radius: 0.4rem;
  background: #fff;
  color: #334155;
  font: inherit;
}

.analytics-grid-page-controls {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-variant-numeric: tabular-nums;
}

.analytics-grid-page-button {
  border: 1px solid #dbe3ec;
  background: #fff;
}

.analytics-grid-page-button:disabled {
  opacity: 0.42;
  cursor: default;
}

@media (max-width: 760px) {
  .analytics-grid-head {
    display: none;
  }

  .analytics-grid-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.65rem 1rem;
    padding: 0.85rem;
  }

  .analytics-grid-cell {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.25rem;
    text-align: left;
  }

  .analytics-grid-cell::before {
    content: attr(data-label);
    color: #64748b;
    font-size: 0.86rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    text-transform: uppercase;
  }

  .analytics-grid-body .analytics-grid-cell:first-child {
    grid-column: 1 / -1;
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
    padding: 0.3rem 0.4rem;
    border: 1px solid #dbe3ec;
    border-radius: 0.4rem;
    background: #fff;
    color: #334155;
    font: inherit;
  }
}

@media (max-width: 480px) {
  .analytics-grid-pagination {
    flex-wrap: wrap;
  }

  .analytics-grid-page-controls {
    margin-left: auto;
  }
}
</style>
