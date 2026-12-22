<script setup lang="ts">
import { InfoIcon } from '@lucide/vue';
import HintButton from './HintButton.vue';

defineProps<{ title: string; text: string }>();
</script>

<template>
  <HintButton class="card-help" :label="'About ' + title" :text="text">
    <InfoIcon :size="14" aria-hidden="true" />
  </HintButton>
</template>

<style>
.card-help {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 26px;
  height: 26px;
  color: var(--muted);
  cursor: help;
}
.card-help:hover,
.card-help:focus-visible {
  color: var(--accent);
}
</style>
