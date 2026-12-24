<script setup lang="ts">
import { computed } from 'vue';
import { MousePointerClickIcon } from '@lucide/vue';
import type { Breakdown } from '../../src/types';
import type { GridColumn } from './data-grid';
import ReaderCard from './ReaderCard.vue';
import Tip from './Tip.vue';

type Button = Breakdown['buttons'][number];

const props = defineProps<{ data: Breakdown }>();
const number = new Intl.NumberFormat('en-US');
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
const total = computed(() => props.data.reader_totals.button_clicks);

const columns: GridColumn<Button>[] = [
  { id: 'name', label: 'Button', value: (row) => row.name, width: '1fr' },
  { id: 'clicks', label: 'Clicks', value: (row) => row.clicks, align: 'end', width: '6rem' },
  { id: 'visitors', label: 'Visitors', value: (row) => row.visitors, align: 'end', width: '7rem' },
  { id: 'share', label: 'Share of visitors', value: share, format: shareLabel, align: 'end', width: '10rem' },
];

function share(row: Button): number | null {
  const { visitors } = props.data.summary;
  return visitors ? row.visitors / visitors : null;
}

function shareLabel(value: unknown): string {
  return typeof value === 'number' ? percent.format(value) : '—';
}
</script>

<template>
  <ReaderCard
    id="button-clicks"
    title="Button clicks"
    :icon="MousePointerClickIcon"
    :headline="number.format(total)"
    :caption="total === 1 ? 'click on a named button' : 'clicks on named buttons'"
    help="Clicks on the buttons and links that you gave a name. Visitors counts each person once a day for each button. The share compares them with all visitors in this report. Filter by a page to compare with the visitors of that page."
    :rows="data.buttons"
    :columns="columns"
    sort="clicks"
    :period="data.period"
    empty="No button clicks in this period."
  >
    <template #head>
      <div class="line headings"><span>Button</span><span>Clicks</span><span>Visitors</span><span>Share</span></div>
    </template>
    <template #default="{ row }">
      <div class="line">
        <Tip :text="row.name"><span class="path">{{ row.name }}</span></Tip>
        <strong>{{ number.format(row.clicks) }}</strong>
        <span>{{ number.format(row.visitors) }}</span>
        <span class="share">{{ shareLabel(share(row)) }}</span>
        <div class="track"><div :style="{ width: (row.clicks / data.buttons[0].clicks) * 100 + '%' }" /></div>
      </div>
    </template>
    <template #empty>
      No button clicks in this period. Pagepulse counts only buttons that you gave a name.
      <a href="https://pagepulse.risanb.com/docs/tracking/#button-clicks" target="_blank" rel="noopener noreferrer"
        >How to name a button</a
      >
    </template>
  </ReaderCard>
</template>

<style scoped>
a {
  color: var(--accent);
  text-decoration: underline;
}
.line {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 4rem 4.5rem 3.7rem;
  align-items: center;
  gap: 8px;
  position: relative;
  min-height: 36px;
  padding-bottom: 3px;
  font-size: 12px;
}
.headings {
  min-height: 23px;
  border-bottom: 1px solid var(--line);
  color: var(--muted);
  font-size: 11px;
  font-weight: 550;
}
.path {
  overflow: hidden;
  font-weight: 510;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.share {
  color: var(--muted);
}
.line > :not(:first-child) {
  text-align: right;
}
.track {
  grid-column: 1 / 2;
  position: absolute;
  inset: auto 0 0;
  height: 3px;
  border-radius: 2px;
  background: var(--track);
}
.track > div {
  height: 100%;
  border-radius: inherit;
  background: var(--bar);
}
.line strong {
  font-weight: 630;
}
</style>
