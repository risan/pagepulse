<script setup lang="ts">
import { ArrowDownTrayIcon, XMarkIcon } from '@heroicons/vue/24/outline';
import { computed, onMounted, ref, watch } from 'vue';
import { csvText } from '../chart-logic';

const props = defineProps<{
  open: boolean;
  title: string;
  fileName: string;
  headers: string[];
  rows: Array<Array<string | number | null>>;
}>();

const emit = defineEmits<{
  close: [];
}>();

const dialog = ref<HTMLDialogElement | null>(null);
const titleId = computed(() => {
  const suffix = props.fileName.toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
  return `chart-dialog-title-${suffix || 'data'}`;
});

function syncDialog(open: boolean): void {
  const element = dialog.value;
  if (!element) {
    return;
  }

  if (open && !element.open) {
    element.showModal();
  } else if (!open && element.open) {
    element.close();
  }
}

function closeDialog(): void {
  dialog.value?.close();
}

function onClose(): void {
  emit('close');
}

function safeFileName(): string {
  const base = props.fileName
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return `${base || 'chart-data'}.csv`;
}

function downloadCsv(): void {
  const csv = csvText([props.headers, ...props.rows]);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeFileName();
  link.hidden = true;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

watch(() => props.open, syncDialog);
onMounted(() => syncDialog(props.open));
</script>

<template>
  <dialog ref="dialog" class="chart-data-dialog" :aria-labelledby="titleId" @close="onClose" @click.self="closeDialog">
    <div class="chart-data-heading">
      <div>
        <h2 :id="titleId" class="chart-data-title">{{ title }}</h2>
        <p class="chart-data-count">{{ rows.length.toLocaleString('en-US') }} rows</p>
      </div>
      <button type="button" class="chart-data-icon-button" aria-label="Close data table" @click="closeDialog">
        <XMarkIcon class="size-[18px]" aria-hidden="true" />
      </button>
    </div>

    <div class="chart-data-table-wrap">
      <table class="chart-data-table">
        <caption class="sr-only">
          {{ title }}
          data
        </caption>
        <thead>
          <tr>
            <th v-for="header in headers" :key="header" scope="col" class="chart-data-table-header">
              {{ header }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, rowIndex) in rows" :key="rowIndex">
            <td v-for="(cell, cellIndex) in row" :key="cellIndex" class="chart-data-table-cell">
              {{ cell ?? '—' }}
            </td>
          </tr>
          <tr v-if="rows.length === 0">
            <td :colspan="Math.max(headers.length, 1)" class="chart-data-empty">No data for this period.</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="chart-data-footer">
      <button type="button" class="chart-data-button" @click="downloadCsv">
        <ArrowDownTrayIcon class="size-4 shrink-0" aria-hidden="true" />
        Download CSV
      </button>
      <button type="button" class="chart-data-button chart-data-button-primary" @click="closeDialog">Done</button>
    </div>
  </dialog>
</template>

<style scoped>
.chart-data-dialog {
  --chart-accent: var(--accent);

  width: min(94vw, 72rem);
  max-height: 88vh;
  margin: auto;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--panel);
  color: var(--ink);
  box-shadow: 0 24px 60px rgb(23 32 51 / 22%);
}

.chart-data-dialog:not([open]) {
  display: none;
}

.chart-data-dialog[open] {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
}

.chart-data-dialog::backdrop {
  background: rgb(23 32 51 / 45%);
}

.chart-data-heading {
  background: var(--canvas);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.8rem 1rem;
  border-bottom: 1px solid var(--line);
}

.chart-data-title {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 650;
  letter-spacing: -0.015em;
}

.chart-data-count {
  margin: 0.2rem 0 0;
  color: var(--muted);
  font-size: 0.75rem;
}

.chart-data-icon-button {
  display: inline-flex;
  width: 2rem;
  height: 2rem;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
}

.chart-data-icon-button:hover {
  border-color: var(--line);
  background: #f6f8fb;
  color: var(--chart-accent);
}

.chart-data-table-wrap {
  max-height: calc(88vh - 8rem);
  overflow: auto;
  padding: 0.5rem 1rem;
}

.chart-data-table {
  width: 100%;
  min-width: max-content;
  border-collapse: collapse;
  text-align: left;
  font-size: 0.8rem;
}

.chart-data-table thead {
  position: sticky;
  z-index: 1;
  top: 0;
  background: #f6f8fb;
  color: var(--muted);
  font-size: 0.68rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.chart-data-table-header,
.chart-data-table-cell {
  padding: 0.55rem 0.7rem;
  border-bottom: 1px solid var(--line);
}

.chart-data-table-header {
  font-weight: 600;
}

.chart-data-table-cell {
  color: var(--ink);
}

.chart-data-table tbody tr:nth-child(even) {
  background: #f8fafc;
}

.chart-data-empty {
  padding: 2rem 0.75rem;
  color: var(--muted);
  text-align: center;
}

.chart-data-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 0.5rem;
  padding: 0.65rem 1rem;
  border-top: 1px solid var(--line);
  background: #f8fafc;
}

.chart-data-button {
  display: inline-flex;
  min-height: 2rem;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  padding: 0.4rem 0.65rem;
  border: 1px solid var(--line-strong);
  border-radius: 6px;
  background: #fff;
  color: var(--ink);
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
}

.chart-data-button:hover {
  border-color: var(--chart-accent);
  color: var(--chart-accent);
}

.chart-data-button-primary {
  border-color: var(--chart-accent);
  background: var(--chart-accent);
  color: #fff;
}

.chart-data-button-primary:hover {
  border-color: var(--accent-dark);
  background: var(--accent-dark);
  color: #fff;
}

.chart-data-icon-button:focus-visible,
.chart-data-button:focus-visible {
  outline: 2px solid var(--chart-accent);
  outline-offset: 2px;
}
</style>
