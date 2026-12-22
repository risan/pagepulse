<script setup lang="ts">
import HintButton from './HintButton.vue';

defineProps<{ value: unknown; text: string; hint?: string }>();
</script>

<template>
  <HintButton
    v-if="hint"
    inline
    :label="text + ' · ' + hint"
    :text="hint"
    class="view-change"
    :class="{
      'acquisition-new': value === Infinity,
      positive: typeof value === 'number' && value > 0,
      negative: typeof value === 'number' && value < 0,
    }"
  >
    {{ text }}
  </HintButton>
  <span v-else>{{ text }}</span>
</template>

<style>
.view-change {
  cursor: help;
  text-decoration: underline dotted var(--line-strong);
  text-underline-offset: 3px;
}
.view-change.positive {
  color: var(--green);
}
.view-change.negative {
  color: var(--red);
}
.view-change.acquisition-new {
  text-decoration: none;
  display: inline-flex;
  padding: 0.12rem 0.38rem;
  border-radius: 4px;
  background: var(--accent-wash);
  color: var(--accent);
  font-size: 0.67rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}
</style>
