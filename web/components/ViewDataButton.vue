<script setup lang="ts">
import { SheetIcon } from '@lucide/vue';
import Tip from './Tip.vue';

const emit = defineEmits<{ click: [] }>();
</script>

<template>
  <Tip text="View data">
    <button type="button" aria-label="View data" aria-haspopup="dialog" @click="emit('click')">
      <SheetIcon :size="16" aria-hidden="true" />
    </button>
  </Tip>
</template>

<style scoped>
button {
  display: grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--panel);
  color: var(--muted);
  cursor: pointer;
}

button:hover {
  border-color: var(--line-strong);
  background: var(--canvas);
  color: var(--ink);
}
</style>
