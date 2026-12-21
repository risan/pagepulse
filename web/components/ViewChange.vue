<script setup lang="ts">
defineProps<{ value: number | null; text: string }>();
</script>

<template>
  <span v-if="value === Number.POSITIVE_INFINITY" class="acquisition-new">{{ text }}</span>
  <span
    v-else
    class="view-change"
    :class="{ positive: value !== null && value > 0, negative: value !== null && value < 0 }"
    >{{ text }}</span
  >
</template>

<style scoped>
.view-change.positive {
  color: var(--green);
}
.view-change.negative {
  color: var(--red);
}
.acquisition-new {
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
