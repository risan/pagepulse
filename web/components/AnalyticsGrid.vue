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
import { ArrowDownIcon, ArrowUpIcon, SearchIcon, XIcon } from '@lucide/vue';
import { displayCellValue, fuzzyMatches, type GridColumn, type GridSort } from './data-grid';
import ViewChange from './ViewChange.vue';
import GridPager from './GridPager.vue';

const props = withDefaults(
  defineProps<{
    rows: TData[];
    columns: GridColumn<TData>[];
    label: string;
    emptyText: string;
    initialSort?: GridSort[];
    initialSearch?: string;
    scope?: string;
    pageSize?: number;
    fixedPageSize?: boolean;
    rowFill?: (row: TData) => number;
  }>(),
  {
    initialSort: () => [],
    initialSearch: '',
    pageSize: 10,
  },
);

interface GridColumnMeta {
  labelOnPhone?: boolean;
  changeHint?: GridColumn<TData>['changeHint'];
  format?: GridColumn<TData>['format'];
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
    meta: {
      labelOnPhone: column.labelOnPhone,
      changeHint: column.changeHint,
      format: column.format,
      align: column.align,
      width: column.width,
      label: column.label,
    },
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
    globalFilter: props.initialSearch,
    sorting: props.initialSort,
    pagination: { pageIndex: 0, pageSize: props.pageSize },
  },
});

const search = ref(props.initialSearch);
const searchInput = ref<HTMLInputElement>();
const pageIndex = computed(() => table.atoms.pagination.get().pageIndex);
const currentPageSize = computed(() => table.atoms.pagination.get().pageSize);
const filteredCount = computed(() => table.getPrePaginatedRowModel().rows.length);
// Exports follow the active search and sort across every page.
const resultRows = computed(() => table.getPrePaginatedRowModel().rows.map((row) => row.original));
defineExpose({ resultRows });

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

function clearSearch() {
  updateSearch('');
  searchInput.value?.focus();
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
    <div class="analytics-grid-tools" :class="{ 'has-actions': $slots.actions }">
      <slot name="leading" />
      <p v-if="scope">{{ scope }}</p>
      <div class="analytics-grid-search">
        <label>
          <SearchIcon class="size-4 shrink-0" aria-hidden="true" />
          <span class="sr-only">Search {{ label }}</span>
          <input
            ref="searchInput"
            :value="search"
            type="search"
            autocomplete="off"
            :placeholder="`Search ${label.toLowerCase()}`"
            @input="updateSearch(($event.currentTarget as HTMLInputElement).value)"
          />
        </label>
        <button
          v-if="search"
          type="button"
          class="search-clear"
          :aria-label="`Clear ${label.toLowerCase()} search`"
          @mousedown.prevent
          @click="clearSearch"
        >
          <XIcon :size="17" aria-hidden="true" />
        </button>
      </div>
      <slot name="actions" :search="search" :sort="activeSort" />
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
          :aria-label="`${activeSortDesc ? 'Descending' : 'Ascending'}. Change the order of ${label}`"
          @click="toggleMobileSortDirection"
        >
          <component :is="activeSortDesc ? ArrowDownIcon : ArrowUpIcon" class="size-3.5" aria-hidden="true" />
          {{ activeSortDesc ? 'Descending' : 'Ascending' }}
        </button>
      </div>
    </div>

    <div class="analytics-grid-table" :data-columns="visibleColumns.length" role="table" :aria-label="label">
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
              <component
                v-if="column.getIsSorted()"
                :is="column.getIsSorted() === 'asc' ? ArrowUpIcon : ArrowDownIcon"
                class="size-3.5"
                aria-hidden="true"
              />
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
              'has-phone-label': cell.column.columnDef.meta?.labelOnPhone,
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
              <ViewChange
                v-if="cell.column.columnDef.meta?.changeHint"
                :value="cell.getValue()"
                :hint="cell.column.columnDef.meta.changeHint(row.original)"
                :text="(cell.column.columnDef.meta.format ?? displayCellValue)(cell.getValue())"
              />
              <template v-else>{{
                (cell.column.columnDef.meta?.format ?? displayCellValue)(cell.getValue())
              }}</template>
            </slot>
          </div>
        </div>
        <div v-if="visibleRows.length === 0" class="analytics-grid-row analytics-grid-empty-row" role="row">
          <div class="analytics-grid-empty" role="cell" :aria-colspan="visibleColumns.length" aria-live="polite">
            <template v-if="search">No {{ label.toLowerCase() }} match “{{ search }}”.</template>
            <slot v-else name="empty">{{ emptyText }}</slot>
          </div>
        </div>
      </div>
    </div>

    <GridPager
      :total="filteredCount"
      :fixed-size="fixedPageSize"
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
  container-type: inline-size;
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
  border-color: var(--accent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 12%, transparent);
}

.analytics-grid-search label {
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  gap: 0.4rem;
}

.analytics-grid-search .search-clear {
  margin-right: -4px;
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

.analytics-grid-page-button:hover:not(:disabled) {
  background: var(--accent-wash);
  color: var(--ink);
}

.analytics-grid-table {
  min-width: 0;
}
.analytics-grid-head {
  background: #edf0f4;
  border-bottom: 1px solid var(--line);
}
.analytics-grid-search {
  flex-shrink: 0;
  width: min(40%, 14rem);
}
.analytics-grid-sort svg {
  color: var(--accent);
  flex: none;
}
.analytics-grid-cell[data-label='Views'],
.analytics-grid-cell[data-label='Completion'],
.analytics-grid-cell[data-label='Exit rate'] {
  font-weight: 650;
}
.analytics-grid-row {
  display: grid;
  grid-template-columns: var(--grid-columns, repeat(var(--grid-column-count, 1), minmax(0, 1fr)));
  gap: 0.45rem;
  align-items: center;
  padding: 0.48rem 10px;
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
  padding-bottom: 6px;
}
.analytics-grid-first-cell.has-row-fill::after {
  content: '';
  position: absolute;
  left: 0;
  bottom: 0;
  height: 3px;
  border-radius: 3px;
  width: 100%;
  background: linear-gradient(to right, var(--bar) var(--row-fill), var(--track) var(--row-fill));
}
.analytics-grid-first-cell :deep(.row-actions) {
  margin-left: auto;
}
.analytics-grid-header .analytics-grid-cell {
  color: var(--ink);
  font-size: 0.8rem;
  font-weight: 650;
  letter-spacing: 0.02em;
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
  justify-content: flex-end;
  text-align: right;
}

.analytics-grid-sort:focus-visible,
.analytics-grid-page-button:focus-visible {
  outline: 2px solid var(--accent);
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

@media (min-width: 761px) {
  .analytics-grid-table:is([data-columns='8'], [data-columns='10']) {
    overflow-x: auto;
  }
  @container (width < 545px) {
    [data-columns='6'] .analytics-grid-row {
      gap: 4px;
      grid-template-columns: minmax(0, 1fr) 46px 60px var(--share-width, 38px) 51px 49px;
    }
    [data-columns='5'] .analytics-grid-row {
      grid-template-columns: 1fr 1fr 1fr 46px 60px;
    }
    [data-columns='4'] .analytics-grid-row {
      grid-template-columns: 1.5fr 1fr 46px 60px;
    }
    .analytics-grid-header .analytics-grid-cell {
      font-size: 10px;
      letter-spacing: normal;
    }

    .analytics-grid-body .analytics-grid-first-cell {
      flex-wrap: wrap;
    }
    .analytics-grid-body .analytics-grid-first-cell :deep(.acquisition-value) {
      flex-basis: 65px;
    }
  }
  @container (width < 370px) {
    [data-columns='6'] .analytics-grid-row {
      grid-template-columns: repeat(5, minmax(0, 1fr));
      row-gap: 6px;
    }
    [data-columns='6'] .analytics-grid-row > :first-child {
      grid-column: 1/-1;
    }
    [data-columns='5'] .analytics-grid-row {
      grid-template-columns: 1fr 1fr 1.25fr 44px 53px;
    }
  }
}
@media (pointer: coarse) {
  .analytics-grid {
    --share-width: 44px;
    --buttons-width: 100px;
  }

  .analytics-grid-body .analytics-grid-row {
    min-height: 48px;
  }
}
@media (max-width: 760px) {
  .analytics-grid-head {
    display: none;
  }

  .analytics-grid-row {
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 0.5rem 0.8rem;
    padding: 0.65rem;
  }

  .analytics-grid-cell {
    display: flex;
    grid-column: span 3;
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
  }

  .analytics-grid-body .analytics-grid-first-cell:not(.has-phone-label)::before {
    display: none;
  }

  .analytics-grid-first-cell::before {
    flex-shrink: 0;
  }

  .analytics-grid-body .analytics-grid-first-cell {
    grid-column: 1 / -1;
    flex-direction: row;
    align-items: center;
    gap: 0.4rem;
  }

  .analytics-grid-row .analytics-grid-cell.is-numeric {
    grid-column: span 2;
    text-align: left;
  }

  .analytics-grid-tools {
    align-items: flex-start;
    flex-direction: column;
  }

  .analytics-grid-search {
    width: 100%;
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

@container (max-width: 480px) {
  .analytics-grid-tools {
    flex-wrap: wrap;
  }

  .analytics-grid-search {
    width: 100%;
  }
}

.analytics-grid-tools.has-actions {
  flex-flow: row wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}

.has-actions .analytics-grid-search {
  margin-left: auto;
  width: min(14rem, 100% - var(--buttons-width, 66px));
}

.has-actions .analytics-grid-mobile-sort {
  flex-basis: 100%;
}

@container (width < 430px) {
  .has-actions p {
    display: none;
  }
}

@media (hover: hover) and (pointer: fine) {
  .analytics-grid-row:hover :deep(.row-actions),
  .analytics-grid-row:focus-within :deep(.row-actions) {
    opacity: 1;
  }
}
</style>
