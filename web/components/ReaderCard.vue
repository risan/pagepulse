<script setup lang="ts" generic="T extends object">
import { computed, ref, watch, type Component } from 'vue';
import CardHelp from './CardHelp.vue';
import GridDataDialog from './GridDataDialog.vue';
import GridPager from './GridPager.vue';
import ViewDataButton from './ViewDataButton.vue';
import type { GridColumn } from './data-grid';

const props = defineProps<{
  id: string;
  title: string;
  detailTitle?: string;
  icon: Component;
  help: string;
  headline: string;
  caption: string;
  rows: T[];
  columns: GridColumn<T>[];
  sort: string;
  empty: string;
  unavailable?: boolean;
  period: string;
}>();

const pageSize = 5;
const page = ref(0);
const expanded = ref(false);
const visible = computed(() => props.rows.slice(page.value * pageSize, (page.value + 1) * pageSize));

watch(
  () => props.rows,
  () => {
    page.value = 0;
  },
);
</script>

<template>
  <section class="panel reader-card" :aria-labelledby="id">
    <header>
      <h2 class="section-title" :id="id"><component :is="icon" aria-hidden="true" />{{ title }}</h2>
      <CardHelp :title="title" :text="help" />
      <div v-if="!unavailable" class="expand">
        <ViewDataButton @click="expanded = true" />
      </div>
    </header>
    <p class="headline"><strong>{{ headline }}</strong> {{ caption }}</p>
    <slot name="controls" />
    <template v-if="rows.length">
      <slot name="head" />
      <ol :start="page * pageSize + 1">
        <li v-for="(row, index) in visible" :key="index">
          <slot :row="row" />
        </li>
      </ol>
      <GridPager
        fixed-size
        :total="rows.length"
        :label="title"
        :page-index="page"
        :page-size="pageSize"
        @update:page-index="page = $event"
      />
    </template>
    <p v-else class="empty">
      <slot name="empty">{{ empty }}</slot>
    </p>

    <GridDataDialog
      v-if="expanded && !unavailable"
      :title="detailTitle ?? title"
      :file-name="(detailTitle ?? id) + '-' + period"
      :columns="columns"
      :rows="rows"
      :scope="help"
      :sort="{ id: sort, desc: true }"
      :empty="empty"
      @close="expanded = false"
    />
  </section>
</template>

<style scoped>
.reader-card {
  display: flex;
  flex-direction: column;
  container-type: inline-size;
  font-variant-numeric: tabular-nums;
}
header,
.headline {
  display: flex;
  align-items: center;
}
.expand {
  margin-left: auto;
}
.headline {
  gap: 8px;
  margin: 5px 0 12px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.35;
}
.headline strong {
  color: var(--ink);
  font-size: 22px;
  font-weight: 620;
  letter-spacing: -0.035em;
}
ol {
  list-style: none;
  margin: 0 0 auto;
  padding: 0;
}
.empty {
  margin: auto;
  padding: 20px;
  max-width: 38ch;
  color: var(--muted);
  font-size: 12px;
  text-align: center;
}
.reader-card > :deep(.grid-pager) {
  margin-top: 10px;
}
</style>
