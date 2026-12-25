<script setup lang="ts">
import { onBeforeUnmount, ref, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import type { SourceQuality, QualityGroup } from '../../src/types';
import { buildBreakdownUrl } from '../dashboard-data';
import { api } from '../api';
import GridDataDialog from './GridDataDialog.vue';
import ReportDialog from './ReportDialog.vue';
import type { GridColumn } from './data-grid';

const props = defineProps<{ group: QualityGroup; offset: number; asOf: string }>();
defineEmits<{ close: [] }>();
const route = useRoute();
const rows = ref<SourceQuality[]>();
const error = ref('');
const titles = { channels: 'Channels', referrers: 'Websites & apps', campaigns: 'Campaigns' };
function percent(value: unknown) {
  return typeof value === 'number' ? value.toFixed(1) + '%' : '—';
}
function tag(value: unknown) {
  if (typeof value !== 'string') {
    return '—';
  }

  return value === '—' || value.startsWith('"') ? JSON.stringify(value) : value;
}

const identity: GridColumn<SourceQuality>[] =
  props.group === 'campaigns'
    ? [
        {
          id: 'name',
          label: 'Source',
          labelOnPhone: true,
          value: (r) => r.name,
          format: tag,
          width: 'minmax(7rem,1fr)',
        },
        { id: 'medium', label: 'Medium', value: (r) => r.medium, format: tag, width: 'minmax(7rem,1fr)' },
        { id: 'campaign', label: 'Campaign', value: (r) => r.campaign, format: tag, width: 'minmax(8rem,1fr)' },
      ]
    : [
        {
          id: 'name',
          label: 'Source',
          value: (r) => (r.detail ? r.name + ' · ' + r.detail : r.name),
          width: 'minmax(10rem,2fr)',
        },
      ];

const columns: GridColumn<SourceQuality>[] = [
  ...identity,
  { id: 'views', label: 'Views', align: 'end', value: (r) => r.views },
  {
    id: 'completion',
    label: 'Completion',
    align: 'end',
    value: (r) => (r.reading_views ? (100 * r.completed_reads) / r.reading_views : null),
    format: percent,
    width: '7.3rem',
  },
  {
    id: 'reads',
    label: 'Completed / measured',
    align: 'end',
    value: (r) => (r.reading_views ? r.completed_reads + ' / ' + r.reading_views : null),
    sortable: false,
    width: '10rem',
  },
  {
    id: 'bounce',
    label: 'Bounce',
    align: 'end',
    value: (r) => (r.visitors ? (100 * r.bounced) / r.visitors : null),
    format: percent,
    width: '6rem',
  },
  { id: 'visitors', label: 'Visitors', align: 'end', value: (r) => r.visitors, width: '6rem' },
  {
    id: 'scroll',
    label: 'Avg. scroll',
    align: 'end',
    value: (r) => r.avg_scroll_depth,
    format: percent,
    width: '7rem',
  },
  { id: 'scroll_views', label: 'Measured scrolls', align: 'end', value: (r) => r.scroll_views, width: '9rem' },
];
const controller = new AbortController();
async function load() {
  error.value = '';
  try {
    rows.value = await api<SourceQuality[]>(
      buildBreakdownUrl(route.query, props.offset, props.asOf) + '&quality=' + props.group,
      {
        signal: controller.signal,
      },
    );
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Unable to load quality data.';
  }
}
onMounted(load);
onBeforeUnmount(() => controller.abort());
</script>
<template>
  <GridDataDialog
    v-if="rows"
    :title="'Traffic quality · ' + titles[group]"
    :file-name="'traffic-quality-' + group"
    :rows="rows"
    :columns="columns"
    :sort="{ id: 'views', desc: true }"
    :scope="
      (group === 'referrers' ? 'Top 20 by views. ' : group === 'campaigns' ? 'Top 10 by views. ' : '') +
      'Completion requires 90% depth and 10s visible. Bounce counts identified visitors with one site view. Scroll uses reported depths.'
    "
    empty="No sources match this report."
    @close="$emit('close')"
  />
  <ReportDialog v-else title="Traffic quality" @close="$emit('close')">
    <template v-if="error"
      ><p role="alert">{{ error }}</p>
      <button class="btn" type="button" @click="load">Try again</button></template
    >
    <p v-else role="status">Loading traffic quality…</p>
  </ReportDialog>
</template>
