<script setup lang="ts">
import { computed, ref, watch, type Component } from 'vue';
import CardHelp from './CardHelp.vue';
import GridPager from './GridPager.vue';
import RowActions from './RowActions.vue';

export type AudienceFilterKind = 'country' | 'city' | 'device' | 'browser' | 'os';

export interface AudienceRow {
  key: string;
  value: string;
  name: string;
  detail?: string;
  flagSource?: string;
  icon?: Component;
  brandIcon?: string;
  views: number;
}

const props = defineProps<{
  title: string;
  kind: AudienceFilterKind;
  icon: Component;
  rows: AudienceRow[];
  totalViews: number;
  filters: Record<string, string | null>;
  emptyText: string;
}>();

const emit = defineEmits<{
  preview: [code: string];
  previewEnd: [code: string];
  filter: [patch: Record<string, string | null>];
}>();

const numberFormatter = new Intl.NumberFormat('en-US');
const pageIndex = ref(0);
const pageSize = ref(10);

const headingId = computed(() => `audience-grid-${props.kind}-heading`);
const order = ref('most');
const orderedRows = computed(() =>
  [...props.rows].sort((left, right) => {
    const byName = left.name.localeCompare(right.name) || left.key.localeCompare(right.key);
    if (order.value === 'az' || order.value === 'za') {
      return order.value === 'az' ? byName : -byName;
    }

    const byViews = right.views - left.views;
    return (order.value === 'most' ? byViews : -byViews) || byName;
  }),
);
const rowKeys = computed(() => orderedRows.value.map((row) => row.key).join('\u0000'));
const maximumViews = computed(() => Math.max(0, ...orderedRows.value.map((row) => row.views)));
const visibleRows = computed(() => {
  const start = pageIndex.value * pageSize.value;

  return orderedRows.value.slice(start, start + pageSize.value);
});
const pageOffset = computed(() => pageIndex.value * pageSize.value);

watch([rowKeys, order], () => {
  pageIndex.value = 0;
});

function handleRowFocus(event: FocusEvent, key: string) {
  if (
    event.currentTarget instanceof Element &&
    event.relatedTarget instanceof Node &&
    event.currentTarget.contains(event.relatedTarget)
  ) {
    return;
  }

  if (event.type === 'focusin') {
    emit('preview', key);
  } else {
    emit('previewEnd', key);
  }
}

function leaveRow(event: PointerEvent, key: string) {
  if (event.pointerType !== 'touch') {
    emit('previewEnd', key);
  }
}

function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

function formatPercent(value: number): string {
  if (props.totalViews <= 0) {
    return '0%';
  }

  const percentage = Math.round((Math.max(0, value) / props.totalViews) * 100);

  if (value > 0 && percentage === 0) {
    return '<1%';
  }

  return `${percentage}%`;
}

function rowWidth(value: number): string {
  if (maximumViews.value <= 0 || value <= 0) {
    return '0%';
  }

  return `${Math.max(1, Math.round((value / maximumViews.value) * 100))}%`;
}

function rowRank(index: number): string {
  return String(pageOffset.value + index + 1).padStart(2, '0');
}
</script>

<template>
  <section class="panel audience-card" :aria-labelledby="headingId">
    <header class="audience-card-heading card-heading">
      <h2 :id="headingId" class="section-title">
        <component :is="icon" aria-hidden="true" />
        {{ title }}
      </h2>
      <CardHelp
        :title="title"
        text="Sort by views or name. Percentages show the share of all views in this report. Use the row controls to include or exclude a result."
      />
      <select v-if="rows.length > 1" v-model="order" :aria-label="'Sort ' + title" class="audience-sort">
        <option value="most">Views ↓</option>
        <option value="least">Views ↑</option>
        <option value="az">A–Z</option>
        <option value="za">Z–A</option>
      </select>
    </header>

    <div v-if="orderedRows.length" class="audience-table-wrap">
      <table class="audience-table">
        <caption class="sr-only">
          {{ title }}
          by page views
        </caption>
        <colgroup>
          <col />
          <col class="audience-column-count" />
          <col class="audience-column-percent" />
          <col class="audience-column-actions" />
        </colgroup>
        <thead class="sr-only">
          <tr>
            <th scope="col">Rank and name</th>
            <th scope="col">Page views</th>
            <th scope="col">Share of views</th>
            <th scope="col">Filter actions</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(row, index) in visibleRows"
            :key="row.key"
            class="audience-table-row"
            @pointerenter="emit('preview', row.value)"
            @focusin="handleRowFocus($event, row.value)"
            @pointerleave="leaveRow($event, row.value)"
            @focusout="handleRowFocus($event, row.value)"
            :style="{ '--row-width': rowWidth(row.views) }"
          >
            <th scope="row" class="audience-row-name-cell">
              <div class="audience-row-name-content">
                <span class="audience-row-rank" aria-hidden="true">{{ rowRank(index) }}</span>
                <img
                  v-if="row.flagSource"
                  class="audience-row-flag"
                  :src="row.flagSource"
                  alt=""
                  width="20"
                  height="14"
                  loading="lazy"
                  decoding="async"
                  aria-hidden="true"
                />
                <img
                  alt=""
                  v-else-if="row.brandIcon"
                  :src="row.brandIcon"
                  class="h-4 w-4 audience-row-icon"
                  aria-hidden="true"
                />
                <component :is="row.icon" v-else-if="row.icon" class="h-4 w-4 audience-row-icon" aria-hidden="true" />
                <span class="audience-row-copy">
                  <span class="audience-row-label">{{ row.name }}</span>
                  <span v-if="row.detail" class="audience-row-detail">{{ row.detail }}</span>
                </span>
              </div>
            </th>
            <td class="audience-row-count">{{ formatNumber(row.views) }}</td>
            <td class="audience-row-percent">{{ formatPercent(row.views) }}</td>
            <td class="audience-row-actions">
              <RowActions :kind="kind" :value="row.value" :filters="filters" @filter="emit('filter', $event)" />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="audience-empty" role="status">{{ emptyText }}</p>

    <GridPager
      class="audience-pager"
      v-if="orderedRows.length"
      :total="orderedRows.length"
      v-model:page-index="pageIndex"
      v-model:page-size="pageSize"
      label="rows"
    />
  </section>
</template>

<style scoped>
.audience-card {
  min-width: 0;
  padding: 14px;
  border-radius: 6px;
}

.audience-card-heading {
  margin-bottom: 8px;
  flex-wrap: wrap;
}

.audience-sort {
  margin-left: auto;
  padding: 4px;
  font-size: 12px;
  color: var(--muted);
  background: var(--panel);
  cursor: pointer;
  border-radius: 5px;
}
.audience-sort:hover {
  background: var(--canvas);
}

.audience-pager {
  margin-top: 12px;
}
.audience-table-wrap {
  min-width: 0;
}

.audience-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0 2px;
  table-layout: fixed;
}

.audience-table-row {
  background: linear-gradient(to right, var(--bar) var(--row-width), var(--track) var(--row-width)) no-repeat bottom
    right / calc(100% - 26px) 3px;
}
.audience-table-row:hover,
.audience-table-row:focus-within {
  background-color: var(--canvas);
}

.audience-table-row:hover :deep(.row-actions),
.audience-table-row:focus-within :deep(.row-actions) {
  opacity: 1;
}

.audience-table-row > th,
.audience-table-row > td {
  height: 39px;
  padding: 4px 2px 7px;
  vertical-align: middle;
}

.audience-row-name-cell {
  position: relative;
  min-width: 0;
  overflow: hidden;
  padding-left: 4px !important;
  border-radius: 4px 0 0 4px;
  color: var(--ink);
  font-size: 12px;
  font-weight: 400;
  text-align: left;
}

.audience-table-row:hover .audience-row-name-cell,
.audience-table-row:focus-within .audience-row-name-cell {
  padding-right: 62px !important;
}

.audience-column-count {
  width: 44px;
}

.audience-column-percent {
  width: 34px;
}

.audience-column-actions {
  width: 0;
}

.audience-row-name-content {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.audience-row-rank {
  width: 16px;
  flex: 0 0 16px;
  color: var(--subtle);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.audience-row-flag {
  width: 20px;
  height: 14px;
  flex: 0 0 20px;
  object-fit: cover;
  border: 1px solid var(--line);
  border-radius: 2px;
}

.audience-row-icon {
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
  object-fit: contain;
  color: var(--muted);
}

.audience-row-copy {
  display: grid;
  min-width: 0;
  line-height: 1.15;
}

.audience-row-label,
.audience-row-detail {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.audience-row-label {
  color: var(--ink);
}

.audience-row-detail {
  margin-top: 2px;
  color: var(--muted);
  font-size: 10px;
}

.audience-row-count,
.audience-row-percent {
  width: 44px;
  color: var(--ink);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}

.audience-row-percent {
  width: 34px;
  color: var(--muted);
}

.audience-row-actions {
  position: relative;
  width: 0;
  padding: 0 !important;
  border-radius: 0 4px 4px 0;
  text-align: right;
}

.audience-row-actions :deep(.row-actions) {
  position: absolute;
  top: 50%;
  right: 78px;
  transform: translateY(-50%);
}

.audience-empty {
  display: grid;
  min-height: 110px;
  place-items: center;
  color: var(--muted);
  font-size: 12px;
  text-align: center;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (hover: none), (pointer: coarse) {
  .audience-row-name-cell {
    padding-right: 62px !important;
  }
}

@media (prefers-reduced-motion: reduce) {
  .audience-table-row {
    transition: none;
  }
}
</style>
