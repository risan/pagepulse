<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { ExternalLinkIcon, PanelsTopLeftIcon, ChartColumnIcon, SettingsIcon, TriangleAlertIcon } from '@lucide/vue';
import type { Site, SiteActivity } from '../src/types';
import { api } from './api';
import { formatDate } from './format';
import { createRequestSequence, siteViews } from './dashboard-data';
import Tip from './components/Tip.vue';
import AnalyticsGrid from './components/AnalyticsGrid.vue';
import SiteInstallDialog from './components/SiteInstallDialog.vue';
import SiteSettings from './components/SiteSettings.vue';
import type { GridColumn, GridSort } from './components/data-grid';

const props = defineProps<{
  sites: Site[];
  // A function, not an event: Vue drops events of a closed page, and the change is saved by then.
  onChanged: () => Promise<void>;
}>();
const emit = defineEmits<{ added: [site: Site]; select: [siteId: string] }>();

const activity = shallowRef(new Map<string, SiteActivity>());
const activityError = ref('');
const loadedAt = ref(Date.now());
const editingId = ref<string>();
const editing = computed(() => props.sites.find((site) => site.id === editingId.value));
const requests = createRequestSequence();

// A removed site leaves the list before its dialog can close itself. Without this, adding the site
// again would open the dialog.
watch(editing, (site) => {
  if (!site) {
    editingId.value = undefined;
  }
});

type SiteRow = Site & ReturnType<typeof siteViews>;
const rows = computed<SiteRow[]>(() =>
  props.sites.map((site) => ({ ...site, ...siteViews(activity.value.get(site.id), loadedAt.value) })),
);

async function loadActivity() {
  if (document.visibilityState !== 'visible') {
    return;
  }

  const request = requests.begin();
  try {
    const response = await api<{ activity: SiteActivity[] }>('/dashboard/api/sites/activity');
    if (requests.isCurrent(request)) {
      activity.value = new Map(response.activity.map((site) => [site.id, site]));
      loadedAt.value = Date.now();
      activityError.value = '';
    }
  } catch (cause) {
    if (requests.isCurrent(request)) {
      activityError.value = cause instanceof Error ? cause.message : 'Could not load the last page views.';
    }
  }
}

const REFRESH_MS = 5 * 60 * 1000;
let refreshTimer: number | undefined;

watch(() => props.sites.map((site) => site.id).join('\n'), loadActivity, { immediate: true });
onMounted(() => {
  document.addEventListener('visibilitychange', loadActivity);
  refreshTimer = window.setInterval(loadActivity, REFRESH_MS);
});
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', loadActivity);
  window.clearInterval(refreshTimer);
});

const siteColumns: GridColumn<SiteRow>[] = [
  {
    id: 'name',
    label: 'Name',
    labelOnPhone: true,
    value: (site) => site.name,
    searchValue: (site) => `${site.name} ${site.domain}`,
    width: 'minmax(8rem, 1.1fr)',
  },
  {
    id: 'domain',
    label: 'Domain',
    value: (site) => site.domain,
    searchValue: (site) => `${site.domain} ${site.name}`,
    width: 'minmax(11rem, 1.6fr)',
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
  },
  {
    id: 'added',
    label: 'Added',
    value: (site) => site.created_at,
    format: formatDate,
    searchValue: (site) => formatDate(site.created_at),
    width: 'minmax(6rem, 0.8fr)',
  },
  {
    id: 'actions',
    label: 'Actions',
    value: () => '',
    searchValue: (site) => `${site.name} ${site.domain}`,
    width: 'minmax(var(--actions-width, 8rem), 0.4fr)',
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
      <h1 class="section-title"><PanelsTopLeftIcon aria-hidden="true" /> Sites</h1>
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
        <Tip v-if="row.silent" text="No page views for more than 48 hours. Check that the script is still on the site.">
          <span class="site-silent"
            ><TriangleAlertIcon class="size-[14px] shrink-0" aria-hidden="true" />{{ row.label }}
            <span class="sr-only">, no page views for more than 48 hours</span></span
          >
        </Tip>
        <template v-else>{{ row.label }}</template>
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
              @click="editingId = row.id"
            >
              <SettingsIcon class="size-[17px]" aria-hidden="true" />
            </button>
          </Tip>
        </div>
      </template>
    </AnalyticsGrid>
    <p v-if="activityError" class="site-activity-error" role="status">{{ activityError }}</p>
    <SiteSettings v-if="editing" :site="editing" :on-changed="onChanged" @close="editingId = undefined" />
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

@media (pointer: coarse) {
  .sites-panel {
    --actions-width: 10.5rem;
  }
}

@media (max-width: 700px) {
  .site-row-actions {
    justify-content: flex-start;
  }
}
</style>
