<script setup lang="ts">
import { ref } from 'vue';
import Tip from './Tip.vue';

defineOptions({ inheritAttrs: false });
defineProps<{ label: string; text: string; inline?: boolean }>();
const open = ref(false);
// Touch fires pointerleave before click, which can dismiss the tooltip mid-tap.
const openOnPress = ref(false);
</script>

<template>
  <Tip v-model:open="open" :text="text" toggle-on-click :inline="inline">
    <button
      type="button"
      v-bind="$attrs"
      @pointerdown="openOnPress = open"
      @click="open = $event.detail ? !openOnPress : !open"
      :aria-label="label"
    >
      <slot />
    </button>
  </Tip>
</template>
