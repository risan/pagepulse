<script setup lang="ts">
import { ref } from 'vue';
import { InfoIcon } from '@lucide/vue';
import Tip from './Tip.vue';

defineProps<{ title: string; text: string }>();
const open = ref(false);
// Touch fires pointerleave before click, which can dismiss the tooltip mid-tap.
const openOnPress = ref(false);
</script>

<template>
  <Tip v-model:open="open" :text="text" toggle-on-click>
    <button
      type="button"
      class="card-help"
      @pointerdown="openOnPress = open"
      @click="open = $event.detail ? !openOnPress : !open"
      :aria-label="'About ' + title"
    >
      <InfoIcon :size="14" aria-hidden="true" />
    </button>
  </Tip>
</template>

<style scoped>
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
