<script setup lang="ts">
import Tip from './components/Tip.vue';
import { ExternalLinkIcon, PanelsTopLeftIcon, ChartColumnIcon } from '@lucide/vue';
import type { Site } from '../src/types';
import AnalyticsGrid from './components/AnalyticsGrid.vue';
import SiteInstallDialog from './components/SiteInstallDialog.vue';
import type { GridColumn, GridSort } from './components/data-grid';

const props = defineProps<{ sites: Site[] }>();
const emit = defineEmits<{
  added: [site: Site];
  select: [siteId: string];
}>();

const siteColumns: GridColumn<Site>[] = [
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
    width: 'minmax(7rem, 0.4fr)',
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
      :rows="props.sites"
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
        </div>
      </template>
    </AnalyticsGrid>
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
