<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue';
import { ArrowRightIcon } from '@lucide/vue';
import { useRoute } from 'vue-router';
import type { BucketDetails } from '../../src/types';
import { buildBreakdownUrl } from '../dashboard-data';
import { api } from '../api';
import ReportDialog from './ReportDialog.vue';

const props = defineProps<{
  asOf: string;
  bucket: string;
  title: string;
  offset: number;
  previous?: { label: string; views: number };
}>();
defineEmits<{ close: []; page: [slug: string] }>();
const route = useRoute();
const detail = ref<BucketDetails>();
const error = ref('');
const controller = new AbortController();
const number = new Intl.NumberFormat('en-US');
function share(views: number, total: number) {
  const percent = Math.round((100 * views) / total);
  return percent < 1 ? '<1%' : percent + '%';
}

async function load() {
  error.value = '';
  try {
    const url = buildBreakdownUrl(route.query, props.offset, props.asOf);
    detail.value = await api<BucketDetails>(url + '&bucket=' + encodeURIComponent(props.bucket), {
      signal: controller.signal,
    });
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not load traffic details.';
  }
}

onMounted(load);
onBeforeUnmount(() => controller.abort());
</script>

<template>
  <ReportDialog
    :title="title"
    description="Page views in this interval through the report cutoff."
    @close="$emit('close')"
  >
    <div v-if="error">
      <p role="alert">{{ error }}</p>
      <button class="btn" type="button" @click="load">Try again</button>
    </div>
    <p v-else-if="!detail" role="status">Loading traffic details…</p>
    <template v-else>
      <p class="summary">
        <strong>{{ number.format(detail.views) }}</strong> {{ detail.views === 1 ? 'view' : 'views' }}
        <span v-if="previous"> · {{ number.format(previous.views) }} on {{ previous.label }}</span>
      </p>
      <p v-if="!detail.views">No page views during this interval.</p>
      <template v-else>
        <h3>Top pages</h3>
        <ol class="bucket-list">
          <li v-for="page in detail.pages" :key="page.slug">
            <button type="button" :aria-label="'Filter report to ' + page.path" @click="$emit('page', page.slug)">
              <span>{{ page.path }}</span> <ArrowRightIcon :size="13" aria-hidden="true" />
            </button>
            <strong>{{ number.format(page.views) }}</strong>
            <span>{{ share(page.views, detail.views) }}</span>
          </li>
        </ol>
        <h3>Traffic sources</h3>
        <ol class="bucket-list">
          <li v-for="source in detail.sources" :key="source.channel + ':' + source.name">
            <div>{{ source.name }}</div>
            <strong>{{ number.format(source.views) }}</strong>
            <span>{{ share(source.views, detail.views) }}</span>
          </li>
        </ol>
        <p v-if="!detail.sources.length" class="note">No direct or external sources in this interval.</p>
        <p class="note">Shares use all views in this interval. Select a page to filter the full report.</p>
      </template>
    </template>
  </ReportDialog>
</template>

<style scoped>
.summary {
  font-size: 13px;
  margin-bottom: 10px;
}
.summary strong {
  font-size: 22px;
  letter-spacing: -0.025em;
}
.summary span,
li > span,
.note {
  color: var(--muted);
  font-size: 12px;
}
.note {
  margin-top: 14px;
}
h3 {
  font-size: 13px;
  font-weight: 650;
  margin-top: 16px;
  border-bottom: 1px solid var(--line);
  padding-bottom: 6px;
}
li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto 3.5em;
  gap: 8px;
  padding-block: 8px;
  font-variant-numeric: tabular-nums;
  text-align: right;
  align-items: baseline;
}
li + li {
  border-top: 1px solid var(--line);
}
li button,
li div {
  text-align: left;
  overflow-wrap: anywhere;
}
li button {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--accent);
  cursor: pointer;
}
li button:hover {
  text-decoration: underline;
}
li svg {
  flex: none;
}
li strong {
  font-weight: 600;
}
</style>
