<script setup lang="ts">
import { defineAsyncComponent } from 'vue';
import Stats from './Stats.vue';
import Overview from './Overview.vue';
import Acquisition from './Acquisition.vue';
import Engagement from './Engagement.vue';
import ReaderBehavior from './ReaderBehavior.vue';
import type { Breakdown } from '../src/types';

const Audience = defineAsyncComponent(() => import('./Audience.vue'));

defineProps<{
  data: Breakdown;
  loading: boolean;
}>();

const emit = defineEmits<{
  filter: [patch: Record<string, string | null>];
}>();

function relayFilter(patch: Record<string, string | null>) {
  emit('filter', patch);
}
</script>

<template>
  <div class="dashboard-stack" :data-loading="loading">
    <Stats :data="data" @filter="relayFilter" />
    <Overview :data="data" @filter="relayFilter" />
    <Acquisition :data="data" @filter="relayFilter" />
    <Engagement :data="data" @filter="relayFilter" />
    <ReaderBehavior :data="data" />
    <Audience :data="data" @filter="relayFilter" />
  </div>
</template>
