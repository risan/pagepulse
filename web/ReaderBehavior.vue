<script setup lang="ts">
import { useRoute } from 'vue-router';
import { computed, ref, watch } from 'vue';
import { BookOpenCheckIcon, RouteIcon, LogOutIcon, ExternalLinkIcon, ArrowRightIcon, GlobeIcon } from '@lucide/vue';
import Github from '@iconify-icons/logos/github-icon';
import Gitlab from '@iconify-icons/logos/gitlab';
import Npm from '@iconify-icons/logos/npm-icon';
import Youtube from '@iconify-icons/logos/youtube-icon';
import Google from '@iconify-icons/logos/google-icon';
import Linkedin from '@iconify-icons/logos/linkedin-icon';
import StackOverflow from '@iconify-icons/logos/stackoverflow-icon';
import { brandImage } from './brand-image';
import type { Breakdown } from '../src/types';
import { belowAveragePages, busiestPageCount, minimumMeasuredViews } from './reading';
import ButtonClicks from './components/ButtonClicks.vue';
import MissingPages from './components/MissingPages.vue';
import ReaderCard from './components/ReaderCard.vue';
import Tip from './components/Tip.vue';
import type { GridColumn } from './components/data-grid';

const route = useRoute();
const tagged = computed(() => Boolean(route.query.utm_source || route.query.utm_medium || route.query.utm_campaign));
const props = defineProps<{ data: Breakdown }>();
const emit = defineEmits<{ filter: [patch: Record<string, string | null>] }>();
const belowOnly = ref(false);
watch(
  () => props.data.page,
  () => {
    belowOnly.value = false;
  },
);
const icons = new Map([
  ['github.com', brandImage(Github)],
  ['gitlab.com', brandImage(Gitlab)],
  ['npmjs.com', brandImage(Npm)],
  ['youtube.com', brandImage(Youtube)],
  ['youtu.be', brandImage(Youtube)],
  ['google.com', brandImage(Google)],
  ['linkedin.com', brandImage(Linkedin)],
  ['stackoverflow.com', brandImage(StackOverflow)],
]);
const number = new Intl.NumberFormat('en-US');
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
const pages = computed(() => props.data.pages.filter((page) => page.views > 0));
const totals = computed(() => props.data.reader_totals);
const belowAverage = computed(() => belowAveragePages(pages.value, totals.value));
const performanceNote = `Top ${busiestPageCount} pages by views · At least ${minimumMeasuredViews} measured views · Below the report average`;
const visitorCoverage = computed(
  () =>
    `Daily visitor counts cover ${number.format(props.data.visitor_views)} of ${number.format(props.data.summary.views)} views.`,
);

function formatRate(value: unknown) {
  return typeof value === 'number' ? percent.format(value) : '—';
}

function rate(count: number, total: number) {
  return total ? percent.format(count / total) : '—';
}

function width(count: number, total: number) {
  return total ? (count / total) * 100 + '%' : '0%';
}

const readingColumns: GridColumn<Breakdown['pages'][number]>[] = [
  { id: 'path', label: 'Page', value: (row) => row.path },
  { id: 'views', label: 'Views', value: (row) => row.views, align: 'end', width: '5rem' },
  { id: 'measured', label: 'Measured', value: (row) => row.reading_views, align: 'end', width: '7rem' },
  { id: 'completed', label: 'Completed', value: (row) => row.completed_reads, align: 'end', width: '7rem' },
  {
    id: 'rate',
    format: formatRate,
    label: 'Completion',
    align: 'end',
    width: '7rem',
    value: (row) => (row.reading_views ? row.completed_reads / row.reading_views : null),
  },
];
const journeyColumns: GridColumn<Breakdown['journeys'][number]>[] = [
  { id: 'path', label: 'From page', value: (row) => row.path, width: '1fr' },
  { id: 'next', label: 'Next page', value: (row) => row.next_path, width: '1fr' },
  { id: 'transitions', label: 'Transitions', value: (row) => row.transitions, align: 'end', width: '7rem' },
];
const exitColumns: GridColumn<Breakdown['exits'][number]>[] = [
  { id: 'path', label: 'Last page', value: (row) => row.path },
  { id: 'eligible', label: 'Eligible views', value: (row) => row.eligible_views, align: 'end', width: '9rem' },
  { id: 'exits', label: 'Estimated exits', value: (row) => row.exits, align: 'end', width: '10rem' },
  {
    id: 'rate',
    format: formatRate,
    label: 'Exit rate',
    value: (row) => row.exits / row.eligible_views,
    align: 'end',
    width: '7rem',
  },
];
const outboundColumns: GridColumn<Breakdown['outbound'][number]>[] = [
  { id: 'destination', label: 'Destination', value: (row) => row.destination, width: '1fr' },
  { id: 'slug', label: 'From page (slug)', value: (row) => row.slug, width: '1fr' },
  { id: 'clicks', label: 'Clicks', value: (row) => row.clicks, align: 'end', width: '6rem' },
];
</script>

<template>
  <div class="reader-grid">
    <ReaderCard
      id="reading-completion"
      title="Reading completion"
      :icon="BookOpenCheckIcon"
      :headline="rate(totals.completed_reads, totals.reading_views)"
      :caption="
        totals.reading_views
          ? `${number.format(totals.completed_reads)} of ${number.format(totals.reading_views)} measured views`
          : 'No views with both measurements yet'
      "
      :help="
        belowOnly
          ? performanceNote
          : 'Estimated completion means at least 90% depth and 10 seconds visible. Only views with both measurements count. Pages are ranked by views.'
      "
      :rows="belowOnly ? belowAverage : pages"
      :detail-title="belowOnly ? 'Below-average completion' : undefined"
      :columns="readingColumns"
      sort="views"
      :period="data.period"
      :empty="belowOnly ? 'No busy pages meet these criteria.' : 'No page views in this period.'"
    >
      <template #controls v-if="!data.page">
        <div class="reading-controls">
          <div class="tabs" role="group" aria-label="Content performance">
            <button type="button" class="tab" :aria-pressed="!belowOnly" @click="belowOnly = false">Top pages</button>
            <button type="button" class="tab" :aria-pressed="belowOnly" @click="belowOnly = true">
              Below average ({{ belowAverage.length }})
            </button>
          </div>
          <p v-if="belowOnly">{{ performanceNote }}</p>
        </div>
      </template>
      <template #head>
        <div class="line reading headings">
          <span>Page</span><span>Views</span><span>Completed</span><span>Rate</span>
        </div>
      </template>
      <template #default="{ row }">
        <div class="line reading">
          <Tip :text="'Filter to ' + row.path"
            ><button
              type="button"
              class="path"
              :aria-label="'Filter to ' + row.path"
              @click="emit('filter', { page: row.slug, excludePage: null })"
            >
              {{ row.path }}
            </button></Tip
          >
          <span>{{ number.format(row.views) }}</span>
          <span class="sample">{{
            row.reading_views ? number.format(row.completed_reads) + ' / ' + number.format(row.reading_views) : '—'
          }}</span>
          <strong>{{ rate(row.completed_reads, row.reading_views) }}</strong>
          <div v-if="row.reading_views" class="track">
            <div :style="{ width: width(row.completed_reads, row.reading_views) }" />
          </div>
        </div>
      </template>
    </ReaderCard>
    <ReaderCard
      id="page-transitions"
      title="Page transitions"
      :icon="RouteIcon"
      :headline="number.format(totals.transitions)"
      :caption="totals.transitions === 1 ? 'move to another page' : 'moves to another page'"
      :help="`Consecutive views of different pages within 30 minutes. Filters apply to the starting view. ${visitorCoverage}`"
      :rows="data.journeys"
      :columns="journeyColumns"
      sort="transitions"
      :period="data.period"
      empty="No moves between different pages in this period."
    >
      <template #head>
        <div class="line pair headings">
          <span>From page<span class="small-only"> → Next page</span></span
          ><span></span><span>Next page</span><span>Moves</span>
        </div>
      </template>
      <template #default="{ row }">
        <div class="line pair">
          <Tip :text="row.path"><span class="path">{{ row.path }}</span></Tip>
          <ArrowRightIcon :size="14" aria-hidden="true" />
          <Tip :text="row.next_path"><span class="path">{{ row.next_path }}</span></Tip>
          <strong>{{ number.format(row.transitions) }}</strong>
          <div class="track"><div :style="{ width: width(row.transitions, data.journeys[0].transitions) }" /></div>
        </div>
      </template>
    </ReaderCard>
    <ReaderCard
      id="exit-pages"
      title="Exit pages"
      :icon="LogOutIcon"
      :headline="number.format(totals.exits)"
      :caption="totals.exits === 1 ? 'estimated exit' : 'estimated exits'"
      :help="`An exit means no further view for 30 minutes. The rate divides exits by views with a full 30-minute observation window within one UTC day. ${visitorCoverage}`"
      :rows="data.exits"
      :columns="exitColumns"
      sort="exits"
      :period="data.period"
      empty="No estimated exits yet. Recent visits need 30 minutes of follow-up."
    >
      <template #head>
        <div class="line headings"><span>Last page</span><span>Exits</span><span>Exit rate</span></div>
      </template>
      <template #default="{ row }">
        <div class="line">
          <Tip :text="row.path"><span class="path">{{ row.path }}</span></Tip>
          <strong>{{ number.format(row.exits) }}</strong>
          <span class="sample">{{ rate(row.exits, row.eligible_views) }}</span>
          <div class="track"><div :style="{ width: width(row.exits, data.exits[0].exits) }" /></div>
        </div>
      </template>
    </ReaderCard>
    <ReaderCard
      id="outbound-links"
      :unavailable="tagged"
      title="Outbound links"
      :icon="ExternalLinkIcon"
      :headline="tagged ? '—' : number.format(totals.clicks)"
      :caption="totals.clicks === 1 ? 'external click' : 'external clicks'"
      help="External link clicks by destination and originating page slug. GitHub project links include the owner and repository. Other links show the hostname."
      :rows="data.outbound"
      :columns="outboundColumns"
      sort="clicks"
      :period="data.period"
      :empty="
        tagged
          ? 'Outbound clicks have no campaign tags. Clear UTM filters to see clicks.'
          : 'No external link clicks recorded in this period.'
      "
    >
      <template #head>
        <div class="line pair headings">
          <span>Destination<span class="small-only"> · From page</span></span
          ><span></span><span>From page</span><span>Clicks</span>
        </div>
      </template>
      <template #default="{ row }">
        <div class="line pair">
          <div class="destination">
            <img
              v-if="icons.has(row.destination.split('/')[0])"
              :src="icons.get(row.destination.split('/')[0])"
              width="15"
              height="15"
              alt=""
            />
            <GlobeIcon v-else :size="15" aria-hidden="true" />
            <Tip :text="row.destination"><span class="path">{{ row.destination }}</span></Tip>
          </div>
          <span />
          <Tip :text="row.slug"><span class="path">{{ row.slug }}</span></Tip>
          <strong>{{ number.format(row.clicks) }}</strong>
          <div class="track"><div :style="{ width: width(row.clicks, data.outbound[0].clicks) }" /></div>
        </div>
      </template>
    </ReaderCard>
    <ButtonClicks v-if="data.buttons?.length" :class="{ wide: !data.missing?.length }" :data="data" />
    <MissingPages v-if="data.missing?.length" :class="{ wide: !data.buttons?.length }" :data="data" />
  </div>
</template>

<style scoped>
.reader-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  min-width: 0;
}
.wide {
  grid-column: 1 / -1;
}
.line {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 7rem 4.5rem;
  align-items: center;
  gap: 8px;
  position: relative;
  min-height: 36px;
  padding-bottom: 3px;
  font-size: 12px;
  text-align: right;
}
.reading-controls {
  margin-bottom: 6px;
  font-size: 12px;
  color: var(--muted);
}
.reading-controls p {
  margin-top: 6px;
}
.reading-controls .tab {
  font-size: 12px;
}
.reading-controls .tab[aria-pressed='true'] {
  color: var(--ink);
  background: var(--panel);
  box-shadow: 0 1px 3px #14264224;
}
.line.reading {
  grid-template-columns: minmax(0, 1fr) 4rem 6rem 3.7rem;
}
.reading button {
  cursor: pointer;
  color: var(--accent);
}
.reading button:hover {
  text-decoration: underline;
}
.pair {
  grid-template-columns: minmax(0, 1fr) 14px minmax(0, 1fr) 4rem;
}
.headings {
  min-height: 23px;
  color: var(--muted);
  font-size: 11px;
  font-weight: 550;
  border-bottom: 1px solid var(--line);
}
.line > :first-child,
.pair > :nth-child(3) {
  text-align: left;
}
.line strong {
  font-weight: 630;
}
.destination {
  display: flex;
  align-items: center;
  gap: 6px;
}
.destination img,
.line svg {
  flex: none;
  color: var(--muted);
}
.path {
  text-align: left;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: 510;
}
.sample {
  color: var(--muted);
}
.track {
  grid-column: 1 / 2;
  position: absolute;
  inset: auto 0 0;
  height: 3px;
  border-radius: 2px;
  background: var(--track);
}
.pair .track {
  grid-column: 1 / 4;
}
.track > div {
  height: 100%;
  border-radius: inherit;
  background: var(--bar);
}
.small-only {
  display: none;
}
@container (max-width: 440px) {
  .line.reading {
    grid-template-columns: minmax(0, 1fr) 3.1rem 5rem 3rem;
  }
  .reading-controls .tab {
    padding-inline: 4px;
    font-size: 11px;
  }

  .line {
    grid-template-columns: minmax(0, 1fr) 6rem 3.6rem;
    gap: 5px;
  }
  .line:not(.headings) {
    min-height: 48px;
    padding-block: 6px 9px;
  }
  .line:not(.pair) .path {
    display: -webkit-box;
    white-space: normal;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-height: 1.4;
  }
  .line.pair {
    grid-template-columns: 15px minmax(0, 1fr) 3.5rem;
    row-gap: 1px;
  }
  .small-only {
    display: inline;
  }
  .pair.headings > :nth-child(2),
  .pair.headings > :nth-child(3) {
    display: none;
  }
  .pair > :first-child {
    grid-column: 1 / 3;
  }
  .pair > :nth-child(2) {
    grid-area: 2 / 1;
  }
  .pair > :nth-child(3) {
    grid-area: 2 / 2;
    color: var(--muted);
    font-weight: 450;
  }
  .pair > strong {
    grid-area: 1 / 3 / 3;
  }
  .pair .track {
    grid-column: 1 / 3;
  }
}
@media (max-width: 800px) {
  .reader-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
