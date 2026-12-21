<script setup lang="ts">
import { ref } from 'vue';
import { ArrowTopRightOnSquareIcon, BuildingOffice2Icon, PlusIcon } from '@heroicons/vue/24/outline';
import type { Site } from '../src/types';
import AnalyticsGrid from './components/AnalyticsGrid.vue';
import SiteInstallDialog from './components/SiteInstallDialog.vue';
import type { GridColumn, GridSort } from './components/data-grid';

const props = defineProps<{ sites: Site[] }>();
const emit = defineEmits<{
  added: [site: Site];
  select: [siteId: string];
}>();

const domain = ref('');
const name = ref('');
const submitting = ref(false);
const errorMessage = ref('');
const successMessage = ref('');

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
    width: 'minmax(8rem, 0.9fr)',
    sortable: false,
  },
];

const siteSort: GridSort[] = [{ id: 'domain', desc: false }];

async function addSite(): Promise<void> {
  if (submitting.value) {
    return;
  }

  submitting.value = true;
  errorMessage.value = '';
  successMessage.value = '';

  try {
    const response = await fetch('/dashboard/api/sites', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ domain: domain.value, name: name.value }),
    });
    const body = (await response.json().catch(() => null)) as { error?: string; site?: Site } | null;

    if (response.status === 403) {
      throw new Error('Your Access session expired. Reload the page to sign in again.');
    }

    if (!response.ok || !body?.site) {
      throw new Error(body?.error ?? `Something went wrong (error ${response.status}). Reload the page to try again.`);
    }

    emit('added', body.site);
    successMessage.value = `Added ${body.site.name || body.site.domain}.`;
    domain.value = '';
    name.value = '';
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Could not add this site. Try again.';
  } finally {
    submitting.value = false;
  }
}

function externalUrl(site: Site): string {
  return `https://${site.domain}`;
}
</script>

<template>
  <section class="panel sites-panel" aria-label="Sites">
    <h2 class="section-title"><BuildingOffice2Icon class="size-[18px] shrink-0" aria-hidden="true" /> Sites</h2>

    <form class="sites-form" @submit.prevent="addSite">
      <label class="sites-field">
        <span>Domain</span>
        <input
          v-model.trim="domain"
          type="text"
          name="domain"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          placeholder="example.com"
          required
        />
      </label>
      <label class="sites-field">
        <span>Name <span class="muted">(optional)</span></span>
        <input v-model.trim="name" type="text" name="name" maxlength="64" autocomplete="off" placeholder="My blog" />
      </label>
      <button class="btn btn-primary sites-add-button" type="submit" :disabled="submitting">
        <PlusIcon class="size-4 shrink-0" aria-hidden="true" />
        {{ submitting ? 'Adding…' : 'Add site' }}
      </button>
    </form>

    <p v-if="errorMessage" class="sites-message is-error" role="alert">{{ errorMessage }}</p>
    <p v-else-if="successMessage" class="sites-message is-success" role="status">{{ successMessage }}</p>
    <p class="muted sites-help">Page views are accepted only from the registered domain, with or without www.</p>

    <AnalyticsGrid
      :rows="props.sites"
      :columns="siteColumns"
      :initial-sort="siteSort"
      label="sites"
      empty-text="No sites yet. Add your first site above."
    >
      <template #cell-domain="{ row }">
        <a class="site-domain-link" :href="externalUrl(row)" target="_blank" rel="noopener noreferrer">
          {{ row.domain }}
          <ArrowTopRightOnSquareIcon class="size-[13px] shrink-0" aria-hidden="true" />
        </a>
      </template>
      <template #cell-actions="{ row }">
        <div class="site-row-actions">
          <button class="btn site-view-button" type="button" @click="emit('select', row.id)">View stats</button>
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

.sites-panel > .section-title {
  margin: 0;
}

.sites-form {
  display: grid;
  grid-template-columns: minmax(12rem, 1.25fr) minmax(12rem, 1fr) auto;
  align-items: end;
  gap: 0.6rem;
  padding: 0.7rem;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #f6f8fb;
}

.sites-field {
  display: grid;
  gap: 0.3rem;
  min-width: 0;
  color: var(--ink);
  font-size: 0.75rem;
  font-weight: 600;
}

.sites-field input {
  width: 100%;
  min-height: 2.25rem;
  padding: 0.4rem 0.55rem;
  border: 1px solid var(--line-strong);
  border-radius: 6px;
  outline: 0;
  background: #fff;
  color: var(--ink);
  font: inherit;
  font-weight: 400;
}

.sites-field input:focus {
  border-color: var(--sites-accent);
  box-shadow: 0 0 0 3px rgb(15 118 110 / 12%);
}

.sites-add-button {
  display: inline-flex;
  min-height: 2.25rem;
  align-items: center;
  justify-content: center;
  gap: 0.3rem;
  padding: 0.4rem 0.65rem;
  border-color: var(--sites-accent);
  border-radius: 6px;
  background: var(--sites-accent);
  color: #fff;
  white-space: nowrap;
}

.sites-add-button:hover:not(:disabled) {
  border-color: var(--accent-dark);
  background: var(--accent-dark);
  color: #fff;
}

.sites-add-button:disabled {
  opacity: 0.6;
  cursor: progress;
}

.sites-message,
.sites-help {
  margin: 0;
  font-size: 0.75rem;
}

.sites-message.is-error {
  color: #b91c1c;
}

.sites-message.is-success {
  color: #15803d;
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

.site-domain-link:focus-visible,
.site-view-button:focus-visible {
  outline: 2px solid var(--sites-accent);
  outline-offset: 2px;
}

.site-row-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.4rem;
}

.site-view-button {
  padding: 0.3rem 0.45rem;
  border-radius: 6px;
  color: var(--sites-accent);
  font-size: 0.73rem;
  white-space: nowrap;
}

@media (max-width: 700px) {
  .sites-form {
    grid-template-columns: 1fr;
  }

  .sites-add-button {
    justify-self: start;
  }

  .site-row-actions {
    justify-content: flex-start;
  }
}
</style>
