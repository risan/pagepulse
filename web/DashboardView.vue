<script setup lang="ts">
import { defineAsyncComponent } from 'vue';
import Stats from './Stats.vue';
import Overview from './Overview.vue';
import Projects from './Projects.vue';
import Acquisition from './Acquisition.vue';
import Engagement from './Engagement.vue';
import ReaderBehavior from './ReaderBehavior.vue';
import type { Breakdown } from '../src/types';

const Audience = defineAsyncComponent(() => import('./Audience.vue'));

defineProps<{
  data: Breakdown;
  loading: boolean;
  account: string | null;
}>();

const emit = defineEmits<{
  filter: [patch: Record<string, string | null>];
  select: [siteId: string];
}>();

function relayFilter(patch: Record<string, string | null>) {
  emit('filter', patch);
}
</script>

<template>
  <div class="dashboard-stack" :data-loading="loading" :inert="loading">
    <Stats :data="data" @filter="relayFilter" />
    <Overview :account="account" :data="data" :loading="loading" @filter="relayFilter" />
    <Projects v-if="data.projects" :data="data" :rows="data.projects" @select="emit('select', $event)" />
    <Acquisition :data="data" @filter="relayFilter" />
    <Engagement :data="data" @filter="relayFilter" />
    <ReaderBehavior :data="data" @filter="relayFilter" />
    <Audience :data="data" @filter="relayFilter" />
  </div>
</template>
