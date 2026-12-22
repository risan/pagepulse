<script setup lang="ts">
import { computed } from 'vue';
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from '@lucide/vue';
import {
  SelectContent,
  SelectItem,
  SelectItemText,
  SelectPortal,
  SelectRoot,
  SelectTrigger,
  SelectValue,
  SelectViewport,
} from 'reka-ui';

const props = defineProps<{
  total: number;
  pageIndex: number;
  pageSize: number;
  label: string;
  fixedSize?: boolean;
}>();

const emit = defineEmits<{
  'update:pageIndex': [pageIndex: number];
  'update:pageSize': [pageSize: number];
}>();

const pageCount = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)));
const rangeStart = computed(() => (props.total === 0 ? 0 : props.pageIndex * props.pageSize + 1));
const rangeEnd = computed(() => Math.min((props.pageIndex + 1) * props.pageSize, props.total));
const canGoBack = computed(() => props.pageIndex > 0);
const canGoForward = computed(() => props.pageIndex + 1 < pageCount.value);

function updatePageSize(value: string | undefined): void {
  const nextPageSize = Number(value);
  if (!Number.isSafeInteger(nextPageSize) || nextPageSize <= 0 || nextPageSize === props.pageSize) {
    return;
  }

  emit('update:pageSize', nextPageSize);
  emit('update:pageIndex', 0);
}

function previousPage(): void {
  if (canGoBack.value) {
    emit('update:pageIndex', props.pageIndex - 1);
  }
}

function nextPage(): void {
  if (canGoForward.value) {
    emit('update:pageIndex', props.pageIndex + 1);
  }
}
</script>

<template>
  <div v-if="total > (fixedSize ? pageSize : 10)" class="grid-pager">
    <span class="grid-pager-range" aria-live="polite" aria-atomic="true">
      {{ rangeStart }}–{{ rangeEnd }} of {{ total }}
    </span>

    <div class="grid-pager-controls">
      <SelectRoot v-if="!fixedSize" :model-value="String(pageSize)" @update:model-value="updatePageSize">
        <SelectTrigger class="grid-pager-size-trigger" :aria-label="`Rows per page for ${label}`">
          <SelectValue />
          <ChevronDownIcon class="size-3.5 shrink-0" aria-hidden="true" />
        </SelectTrigger>
        <SelectPortal>
          <SelectContent class="grid-pager-size-content" position="popper" :side-offset="5" align="end">
            <SelectViewport>
              <SelectItem v-for="size in [10, 20, 50]" :key="size" :value="String(size)" class="grid-pager-size-item">
                <SelectItemText>{{ size }} rows</SelectItemText>
              </SelectItem>
            </SelectViewport>
          </SelectContent>
        </SelectPortal>
      </SelectRoot>

      <button
        class="grid-pager-button"
        type="button"
        :disabled="!canGoBack"
        :aria-label="`Previous ${label} page`"
        @click="previousPage"
      >
        <ChevronLeftIcon class="size-4" aria-hidden="true" />
      </button>
      <button
        class="grid-pager-button"
        type="button"
        :disabled="!canGoForward"
        :aria-label="`Next ${label} page`"
        @click="nextPage"
      >
        <ChevronRightIcon class="size-4" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.grid-pager {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  min-width: 0;
  color: var(--muted);
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
}

.grid-pager-range {
  white-space: nowrap;
}

.grid-pager-controls {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.grid-pager-size-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.35rem;
  min-width: 4rem;
  height: 1.9rem;
  padding: 0 0.45rem;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--panel);
  color: var(--ink);
  font: inherit;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}

.grid-pager-size-trigger:hover,
.grid-pager-size-trigger[data-state='open'] {
  border-color: var(--line-strong);
  background: var(--panel);
}

:global(.grid-pager-size-content) {
  z-index: 60;
  min-width: 5.5rem;
  overflow: hidden;
  padding: 4px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--panel);
  box-shadow: var(--shadow);
}

.grid-pager-size-item {
  display: flex;
  align-items: center;
  min-height: 1.9rem;
  padding: 0 0.45rem;
  border-radius: 4px;
  color: var(--ink);
  font-size: 0.75rem;
  cursor: pointer;
  outline: none;
}

.grid-pager-size-item[data-highlighted] {
  background: var(--accent-wash);
}

.grid-pager-size-item[data-state='checked'] {
  color: var(--accent);
  font-weight: 600;
}

.grid-pager-button {
  display: inline-grid;
  width: 1.9rem;
  height: 1.9rem;
  place-items: center;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--panel);
  color: var(--ink);
  cursor: pointer;
}

.grid-pager-button:hover:not(:disabled) {
  border-color: var(--line-strong);
  background: var(--accent-wash);
  color: var(--accent);
}

.grid-pager-button:disabled {
  color: var(--subtle);
  cursor: default;
  opacity: 0.55;
}

@media (max-width: 420px) {
  .grid-pager {
    gap: 0.4rem;
  }

  .grid-pager-controls {
    gap: 0.25rem;
  }
}
</style>
