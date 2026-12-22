<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ExternalLinkIcon, PanelsTopLeftIcon, ChartColumnIcon, SettingsIcon, TriangleAlertIcon } from '@lucide/vue';
import type { Site, SiteActivity } from '../src/types';
import { api } from './api';
import { elapsedLabel } from './dashboard-data';
import Tip from './components/Tip.vue';
import AnalyticsGrid from './components/AnalyticsGrid.vue';
import SiteInstallDialog from './components/SiteInstallDialog.vue';
import SiteSettings from './components/SiteSettings.vue';
import type { GridColumn, GridSort } from './components/data-grid';

const props = defineProps<{ sites: Site[] }>();
const emit = defineEmits<{
  added: [site: Site];
  updated: [site: Site];
  removed: [siteId: string];
  select: [siteId: string];
}>();

const SILENT_MS = 48 * 60 * 60 * 1000;

const activity = ref<Map<string, SiteActivity>>();
const activityError = ref('');
const openedAt = Date.now();
const editing = ref<Site>();

type SiteRow = Site & { lastView: number | null; views24h: number | null };
const rows = computed<SiteRow[]>(() =>
  props.sites.map((site) => {
    const seen = activity.value?.get(site.id);
    return {
      ...site,
      lastView: seen?.last_view ? Date.parse(seen.last_view.replace(' ', 'T') + 'Z') : null,
      views24h: activity.value ? (seen?.views_24h ?? 0) : null,
    };
  }),
);

function lastViewLabel(site: SiteRow): string {
  if (!activity.value) {
    return '—';
  }

  return site.lastView === null ? 'No views yet' : elapsedLabel(openedAt - site.lastView);
}

function isSilent(site: SiteRow): boolean {
  return site.lastView !== null && openedAt - site.lastView > SILENT_MS;
}

onMounted(async () => {
  try {
    const response = await api<{ activity: SiteActivity[] }>('/dashboard/api/sites/activity');
    activity.value = new Map(response.activity.map((site) => [site.id, site]));
  } catch (cause) {
    activityError.value = cause instanceof Error ? cause.message : 'Could not load the last page views.';
  }
});

const siteColumns: GridColumn<SiteRow>[] = [
  {
    id: 'name',
    label: 'Name',
    value: (site) => site.name,
    searchValue: (site) => `${site.name} ${site.domain}`,
    width: 'minmax(10rem, 1.1fr)',
  },
  {
    id: 'domain',
    label: 'Domain',
    value: (site) => site.domain,
    searchValue: (site) => `${site.domain} ${site.name}`,
    width: 'minmax(12rem, 1.6fr)',
  },
  {
    id: 'lastView',
    label: 'Last view',
    value: (site) => site.lastView,
    searchValue: () => '',
    width: 'minmax(7rem, 0.8fr)',
  },
  {
    id: 'views24h',
    label: 'Views, 24h',
    value: (site) => site.views24h,
    searchValue: () => '',
    width: 'minmax(6rem, 0.6fr)',
    align: 'end',
  },
  {
    id: 'added',
    label: 'Added',
    value: (site) => site.created_at.slice(0, 10),
    width: 'minmax(7rem, 0.8fr)',
  },
  {
    id: 'actions',
    label: 'Actions',
    value: () => '',
    searchValue: (site) => `${site.name} ${site.domain}`,
    width: 'minmax(8rem, 0.4fr)',
    align: 'end',
    sortable: false,
  },
];

const siteSort: GridSort[] = [{ id: 'domain', desc: false }];

function externalUrl(site: Site): string {
  return `https://${site.domain}`;
}
</script>

<template>
  <section class="panel sites-panel" aria-label="Sites">
    <header class="sites-header">
      <h2 class="section-title"><PanelsTopLeftIcon aria-hidden="true" /> Sites</h2>
      <SiteInstallDialog @added="emit('added', $event)" />
    </header>

    <AnalyticsGrid
      :rows="rows"
      :columns="siteColumns"
      :initial-sort="siteSort"
      label="sites"
      empty-text="No sites yet. Choose Add site to register your first domain."
    >
      <template #cell-domain="{ row }">
        <a class="site-domain-link" :href="externalUrl(row)" target="_blank" rel="noopener noreferrer">
          {{ row.domain }}
          <ExternalLinkIcon class="size-[13px] shrink-0" aria-hidden="true" />
        </a>
      </template>
      <template #cell-lastView="{ row }">
        <Tip
          v-if="isSilent(row)"
          text="No page views for more than 48 hours. Check that the script is still on the site."
        >
          <span class="site-silent"
            ><TriangleAlertIcon class="size-[14px] shrink-0" aria-hidden="true" />{{ lastViewLabel(row) }}
            <span class="sr-only">, no page views for more than 48 hours</span></span
          >
        </Tip>
        <template v-else>{{ lastViewLabel(row) }}</template>
      </template>
      <template #cell-actions="{ row }">
        <div class="site-row-actions">
          <Tip text="View stats">
            <button
              class="site-icon-button"
              type="button"
              :aria-label="`View stats for ${row.name || row.domain}`"
              @click="emit('select', row.id)"
            >
              <ChartColumnIcon class="size-[17px]" aria-hidden="true" />
            </button>
          </Tip>
          <SiteInstallDialog :site="row" />
          <Tip text="Settings">
            <button
              class="site-icon-button"
              type="button"
              :aria-label="`Settings for ${row.name || row.domain}`"
              @click="editing = row"
            >
              <SettingsIcon class="size-[17px]" aria-hidden="true" />
            </button>
          </Tip>
        </div>
      </template>
    </AnalyticsGrid>
    <p v-if="activityError" class="site-activity-error" role="status">{{ activityError }}</p>
    <SiteSettings
      v-if="editing"
      :site="editing"
      @close="editing = undefined"
      @updated="emit('updated', $event)"
      @removed="emit('removed', $event)"
    />
  </section>
</template>

<style scoped>
.sites-panel {
  --sites-accent: var(--accent);

  display: grid;
  gap: 0.8rem;
  min-width: 0;
  padding: 0.9rem;
  border-radius: 6px;
}

.sites-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.site-domain-link {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--sites-accent);
  font-weight: 550;
  text-decoration: none;
}

.site-domain-link:hover {
  color: var(--accent-dark);
  text-decoration: underline;
  text-underline-offset: 0.15em;
}

.site-domain-link:focus-visible {
  outline: 2px solid var(--sites-accent);
  outline-offset: 2px;
}

.site-silent {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--red);
  font-weight: 550;
}

.site-activity-error {
  margin: 0;
  color: var(--red);
  font-size: 0.75rem;
}

.site-row-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.4rem;
}

@media (max-width: 700px) {
  .site-row-actions {
    justify-content: flex-start;
  }
}
</style>
