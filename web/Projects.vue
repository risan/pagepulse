<script setup lang="ts">
import { ref } from 'vue';
import { PanelsTopLeftIcon } from '@lucide/vue';
import type { Breakdown } from '../src/types';
import AnalyticsGrid from './components/AnalyticsGrid.vue';
import CardHelp from './components/CardHelp.vue';
import GridDataDialog from './components/GridDataDialog.vue';
import ViewDataButton from './components/ViewDataButton.vue';
import type { GridColumn, GridSort } from './components/data-grid';
import { viewsChangeColumn } from './components/views-change';

type ProjectRow = NonNullable<Breakdown['projects']>[number];

const props = defineProps<{ data: Breakdown; rows: ProjectRow[] }>();
const emit = defineEmits<{ select: [siteId: string] }>();

const expanded = ref<{ search: string; sort: GridSort } | null>(null);
const scope = 'All your projects, with their numbers in this period.';
const empty = 'No projects yet.';
const initialSort: GridSort[] = [{ id: 'views', desc: true }];
const columns: GridColumn<ProjectRow>[] = [
  {
    id: 'project',
    label: 'Project',
    value: (row) => (hasOwnName(row) ? `${row.name} (${row.domain})` : row.domain),
    width: 'minmax(10rem, 1fr)',
  },
  { id: 'visitors', label: 'Visitors', value: (row) => row.visitors, align: 'end', width: '4.5rem' },
  { id: 'views', label: 'Views', value: (row) => row.views, align: 'end', width: '4.5rem' },
  viewsChangeColumn(() => props.data),
];

function hasOwnName(row: ProjectRow): boolean {
  return row.name !== '' && row.name !== row.domain;
}

function openProject(siteId: string): void {
  emit('select', siteId);
  // The report of the project replaces this one, so it starts at its top.
  window.scrollTo({ top: 0 });
}
</script>

<template>
  <section class="panel projects-card" aria-labelledby="projects-heading">
    <h2 id="projects-heading" class="section-title"><PanelsTopLeftIcon aria-hidden="true" />Projects</h2>
    <AnalyticsGrid
      :rows="rows"
      :columns="columns"
      :initial-sort="initialSort"
      :row-fill="(row) => row.views"
      label="projects"
      :empty-text="empty"
    >
      <template #actions="{ search, sort }">
        <CardHelp title="Projects" :text="`${scope} Choose a project to open its own report.`" />
        <ViewDataButton @click="expanded = { search, sort }" />
      </template>
      <template #cell-project="{ row }">
        <button class="project" type="button" @click="openProject(row.id)">
          <span class="project-name">{{ row.name || row.domain }}</span>
          <span v-if="hasOwnName(row)" class="project-domain">{{ row.domain }}</span>
        </button>
      </template>
    </AnalyticsGrid>
    <GridDataDialog
      v-if="expanded"
      title="Projects"
      :file-name="'projects-' + data.period"
      :rows="rows"
      :columns="columns"
      :scope="scope"
      :empty="empty"
      :sort="expanded.sort"
      :search="expanded.search"
      @close="expanded = null"
    />
  </section>
</template>

<style scoped>
.projects-card {
  display: grid;
  gap: 0.65rem;
  min-width: 0;
}

.project {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 8px;
  min-width: 0;
  text-align: left;
  cursor: pointer;
  overflow-wrap: anywhere;
}

.project-name {
  color: var(--ink);
  font-size: 0.81rem;
  font-weight: 550;
}

.project:hover .project-name {
  color: var(--accent);
  text-decoration: underline;
}

.project-domain {
  color: var(--muted);
  font-size: 0.75rem;
}
</style>
