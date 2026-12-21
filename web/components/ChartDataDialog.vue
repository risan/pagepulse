<script setup lang="ts">
import { Download, X } from 'lucide-vue-next';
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
  <dialog
    ref="dialog"
    class="m-auto max-h-[88vh] w-[min(94vw,72rem)] rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/40"
    :aria-labelledby="titleId"
    @close="onClose"
    @click.self="closeDialog"
  >
    <div class="flex items-start justify-between gap-6 border-b border-slate-200 px-5 py-4 sm:px-6">
      <div>
        <h2 :id="titleId" class="text-base font-semibold tracking-tight text-slate-900">{{ title }}</h2>
        <p class="mt-1 text-sm text-slate-500">{{ rows.length.toLocaleString('en-US') }} rows</p>
      </div>
      <button
        type="button"
        class="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        aria-label="Close data table"
        @click="closeDialog"
      >
        <X :size="17" aria-hidden="true" />
      </button>
    </div>

    <div class="max-h-[calc(88vh-9rem)] overflow-auto px-5 py-4 sm:px-6">
      <table class="w-full min-w-max border-collapse text-left text-sm">
        <caption class="sr-only">
          {{ title }}
          data
        </caption>
        <thead class="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th
              v-for="header in headers"
              :key="header"
              scope="col"
              class="border-b border-slate-200 px-3 py-2.5 font-medium"
            >
              {{ header }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, rowIndex) in rows" :key="rowIndex" class="even:bg-slate-50/70">
            <td
              v-for="(cell, cellIndex) in row"
              :key="cellIndex"
              class="border-b border-slate-100 px-3 py-2.5 text-slate-700"
            >
              {{ cell ?? '—' }}
            </td>
          </tr>
          <tr v-if="rows.length === 0">
            <td :colspan="Math.max(headers.length, 1)" class="px-3 py-8 text-center text-slate-500">
              No data for this period.
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div
      class="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50/70 px-5 py-3 sm:px-6"
    >
      <button
        type="button"
        class="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        @click="downloadCsv"
      >
        <Download :size="15" aria-hidden="true" />
        Download CSV
      </button>
      <button type="button" class="btn btn-primary min-h-9 px-4" @click="closeDialog">Done</button>
    </div>
  </dialog>
</template>
